# DeepNote 全量 CRDT（Yjs）协作改造方案

> 状态：方案设计稿（尚未实施）
> 适用项目：Full Notebook / DeepNote（React 19 + TipTap 3.30 + Spring Boot 3.2 + MyBatis + MySQL 8）
> 前置基线：P0 安全加固已完成（`943c71c`），协作鉴权、笔记级权限、`.env` 外置配置均已就位

---

## 1. 背景与现状

### 1.1 当前协作实现

项目规划文档 `full-notebook-plan.md` 最初设计的是 Yjs + CRDT，但实际落地时降级为 **STOMP over WebSocket + 整篇 HTML 快照广播**，既不是 OT 也不是 CRDT：

| 层 | 现状 | 代码位置 |
|---|---|---|
| 传输 | 原生 WebSocket + `@stomp/stompjs` ^7.3.0，Spring `SimpleBroker("/topic")`，端点 `/ws` | `frontend/src/hooks/useNoteCollaboration.ts`、`backend/src/main/java/com/fullnotebook/config/WebSocketConfig.java` |
| 认证 | P0 后：握手校验 JWT、SUBSCRIBE 校验 `assertCanRead`、入站强制服务端身份 | `WebSocketConfig.java`、`NoteCollabController.java` |
| 同步 | 编辑器 `onUpdate` 3 秒防抖广播整篇 HTML，后端 `note.setContent()` 覆盖写库 | `NoteEditorPage.tsx:151-157`、`NoteCollabController.java:87-98` |
| 在线态 | 后端进程内 `ConcurrentHashMap<Long, Map<Long, String>> onlineUsers` | `NoteCollabController.java:32` |

### 1.2 现存问题

1. **并发同编互相覆盖**：后到的整篇 HTML 覆盖先到改动；`content` 消息夹带 `title`，会覆盖对方正在编辑的标题。
2. **在线列表不可靠**：`useNoteCollaboration.ts` 定义 `leave` 但从不发送，后端无 `SessionDisconnectEvent` 监听，异常断开残留幽灵用户；`isConnected: clientRef.current?.connected ?? false` 从 ref 取值不触发重渲染。
3. **AI 应用建议不联动**：`AiChatDrawer.tsx:223-236` 的 `handleApplyProposal` 直接 PUT 数据库，不刷新当前编辑器、不广播给协作者。
4. **电子表格单元格不同步**：SpreadsheetEditorPage 仅走标题同步。

### 1.3 改造目标

彻底移除 STOMP 协作栈，采用 **Yjs（CRDT）+ Hocuspocus（Node.js 协同服务）**，实现：

- 富文本正文、标题、在线用户、实时光标的真正无冲突协同；
- 离线编辑与断线重连自动合并；
- 服务端只做鉴权与字节转发，不解析文档结构；
- 保留 Spring Boot 的 REST、JWT、AI、权限体系与现有 50 篇笔记数据。

---

## 2. 范围界定

| 纳入范围 | 不纳入范围 |
|---|---|
| 富文本笔记正文（TipTap / ProseMirror） | Univer 电子表格单元格协同（另一套数据模型，需单独评估） |
| 笔记标题（放入 `Y.Map('meta')`） | 强一致事务 / 金融级写语义（CRDT 不适用） |
| Awareness 在线用户与实时光标 | 端到端加密、P2P WebRTC（可作为后续可选扩展） |
| Yjs 二进制状态持久化与 HTML 快照回写 | 全文搜索索引重构（继续基于 `notes.content`） |
| 导入 Markdown/HTML 与 AI 应用建议接入 Yjs 事务 | 多租户 / 权限模型重构（沿用 P0 的 author + collaborators） |

---

## 3. 技术选型论证

### 3.1 为什么 CRDT 而不是 OT

OT 需要中心服务器理解每种富文本操作的语义并做 `transform`（位置偏移转换），TipTap 的标题、列表、表格、代码块、任务项等节点组合会让转换规则急剧膨胀；且离线重连时需要对累积操作逐个 rebase。Yjs 的合并函数满足交换律、结合律、幂等，服务端不需要理解文档内容，是 TipTap / ProseMirror 生态的事实标准。

