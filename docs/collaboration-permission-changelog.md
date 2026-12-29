# 变更说明：协作权限分级（VIEW / EDIT / ADMIN）与协同数据一致性收尾

- **提交**：`479eef667b4545f78506d79989351ba42bba348a`（短哈希 `479eef6`）
- **提交信息**：`feat: 实现协作权限分级(VIEW/EDIT/ADMIN)与协同双表一致性收尾`
- **所属分支**：`feat/yjs-crdt-collaboration`（基于 `d4fd8bc`）
- **提交时间**：2026-12-29 18:29:19 +0800
- **变更规模**：24 个文件，新增 786 行、删除 111 行（净增 675 行）
- **关联文档**：`docs/yjs-crdt-migration-plan.md` 第 13 节（实施记录追加）

---

## 1. 背景与目标

本次改造针对 Yjs 协同落地后遗留的三个问题：

1. **权限只有「协作者 / 非协作者」二元模型**：所有协作者都能随意改内容、改权限或只能由作者移除，缺少只读分享与管理角色。
2. **双表数据可能不一致**：Yjs 权威状态存在 `note_yjs_states`，展示与导出用的 HTML 存在 `notes.content`，此前只依赖各浏览器客户端防抖 `PUT` 回写，纯 Yjs 写入或客户端异常退出时 `notes.content` 会滞后甚至长期不一致。
3. **存量笔记首次打开存在并发重复插入风险**：HTML → Y.Doc 懒迁移仅靠「当前为空就插入」，两端同时首次打开同一篇旧笔记时可能插入两份初始正文。

---

## 2. 核心变更内容

### 2.1 协作权限分级（VIEW / EDIT / ADMIN）

#### 数据库与自动迁移
- `note_collaborators` 新增字段：`permission VARCHAR(20) NOT NULL DEFAULT 'EDIT'`。
- `backend/src/main/resources/schema.sql` 同步更新建表语句。
- 新增 `backend/src/main/java/com/fullnotebook/config/SchemaMigrationRunner.java`：应用启动时查询 `information_schema.columns`，若存量库缺少 `permission` 列则自动执行 `ALTER TABLE` 补列；存量协作记录默认 `EDIT`，保持原有可编辑行为不变。

#### 权限矩阵

| 能力 | OWNER（作者） | ADMIN | EDIT | VIEW |
|---|:---:|:---:|:---:|:---:|
| 阅读正文、实时接收更新、查看光标、导出 | ✅ | ✅ | ✅ | ✅ |
| 编辑正文 / 标题 / 标签（含 Yjs 写入） | ✅ | ✅ | ✅ | ❌（服务端强制只读） |
| 添加 / 移除协作者、修改权限 | ✅（全部） | ✅（仅 VIEW/EDIT 及非 ADMIN 成员） | ❌ | ❌ |
| 授予 / 变更 / 移除 ADMIN 角色 | ✅ | ❌ | ❌ | ❌ |
| 删除、收藏、归档笔记 | ✅ | ❌ | ❌ | ❌ |

#### 接口变更
- `GET /api/notes/{id}` 及各列表接口返回的 `NoteDTO` 新增 `myPermission` 字段（`OWNER` / `ADMIN` / `EDIT` / `VIEW`）。
- `POST /api/notes/{id}/collaborators` 请求体新增可选 `permission`（默认 `EDIT`）。
- **新增接口** `PUT /api/notes/{id}/collaborators/{collaboratorId}`：请求体 `{ "permission": "VIEW" | "EDIT" | "ADMIN" }`，修改协作者角色。
- `GET /api/notes/{id}/collaborators` 返回的用户对象附带 `permission` 字段（在 `User` 模型中新增非表字段承载）。
- 非授权操作统一抛出 `403`（如 `VIEW` 调用 `PUT /api/notes/{id}` 返回 `403 只读协作者无权修改笔记`）。

#### 协同通道服务端强制只读
- `collab-server/src/auth.js` + `db.js`：Hocuspocus `onAuthenticate` 时查询用户在笔记中的角色，`VIEW` 角色设置 `connectionConfig.readOnly = true`。
- 由 Hocuspocus 内核在服务端直接丢弃该连接的 `YjsUpdate` / `SyncStep2` 写入消息，**即使绕过前端直接发 WebSocket 帧也无法写入**。
- `VIEW` 用户仍可正常接收广播更新、发送 awareness（光标/选区状态）。