### 3.2 为什么选 Node.js + Hocuspocus

关键前提：**CRDT 合并计算全部在浏览器 `Y.Doc` 内完成**，服务端只做字节转发与持久化，因此 Rust/Go 的运行时性能优势在本项目中几乎用不上。

| 方案 | 结论 |
|---|---|
| **Node.js + Hocuspocus** | 推荐。Tiptap 官方出品，认证、持久化、Redis 扩展、awareness 都是现成钩子；Node 侧可复用 `y-prosemirror` 与前端同一套 schema；Tiptap Cloud 生产环境自用 |
| Rust + `yrs` (`y-crdt`) | 协议二进制兼容且性能好，但 WebSocket 服务、鉴权、持久化均需自研；存在 UTF-16 偏移 / emoji 代理对边界的兼容差异需实测；仅在未来服务端需重度 CRDT 计算或超大规模并发时考虑 |
| Java / Spring Boot | 无官方 Yjs 移植；用 Spring 透传 Yjs 二进制需自研 lib0 编解码与 sync/awareness 协议，等于重写 Hocuspocus。若坚决不加 Node 运行时，应改走「STOMP 透传 + 字节落库」的增量方案而非全量改造 |
| Go / Python / C# | 无同等成熟度的开箱协同服务 |
| 托管 SaaS（Liveblocks / Tiptap Cloud） | 与项目已有的自建 MySQL + JWT + 权限体系重复，数据外置且付费 |

### 3.3 新增依赖

前端：

```json
{
  "yjs": "^13.6",
  "@hocuspocus/provider": "^2.15",
  "y-prosemirror": "^1.2",
  "@tiptap/extension-collaboration": "3.30.2",
  "@tiptap/y-tiptap": "^3.0.7",
  "@tiptap/html": "3.30.2"
}
```

协同服务 `collab-server/package.json`：

```json
{
  "@hocuspocus/server": "^2.15",
  "@hocuspocus/extension-redis": "^2.15",
  "yjs": "^13.6",
  "jsonwebtoken": "^9.0",
  "mysql2": "^3.11"
}
```

---

## 4. 目标架构

```mermaid
flowchart LR
    A[浏览器 A<br/>TipTap + Y.Doc + HocuspocusProvider] -->|Yjs sync/update/awareness| C[Node 协同服务<br/>Hocuspocus :1234]
    B[浏览器 B<br/>TipTap + Y.Doc + HocuspocusProvider] -->|Yjs sync/update/awareness| C
    C <-->|可选 P2P 广播| C
    C -->|onLoadDocument / onStoreDocument| D[(MySQL<br/>note_yjs_states)]
    A -->|REST 保存 HTML 快照| S[Spring Boot :8080<br/>JWT / 权限 / 笔记 / AI]
    B -->|REST 保存 HTML 快照| S
    S -->|同一 MySQL| D
    S -.->|共享 JWT_SECRET 与权限模型| C
```

职责划分：

- **Hocuspocus**：按 `noteId` 维护内存 `Y.Doc` 房间，校验 JWT 与笔记权限，转发二进制 update，管理 awareness，防抖落盘。
- **Spring Boot**：退回纯 REST + 业务服务；继续签发 JWT、管理笔记/标签/模板/协作者/AI；`notes.content` 保留 HTML 快照供搜索、导出与 AI 读取。
- **MySQL**：`note_yjs_states` 存 CRDT 二进制状态；`notes.content` 存 HTML 快照；`note_collaborators` 仍作为唯一权限来源。

### 关键数据流