#### 在线权限变更立即生效
- 后端修改角色、移除协作者均调用 `CollabNotifier.closeNoteConnections(noteId)`。
- **踩坑与修复**：Hocuspocus v4 的 `closeConnections` 只发送协议层 `CLOSE` 消息、**不断开底层 WebSocket**，前端 Provider 默认将该文档移出重连队列并挂起，导致权限变更后客户端停在旧状态。
- **解决方案**：`frontend/src/collab/useYjsCollaboration.ts` 在 `onClose` 回调中主动关闭底层 `websocketProvider.webSocket`，触发标准断线重连与重新 `onAuthenticate`，按最新权限拿到 `readonly` / `read-write` scope，并同步刷新 `myPermission` 状态（1~3 秒内自动生效，无需手动刷新页面）。

---

### 2.2 双表一致性（`note_yjs_states` ↔ `notes.content`）

- 新增 `collab-server/src/htmlSnapshot.js`：从权威 Y.Doc 的 `default` XML Fragment 直接序列化 HTML，支持标题（h1~h3 等）、段落、粗体、斜体、下划线、删除线、高亮、链接、无序/有序/任务列表、代码块、引用、分割线、表格、图片等节点，并对文本和属性做 HTML 转义。
- 重写 `collab-server/src/persistence.js` 的 `storeState`：
  - 在**同一个 MySQL 事务**内执行 `INSERT ... ON DUPLICATE KEY UPDATE` 写入 `note_yjs_states`（二进制 Yjs 状态），同时把序列化后的 HTML 更新到 `notes.content`。
  - 若 `meta.title` 非空，同事务同步更新 `notes.title`。
- **防误覆盖保护**：
  - 仅当正文 Fragment 非空（`fragment.length > 0`）时才覆盖 `notes.content`，避免懒迁移完成前用空文档抹掉存量 HTML。
  - `noteType === 'spreadsheet'` 的电子表格跳过 HTML 快照覆盖，不污染表格的 JSON 快照。
- 前端原有的 3 秒防抖 `PUT /api/notes/{id}` 保留（用于标签等非 Yjs 字段的即时保存），正文新鲜度不再依赖客户端单独写库。

---

### 2.3 存量懒迁移幂等

- `frontend/src/collab/yjsHtml.ts` 新增 `migrateLegacyHtmlOnce(ydoc, html)`：
  - 在单个 Yjs 事务内原子执行：先检查 `meta.htmlMigrated` 标记与正文 Fragment 是否为空，再设置 `meta.htmlMigrated = true` 并插入 HTML。
- `NoteEditorPage.tsx` 接入错峰策略：
  - 所有者（`OWNER`）：同步立即执行。
  - 可编辑协作者（`ADMIN` / `EDIT`）：延迟 `800 + (userId % 5) * 200` ms（约 0.8~1.6 秒）执行，给先到者的迁移结果留出 Yjs 网络同步窗口。
  - 只读协作者（`VIEW`）：不执行懒迁移，只等待服务端同步。

---

### 2.4 前端权限 UI 与只读防护

- **分享弹窗（`ShareModal.tsx` / `.css`）**：
  - 协作者列表每行新增角色下拉框（可编辑 / 只读 / 管理员），支持即时切换（`destroyOnClose` 更新为 Ant Design 6 的 `destroyOnHidden`，消除弃用告警）。
  - 邀请成员时可先选角色再添加；非管理员隐藏管理入口并给出提示；修复 `removeFailed` 等文案与 `noteAuthorId` 传递问题。
- **富文本编辑器（`NoteEditorPage.tsx`、`EditorTopbar.tsx`）**：
  - `VIEW` 用户看到顶部只读横幅，正文 `editor.setEditable(false)`（`contenteditable="false"`）。
  - 标题输入框改为只读、隐藏标签编辑控件与格式化工具栏、隐藏「保存」按钮与「未保存」状态点、隐藏导入入口（保留导出）。
- **电子表格（`SpreadsheetEditorPage.tsx`、`yjsSheet.ts`）**：
  - 表格适配器增加只读回弹：本地触发的编辑命令若来自 `VIEW` 用户，不入 Y.Doc 并通过远端权威状态回弹覆盖本地临时改动，避免只读用户看到「自己改了但别人看不到」的视觉分叉。
  - 标题只读、跳过表格快照保存定时器，显示只读标识。