1. **打开笔记**：前端创建 `Y.Doc` + `HocuspocusProvider`（`name = String(noteId)`，带 JWT token）→ 服务端 `onAuthenticate` → `onLoadDocument` 从 `note_yjs_states` 读二进制并 `Y.applyUpdate` → 客户端与房间内其他客户端完成 sync 握手。
2. **编辑同步**：TipTap 的每次输入经 `y-prosemirror` 转成 Yjs update → `doc.on('update')` 由 provider 发往服务端 → 服务端广播给房间其他连接 → 各端本地 CRDT 合并，无需仲裁。
3. **持久化**：`onChange` 防抖 + `onStoreDocument` 把 `Y.encodeStateAsUpdate(doc)` 写入 `note_yjs_states`；前端定时把 `editor.getHTML()` 通过现有 REST `PUT /api/notes/{id}` 回写 `notes.content`。
4. **断线重连**：Yjs 本地保留未同步更新，重连后 provider 自动重新 sync，双向合并；awareness 30 秒无心跳自动标记离线，无幽灵用户。

---

## 5. 鉴权与权限模型

### 5.1 JWT 校验一致性（重点）

`backend/src/main/java/com/fullnotebook/security/JwtProvider.java` 使用 JJWT：

- 密钥：`Keys.hmacShaKeyFor(JWT_SECRET.getBytes())`
- `subject` = `String.valueOf(userId)`，`claim("email")`，`issuedAt` / `expiration`
- `signWith(key)` 会**按密钥长度自动选择 HS256 / HS384 / HS512**

因此 `collab-server` 必须：

- 读取同一个 `.env` 的 `JWT_SECRET`（以 UTF-8 字节作为密钥，不可做额外编码）；
- 读取 token header 的 `alg` 选择对应 SHA 变体校验，或**先在 `JwtProvider` 中显式固定 `Jwts.SIG.HS256` 再两端统一**，避免算法不匹配导致全部握手失败；
- 校验 `exp` 与 `subject` 为合法数字。

### 5.2 房间权限

`onAuthenticate` 中拿到 `userId` 和 `documentName`（即 `noteId`）后，等价于 `NoteService.assertCanRead(noteId, userId)`：

```sql
SELECT 1 FROM notes
WHERE id = ? AND is_deleted = 0
  AND (author_id = ? OR EXISTS (
      SELECT 1 FROM note_collaborators WHERE note_id = ? AND user_id = ?
  ))
```

- 校验失败必须 **`throw new Error('Not authorized')`**，不能 `return false`（Hocuspocus 中 `return false` 不会关闭连接）。
- 在 `onLoadDocument` 中做二次权限校验，防止认证后权限被撤销。
- `NoteService.removeCollaborator` 删除协作者后，需调用 Hocuspocus 的 `closeConnections(documentName)`（或经内部 HTTP 通知）把已在线的该用户踢下线，否则权限撤销不会立即生效。
- Origin 限制复用 `.env` 的 `APP_ALLOWED_ORIGINS`。

---

## 6. 数据模型与持久化

### 6.1 新增表

在 `backend/src/main/resources/schema.sql` 末尾追加（`spring.sql.init.mode: always`，启动自动执行）：

```sql
CREATE TABLE IF NOT EXISTS note_yjs_states (
    note_id BIGINT NOT NULL PRIMARY KEY,
    state LONGBLOB NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

`notes.content` 保持 `TEXT`，继续作为 HTML 快照（列表摘要、搜索、Markdown/HTML 导出、AI `NoteAiTools` 读取全文均依赖它）。

### 6.2 落盘策略

- Hocuspocus `onChange` 触发防抖保存，`onStoreDocument` 在文档无人连接或定期时把完整 `Y.encodeStateAsUpdate(doc)` 覆盖写入 `note_yjs_states.state`。
- `onStoreDocument` 默认防抖约 2 秒，生产必须监听 `SIGTERM` / `SIGINT` 调用 `server.destroy()` 触发立即落盘再退出，防止进程被杀丢最后几秒编辑。
- 文档内存常驻：配置 `unloadImmediately: true` + 按需从 DB 加载，避免大量笔记长期占用协同服务内存。

### 6.3 HTML 快照回写

Node 侧不把 Yjs 转成 HTML（那需要在 Node 复刻与前端一致的 ProseMirror schema）。由前端在 `NoteEditorPage.tsx` 定时（如每 10 秒且文档有改动时）以及离开页面前，取当前 `editor.getHTML()` 调用现有 `PUT /api/notes/{id}` 回写 `notes.content`。

**必须保证**：协同模式下 REST 绝不加载旧 `content` 覆盖编辑器，也不由 `onUpdate` 触发整篇 HTML 写入；HTML 快照只由当前 Y.Doc 单向导出。

### 6.4 存量 50 篇笔记懒迁移

无需批量迁移脚本。首次打开某篇笔记时，若 `note_yjs_states` 无对应行：

1. Hocuspocus `onLoadDocument` 返回空文档；
2. 前端检测到文档为空，用 `prosemirrorToYXmlFragment` 将 `note.content` 的 HTML 解析为 ProseMirror 文档并导入 `Y.Doc` 的 `default` XML Fragment；
3. 通过一次 Yjs 事务写入，由 `onStoreDocument` 自动落盘，完成该笔记的懒迁移。

切换前仍需按既有流程对 `fullnotebook` 库做一次 `mysqldump` 备份（当前兜底备份在 `/tmp/db-backup.sql`）。

---

## 7. 前端改造清单

### 7.1 删除

- 依赖 `@stomp/stompjs`
- 文件 `frontend/src/hooks/useNoteCollaboration.ts`
- `NoteEditorPage.tsx` 中的 `broadcastContentChange`、`broadcastTitleChange`、`isRemoteUpdate`、`handleRemoteContentChange`、`handleRemoteTitleChange`
- `frontend/vite.config.ts` 的 `/ws` 代理项；`frontend/nginx.conf` 的 `location /ws`

### 7.2 新增 `frontend/src/collab/useYjsCollaboration.ts`

职责：

- 按 `noteId` 创建 `Y.Doc` 与 `HocuspocusProvider`；
- `url` 为 `wss(s)://<host>/collab`，`name = String(noteId)`，`token = localStorage.getItem('notebook-token')`；
- 在构造时同步传入 `onConnect` / `onDisconnect` / `onStatus` 回调，避免 `useEffect` 后挂监听导致首连事件丢失；
- `awareness.setLocalStateField('user', { name: currentUsername, color })`；
- 订阅 `provider.awareness.on('change')` 输出在线用户列表，替代原 `onlineUsers` state；
- 组件卸载时 `provider.destroy()` + `ydoc.destroy()`，防止连接与内存泄漏；
- 返回 `{ ydoc, provider, isConnected, onlineUsers }`，`isConnected` 由 `onStatus` 驱动 state。

### 7.3 改造 `frontend/src/pages/NoteEditorPage.tsx`

1. 编辑器在 `ydoc` 就绪后创建，扩展中加入：
   - `Collaboration.configure({ document: ydoc, field: 'default' })`
   - `CollaborationCaret.configure({ provider, user: { userId: currentUserId, name: currentUsername, color } })`（**实施备注**：Tiptap v3 将旧包 `@tiptap/extension-collaboration-cursor` 重命名为 `@tiptap/extension-collaboration-caret`；旧包停在 `3.0.0` 且使用 `y-prosemirror` 的 `ySyncPluginKey`，与 `@tiptap/extension-collaboration@3.30.2` 使用的 `@tiptap/y-tiptap` 插件键不同，会导致白屏。改用同版本 `@tiptap/extension-collaboration-caret@3.30.2` 后光标与选区正常，仅在 `provider` 就绪时挂载；样式类名 `collaboration-carets__caret` / `__label` / `__selection`）
   - `StarterKit.configure({ heading: { levels: [1, 2, 3] }, undoRedo: false })`
   - 创建 `new Y.UndoManager(ydoc.getXmlFragment('default'))` 绑定本地撤销重做（TipTap 3 中 StarterKit 内置扩展名为 `undoRedo`）