- **AI 助手（`AiChatDrawer.tsx`）**：当前笔记为只读权限时，拦截「应用修改建议」写入并提示无编辑权限。
- **请求层（`baseQuery.ts`、`notesApi.ts`）**：提取后端 `4xx` 返回的 `message`/`msg` 作为错误提示透出，使权限拒绝原因能直接展示给用户；补充 `updateCollaboratorPermission` mutation 与类型定义。

---

## 3. 文件变更明细

### 后端（8 个文件，1 个新增）
| 文件 | 变更说明 |
|---|---|
| `backend/src/main/resources/schema.sql` | `note_collaborators` 增加 `permission` 列定义 |
| `.../config/SchemaMigrationRunner.java` | **新增**：启动时自动检测并补齐 `permission` 列 |
| `.../model/User.java` | 增加 `permission` 字段用于协作者列表返回 |
| `.../dto/NoteDTO.java` | 增加 `myPermission` 字段 |
| `.../mapper/NoteMapper.java` | 协作者查询/插入/更新支持 `permission`；新增 `findCollaboratorPermission` 等 SQL |
| `.../service/NoteService.java` | 角色解析与 `requireWritableNote` 鉴权矩阵；`addCollaborator` 支持角色；新增 `updateCollaboratorPermission`；`toDTO` 写入 `myPermission`；角色/移除后触发协同连接断开 |
| `.../controller/NoteController.java` | `POST /collaborators` 接收权限参数；新增 `PUT /collaborators/{collaboratorId}` |
| `backend/src/test/java/.../NoteServiceTest.java` | 新增 7 个权限分级单元测试 |

### 协同服务 collab-server（4 个文件，1 个新增）
| 文件 | 变更说明 |
|---|---|
| `collab-server/src/db.js` | 查询用户笔记访问角色（`OWNER/ADMIN/EDIT/VIEW`） |
| `collab-server/src/auth.js` | 鉴权返回 `readOnly` 上下文并设置 `connectionConfig.readOnly` |
| `collab-server/src/htmlSnapshot.js` | **新增**：Y.Doc XML Fragment → HTML 序列化器 |
| `collab-server/src/persistence.js` | `storeState` 改为单事务写 `note_yjs_states` + HTML 快照回写 `notes.content` |

### 前端 frontend（11 个文件）
`notesApi.ts`、`baseQuery.ts`、`useYjsCollaboration.ts`、`yjsHtml.ts`、`yjsSheet.ts`、`ShareModal.tsx`、`ShareModal.css`、`EditorTopbar.tsx`、`NoteEditorPage.tsx`、`SpreadsheetEditorPage.tsx`、`AiChatDrawer.tsx`（具体改动见第 2 节）。

### 文档（1 个文件）
- `docs/yjs-crdt-migration-plan.md`：追加第 13 节实施记录与验收结论。

---

## 4. 测试与验收结果

### 4.1 后端单元测试（Maven Surefire）

命令：`mvn test`（`JAVA_HOME` 指向 JDK 26，`MAVEN_OPTS=-Xmx512m -XX:MaxMetaspaceSize=192m`）

| 测试类 | 用例数 | 失败 | 错误 | 跳过 |
|---|---:|---:|---:|---:|
| `JwtProviderTest` | 6 | 0 | 0 | 0 |
| `AuthServiceTest` | 6 | 0 | 0 | 0 |
| `NoteServiceTest` | 19（含新增 7） | 0 | 0 | 0 |
| **合计** | **31** | **0** | **0** | **0** |

新增 7 个用例覆盖：
1. `updateNote_viewCollaborator_shouldThrowForbidden`：VIEW 修改正文抛 403。
2. `updateNote_editCollaborator_shouldSucceed`：EDIT 协作者可正常修改正文。
3. `addCollaborator_withViewPermission_shouldInsertView`：按指定 VIEW 角色写入协作者。
4. `updateCollaboratorPermission_ownerDowngradeToView_shouldCloseConnections`：所有者降级角色成功并通知协同服务断开重连。
5. `updateCollaboratorPermission_editRoleCannotManage_shouldThrowForbidden`：普通 EDIT 协作者无权修改他人角色。
6. `updateCollaboratorPermission_adminCannotGrantAdmin_shouldThrowForbidden`：ADMIN 不能授予他人 ADMIN。
7. `addCollaborator_adminManagerCanAddViewCollaborator`：ADMIN 可以添加 VIEW 协作者。