2. 标题放入 `Y.Map('meta')`：`titleMap.set('title', v)` 与 `titleMap.observe(...)`，不再走 STOMP `title` 消息；首入时若 `meta.title` 为空则从 `note.title` 初始化。
3. `onUpdate` 只负责 `setSaveStatus('unsaved')` 与调度 HTML 快照回写，不再广播整篇内容。
4. 移除 `note` 变化时 `editor.commands.setContent(note.content)` 的覆盖逻辑，避免 REST 数据回灌覆盖 CRDT 状态。
5. 底部同步状态与顶栏「N 人协作中 / 头像」改读 `isConnected` 与 `onlineUsers`。

### 7.4 两处必须重写的写入边界

- **导入 `.md` / `.html`**（`NoteEditorPage.tsx:368-389`）：不能再 `editor.commands.setContent(result.content)` 直接覆盖，应把导入 HTML 经 `prosemirrorToYXmlFragment` 转为 Yjs 事务应用（先清空 `default` fragment 再插入），保证协作者同步收到。
- **AI 应用修改建议**（`AiChatDrawer.tsx:223-236`）：`handleApplyProposal` 目前直接 PUT 数据库。应改为通过共享的 `Y.Doc` 应用新 HTML 事务，或触发编辑器回调以 Yjs 事务写入并同步广播，避免「确认后当前页面不变、协作者收不到」。
- AI 生成的 `proposal.content` 落库前需用 DOMPurify 清洗（与 AI 消息展示保持一致）。

---

## 8. 后端改造清单

### 8.1 Spring Boot 删除项

| 文件 / 配置 | 处理 |
|---|---|
| `backend/src/main/java/com/fullnotebook/config/WebSocketConfig.java` | 删除 |
| `backend/src/main/java/com/fullnotebook/controller/NoteCollabController.java` | 删除 |
| `backend/src/main/java/com/fullnotebook/dto/NoteCollabMessage.java` | 删除 |
| `backend/pom.xml` 的 `spring-boot-starter-websocket` | 移除 |
| `backend/src/main/java/com/fullnotebook/config/SecurityConfig.java` 的 `/ws` 放行 | 移除 |
| `application.yml` 的 `app.allowed-origins` | 保留（CORS 用，同时供 collab-server 读取） |

保留：`JwtProvider`、`JwtAuthFilter`、`NoteService.assertCanRead`、全部 REST 与 AI 接口。

### 8.2 新增 `collab-server/` 目录

```
collab-server/
├── package.json
├── Dockerfile
└── src/
    ├── index.js          # Hocuspocus Server 启动、SIGTERM 优雅退出
    ├── auth.js           # JWT 校验 + 笔记权限查询（复用 JWT_SECRET）
    └── persistence.js    # onLoadDocument / onStoreDocument（MySQL note_yjs_states）
```

关键钩子实现要点：

- `onAuthenticate(data)`：解析 `data.token` → 校验 JWT → 查 `notes` + `note_collaborators` → 失败 `throw`；通过时把 `userId` 写入 `data.context.user`。
- `onLoadDocument(data)`：二次权限校验 → 按 `documentName` 查 `note_yjs_states.state` → 新建 `Y.Doc` 并 `Y.applyUpdate(doc, Buffer)` → 返回 `doc`；无记录返回 `null` 触发前端懒迁移。
- `onStoreDocument(data)`：`Y.encodeStateAsUpdate(data.document)` → `INSERT ... ON DUPLICATE KEY UPDATE` 写入 `note_yjs_states`。
- `onChange` / `onStoreDocument` 可对单条超大 update 做体积隔离，防止异常写入污染数据库。
- 多实例扩展：接入 `@hocuspocus/extension-redis`，复用 `docker-compose.yml` 中已预留的 `redis` 服务（当前后端排除了 RedisAutoConfiguration，正好由协同服务使用）。

### 8.3 部署配置改动

- `docker-compose.yml`：新增 `collab` 服务（Node 20 镜像，端口 `1234:1234`，依赖 `mysql`、`redis`，注入 `JWT_SECRET`、`DB_*`、`APP_ALLOWED_ORIGINS`，加入 `fullnotebook` 网络）；`frontend.depends_on` 增加 `collab`。
- `frontend/nginx.conf`：将 `location /ws` 改为 `location /collab`，`proxy_pass http://collab:1234`，保留 `Upgrade` / `Connection` 头与 `proxy_read_timeout 3600s`。
- `frontend/vite.config.ts`：将 `/ws` 代理改为 `/collab`，`target: 'ws://localhost:1234'`，`ws: true`。
- `.env.example`：补充 `COLLAB_PORT=1234`、`COLLAB_URL` 说明。
- `AGENTS.md`：更新运行服务说明，增加 `collab-server` 的启动方式。

---

## 9. 分阶段实施与验收

> 实施约束：本机 Docker Hub 拉镜像较慢且引擎曾中途重启，因此优先在本地以 `node collab-server/src/index.js` 验证，再补 Dockerfile 与 compose 编排；不要反复执行 `docker compose up -d --build` 重试。

| 阶段 | 工作内容 | 验收标准 |
|---|---|---|
| **1. 协同服务独立可用** | 建 `collab-server`，实现 JWT 校验、房间权限、MySQL 持久化、优雅退出 | 无 token / 无效 token / 非协作者连接均被拒绝；合法连接能写入并读回 `note_yjs_states`；`SIGTERM` 后状态不丢 |
| **2. 前端 PoC** | 装依赖，写 `useYjsCollaboration`，改造 `NoteEditorPage` 的新建与编辑 | 两个浏览器同时编辑同一段文字不互相覆盖；刷新页面内容完整；断线编辑后重连自动合并 |
| **3. 全量切换与旧栈下线** | 标题进 `Y.Map`、awareness 在线/光标、导入与 AI 建议改走 Yjs 事务；删除 STOMP 代码与 `/ws` 代理 | 50 篇存量笔记可正常打开并懒迁移；AI 改稿与导入内容即时同步给所有协作者；无 STOMP 残留引用 |
| **4. 生产化** | Dockerfile、compose 编排、Redis 扩展、限流与监控、并发与断网测试 | `docker compose up -d` 起全套；双实例下跨实例同步正常；大量文档下内存可回收 |

---

## 10. 风险与对策

| 风险 | 对策 |
|---|---|
| JWT 算法两端不一致导致全部握手失败 | 在 `JwtProvider` 显式固定 `HS256`，Node 侧使用相同算法与 UTF-8 密钥字节；阶段 1 先用真实 token 联调 |
| `onAuthenticate` 写 `return false` 不拒绝连接 | 必须 `throw new Error('Not authorized')` |
| `onStoreDocument` 防抖窗口内进程被杀丢数据 | 监听 `SIGTERM` 调用 `server.destroy()`；部署时给足优雅退出宽限期 |
| REST 旧 HTML 覆盖 CRDT 状态 | 协同编辑器禁止从 `note.content` `setContent`；HTML 只由 Y.Doc 单向导出 |
| 协作者被移除后仍在线 | 删除协作者时调用 `closeConnections(noteId)` 主动断开 |
| 导入 / AI 建议直接 `setContent` 破坏 CRDT | 统一封装 `applyHtmlToYDoc(ydoc, html)` 事务函数，所有外部 HTML 写入均走它 |
| Hocuspocus Document 内存常驻 | 配 `unloadImmediately: true` + DB 懒加载 |
| 电子表格仍无单元格协同 | 在 UI 与文档中明确标注；后续单独评估 Univer 协同方案 |
| 改造失败需要回退 | 全量切换前保留当前提交 `49b6c46` 的 STOMP 实现分支/标签；数据层 `notes.content` 未变，可随时切回 |

---

## 11. 验收清单

- [ ] 两个账号在两个浏览器同时编辑同一篇笔记同一段落，双方内容收敛一致、无覆盖
- [ ] 刷新页面、关闭重开浏览器后内容完整
- [ ] 断网编辑 + 另一人在线编辑 + 恢复网络，双方内容自动合并
- [x] 在线人数与实时光标准确，异常关闭标签页后在线列表及时更新
- [ ] 非作者且非协作者无法连接协作房间；被移除协作者立即断开
- [ ] 现有 50 篇笔记、4 用户、26 标签、13 模板打开与搜索正常
- [ ] AI 应用修改建议、导入 Markdown/HTML 后所有协作者即时看到变化
- [ ] 搜索、导出 Markdown/HTML/纯文本仍基于 HTML 快照正常工作
- [ ] 后端 `mvn test` 与前端 `npx tsc --noEmit --skipLibCheck` 通过