### 4.2 前端类型检查
`npx tsc --noEmit --skipLibCheck` → **通过，0 错误**。

### 4.3 真实浏览器双账号端到端验收（Playwright Chromium）

在运行中的真实环境（Vite `3000`、Spring Boot `8080`、Hocuspocus `1234`、Docker MySQL）执行自动化验收，所有临时账号与笔记在测试后已清理，未触碰用户原有数据。

| 验收项 | 结果 |
|---|---|
| 三个临时账号注册登录、获取 JWT | ✅ |
| 所有者添加 B 为 `VIEW`，B 查询 `myPermission = VIEW` | ✅ |
| B（VIEW）调用 `PUT /api/notes/{id}` 返回 `403` | ✅ |
| B（VIEW）尝试添加协作者返回 `403` | ✅ |
| C（非协作者）读取该笔记返回 `403` | ✅ |
| B 页面显示只读横幅且 ProseMirror `contenteditable="false"` | ✅ |
| 初始 HTML 懒迁移在 A/B 两端各只出现 1 次 | ✅ |
| A 输入正文，B 在只读状态下实时收到并显示 | ✅ |
| B 在只读模式下键盘输入未进入正文 | ✅ |
| 所有者通过 API 将 B 升级为 `EDIT` → B 无需刷新自动恢复可编辑 | ✅ |
| B 输入内容实时同步到 A 的编辑器 | ✅ |
| 所有者在 ShareModal UI 下拉框将 B 改为「只读（仅查看）」→ B 自动变回 `contenteditable="false"` | ✅ |
| 协作者列表接口返回 B 的最新 `permission = VIEW` | ✅ |
| **拦截浏览器端全部 REST `PUT /api/notes/*`** 后纯 Yjs 编辑，约 6 秒内由协同服务单事务写入 `notes.content`（含 HTML `<p>` 标签与新增文本）及 `note_yjs_states` 二进制 | ✅ |
| 两个协作者同时首次打开仅有 HTML 的存量笔记，两端正文均只出现 1 次（并发懒迁移幂等） | ✅ |

### 4.4 测试过程中发现并解决的环境问题
- **旧模块缓存报错**：重写 `ShareModal.tsx` 后 Vite 出现旧缓存导致的导出引用异常，清理重启 Vite 后恢复。
- **本机提交内存耗尽**：Windows 无页面文件导致提交额度紧张（测试时可用提交内存一度仅约 2.4 GB），Vite 曾被系统静默 OOM 杀掉。后续以 `NODE_OPTIONS=--max-old-space-size=1024` 限制堆内存重启 Vite，并清理了残留的无头 Chromium 进程。测试期间的两次后台任务失败通知均为被主动替换掉的旧进程退出回报，非线上运行异常。

---

## 5. 升级、部署与回滚说明

- **数据库**：无需手工执行 SQL。后端首次启动会自动检测并添加 `note_collaborators.permission` 列（存量默认 `EDIT`）。
- **重启顺序建议**：先重启 Spring Boot 后端（8080，完成补列），再重启 Hocuspocus 协同服务（1234，加载新的 `auth.js` 与 `persistence.js`），前端通过 Vite HMR 或重新构建即可。
- **回滚注意**：代码回滚到 `479eef6` 之前的版本不需要删列（旧代码 `SELECT` 未引用 `permission`，多余的列不影响旧逻辑）；但若回滚协同服务，双表一致性将退回到仅由客户端防抖回写。

---

## 6. 已知边界与后续建议

1. **电子表格只读为回弹式防护**：表格内核缺少类似富文本 `readOnly` 的底层写拦截开关，当前通过阻止写 Y.Doc + 权威状态回弹实现；后端 REST 层仍严格 403 拦截，数据安全有保证。
2. **并发懒迁移是「概率极低 + 幂等收敛」而非分布式锁**：极端网络分区下若错峰窗口内双方都未完成同步，仍可能依赖 CRDT 合并出两份段落；当前双端实测已验证无重复。
3. **建议下一批开发项**：
   - MySQL `ngram` 全文索引搜索（替代 `LIKE '%...%'`）与标签组合筛选、命中高亮。
   - 图片 / 附件上传与对象存储（MinIO 或本地存储接口）。
   - 历史版本时光机（基于 Yjs 状态快照定期存档与回滚）。
   - 前端 Vitest 测试基建与 CI 流水线。