---

## 12. 参考资料

- Yjs 官方文档与 Awareness 协议：<https://docs.yjs.dev/>
- Hocuspocus（Tiptap 官方 Yjs 服务端）：<https://tiptap.dev/docs/hocuspocus>
- `y-prosemirror` 与 TipTap Collaboration 扩展文档
- 项目内既有文档：`docs/realtime-collaboration.md`（旧 STOMP 实现）、`full-notebook-plan.md`（早期 Yjs 规划）
- 当前代码基线：`frontend/src/hooks/useNoteCollaboration.ts`、`backend/src/main/java/com/fullnotebook/controller/NoteCollabController.java`、`backend/src/main/java/com/fullnotebook/service/NoteService.java`

---

## 13. 实施记录追加：协作权限分级与双表一致性收尾（2026-12-29）

### 13.1 协作权限分级（VIEW / EDIT / ADMIN）

- 数据层：`note_collaborators` 新增 `permission VARCHAR(20) NOT NULL DEFAULT 'EDIT'`；`schema.sql` 同步更新，并通过后端 `SchemaMigrationRunner`（检查 `information_schema.columns` 后按需 `ALTER TABLE`）自动为存量表补列，存量协作者默认 `EDIT` 保持原行为。
- 角色语义：
  - `OWNER`（作者固有）：编辑正文/标签/标题，增删改协作者，可授予/变更/移除 `ADMIN`，删除/收藏/归档。
  - `ADMIN`：编辑正文与标签，可添加 `VIEW`/`EDIT` 协作者并调整非管理员的权限；不能授予/撤销/移除 `ADMIN`（仅所有者）。
  - `EDIT`：可协同编辑正文、标签、标题；不可管理协作者，不可删除/收藏/归档。
  - `VIEW`：只读浏览、接收实时更新、查看光标、导出；REST `PUT /api/notes/{id}` 返回 403，协同连接以只读接入。
- 接口与 DTO：`NoteDTO.myPermission` 返回当前用户角色（`OWNER/ADMIN/EDIT/VIEW`）；`POST /{id}/collaborators` 支持 `permission`；新增 `PUT /{id}/collaborators/{collaboratorId}` 修改角色；协作者列表项附带 `permission`。
- 协同服务强制只读：Hocuspocus `onAuthenticate` 查询角色，`VIEW` 时设置 `connectionConfig.readOnly = true`，由 Hocuspocus 在服务端直接拒绝该连接的 `messageYjsUpdate` / `SyncStep2` 写入（客户端无法绕过）。

### 13.2 在线权限变更立即生效

- 发现 Hocuspocus `closeConnections` 只发送协议层 `CLOSE` 消息、不断开底层 WebSocket，Provider 默认收到后停在该房间不重连。
- 前端 `useYjsCollaboration` 的 `onClose` 回调中主动关闭底层 `websocketProvider.webSocket`，触发标准断线重连 → 重新 `onAuthenticate` → 收到最新 scope（`readonly` / `read-write`）。
- 后端修改角色、移除协作者均调用 `CollabNotifier.closeNoteConnections(noteId)`，在线用户在 1~3 秒内自动切换只读/可编辑状态，无需手动刷新。

### 13.3 双表一致性（note_yjs_states ↔ notes.content）

- `collab-server/src/persistence.js` 的 `storeState` 改为**单数据库事务**：同一事务内 upsert `note_yjs_states` 二进制状态，并从当前权威 Y.Doc 的 `default` XML Fragment 序列化出 HTML（`htmlSnapshot.js`，支持标题/段落/粗斜体/下划线/删除线/高亮/链接/列表/任务列表/代码块/表格/图片等）回写 `notes.content`，同时同步非空 `meta.title`。
- 仅 `fragment.length > 0` 时覆盖 `content`（防止懒迁移前空文档覆盖存量 HTML）；`spreadsheet` 类型不写 HTML 覆盖 JSON 快照。
- 前端原有的 3 秒防抖 `PUT` 继续保留用于标签/即时标题保存，与 Yjs 收敛同源，不再依赖客户端单独写库保证 `notes.content` 新鲜度。

### 13.4 存量懒迁移幂等

- 新增 `migrateLegacyHtmlOnce(ydoc, html)`：在单个 Yjs 事务内检查并设置 `meta.htmlMigrated`、检查 `fragment.length === 0` 后插入，原子完成。
- 所有者 `0ms` 立即执行；非所有者延迟 `800 + (userId % 5) * 200` ms 错峰，给先到者的迁移结果留出 Yjs 同步窗口；`VIEW` 角色不执行懒迁移。

### 13.5 验收结果

- 后端 `mvn test` 31 项通过（新增 7 项 VIEW/EDIT/ADMIN 权限用例）；前端 `npx tsc --noEmit --skipLibCheck` 通过。
- 真实浏览器双账号（Playwright Chromium）验收通过：
  - `VIEW` 只读横幅与 `contenteditable=false`，能实时看到所有者输入；本地键盘输入不进入正文；REST `PUT` 返回 403。
  - 所有者将 B 在线升级 `EDIT` → B 自动重连后恢复可编辑，输入实时同步到 A；再通过 ShareModal 下拉改回 `VIEW` → B 自动变回只读。
  - 拦截浏览器端全部 REST `PUT /api/notes/*` 后，纯 Yjs 编辑仍在约 2~6 秒内由协同服务写进 `notes.content` 的 HTML 与 `note_yjs_states` 二进制。
  - 两个协作者同时首次打开仅有 HTML 的存量笔记，`meta.htmlMigrated` + 错峰保护下两端正文均只出现一次。

## 14. 实施记录追加：笔记历史版本时光机（2026-12-29）

- **存储**：新增 `note_versions` 表（`schema.sql` 启动幂等建表，`note_id` 外键 `ON DELETE CASCADE`），存 HTML 快照、标题、`source`（`MANUAL` / `AUTO` / `PRE_RESTORE`）、备注、创建人、字数、`content_hash`（SHA-256 去重）与递增 `version_number`。
- **接口**：`/api/notes/{noteId}/versions`（列表不含正文大字段、详情含正文、POST 手动/自动创建、POST `/{vid}/restore` 回滚前自动备份并返回目标快照、DELETE 删除）。
- **权限**：`assertCanRead` 可看列表与预览（含 VIEW）；`requireWritableNote`（EDIT+）可手动存档与回滚；仅 `OWNER` 可删除版本。
- **防刷策略**：内容与最新版本 SHA-256 相同则跳过；`AUTO` 自动存档 5 分钟冷却，单篇 AUTO 版本保留上限 50 条自动清理。
- **实时回滚机制**：后端在回滚前写入 `PRE_RESTORE` 备份（当前内容与目标版本相同时跳过），返回目标 HTML；前端 `restoreHtmlToYDoc` 在**单个 Yjs 事务**内替换 `default` Fragment 并更新 `meta.title`，所有在线协作者通过 CRDT 实时收到回滚内容，Hocuspocus 事务落盘 `note_yjs_states` 与 `notes.content`。
- **前端入口**：编辑器顶栏「时光机」按钮（VIEW 也可查看），弹窗左列版本列表 + 右列「内容预览（DOMPurify）/ 与当前内容对比（LCS 行级差异高亮）」；`NoteEditorPage` 每分钟检查一次内容变化并按 5 分钟间隔自动触发 AUTO 存档。
- **验收**：后端 40 项单测全通过、前端 tsc 0 错误；Playwright 多角色真实浏览器 21 项断言全通过（含双账号实时回滚同步、PRE_RESTORE 落库、双表一致性、VIEW/EDIT 越权 403 与 UI 按钮隐藏、级联清理验证）。
