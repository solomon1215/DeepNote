# Full Notebook 电子表格（Univer）多人协同改造方案

> 状态：**已实施无授权路线（第 9 节）**；原「方案 A：Univer Pro 协同服务」仅作商业授权备选保留  
> 基线分支：`feat/yjs-crdt-collaboration`  
> 适用版本：前端 `@univerjs/presets@0.25.1` / `@univerjs/preset-sheets-core@0.25.1`

---

> **最终落地结论（2026-12-29）**：不采购 Univer Pro 授权。保留 Univer 开源核心（Apache-2.0）做渲染与编辑，新增 `frontend/src/collab/yjsSheet.ts` 适配层，把单元格/行列映射为 Yjs 共享类型，直接复用现有 Hocuspocus 协同服务与 `note_yjs_states` 表。详见第 9 节。

---

## 1. 现状盘点

| 项 | 当前实现 |
|---|---|
| 编辑器 | `frontend/src/pages/SpreadsheetEditorPage.tsx`，`createUniver` + `UniverSheetsCorePreset` |
| 数据存储 | 无独立表格表；整份 `workbook.getSnapshot()` 序列化成 JSON 字符串存入 `notes.content`（`note_type = 'spreadsheet'`） |
| 读取方式 | `note.content.replace(/<[^>]+>/g, '').trim()` 后 `JSON.parse` |
| 保存方式 | 顶栏手动点击 `save()`，整份快照 PUT `/api/notes/{id}` |
| 协同现状 | 已调用 `useYjsCollaboration`，但**只把标题写进 `Y.Map('meta')`**；单元格完全不协同 |
| 依赖情况 | `package-lock.json` 中已随 `@univerjs/presets` 安装 `@univerjs/preset-sheets-collaboration`、`@univerjs-pro/collaboration`、`@univerjs-pro/collaboration-client`、`@univerjs-pro/collaboration-client-ui`、`@univerjs-pro/license`，版本均为 `0.25.1` |
| 富文本协同 | Yjs + Hocuspocus（`collab-server`，1234 端口），状态存 `note_yjs_states` |

也就是说，**前端协同客户端包已经齐了，缺的是服务端协同引擎、鉴权打通与页面接入**。

---

## 2. 关键结论：不能直接复用现有 Hocuspocus / Yjs

这是本方案最重要的前提，决定了后续选型：

1. **Univer 0.25.x 的官方协同是 OT（操作转换），不是 CRDT**。客户端把本地 Mutation 打包成 `changeset`（带 `baseRevision` 与幂等标识），服务端按已确认 revision 做 OT 变换后分配新 revision 并广播 ACK。
2. **官方明确说明不采用 CRDT**：表格里「A 在 C2 输入内容」与「B 在 B 列前插入一列」并发时，需要中心服务器按语义把坐标转换到 D2，以保留用户意图；纯 CRDT 对整行/整列插入这类带坐标语义的操作支持不完善。
3. **协议完全不兼容**：Hocuspocus 实现的是 Yjs sync / awareness 二进制帧；Univer 客户端实现的是私有 HTTP + WebSocket 协议（`/universer-api`：一次性 Session Ticket → JOIN Unit Room → changeset/ACK/revision 补齐 → Presence）。两者数据模型与消息帧对不上，无法把 Hocuspocus 当成 Univer 的协同后端。
4. 自研「Univer changeset ↔ Y.Doc」双向语义转换，等于重写 OT 一致性、冲突恢复、历史与光标语义，成本接近自研一套协同引擎，**不建议**。

---

## 3. 方案选型

| 方案 | 机制 | 能力覆盖 | 授权 / 成本 | 结论 |
|---|---|---|---|---|
| **A. 官方 Univer Pro 协同服务** | OT + changeset/revision，`univer-server` | 单元格、行列增删、公式、协同光标、在线状态、离线缓存、历史版本 | 商业授权；需额外部署服务 + Redis；官方要求 ≥2 GB 内存 | **推荐** |
| **B. 复用 Hocuspocus 自研轻量单元格同步** | `Y.Map` 存单元格值/样式 | 仅单元格值与样式；行列插入、公式引用、撤销栈需自行处理 | 开源免费，复用现有设施 | 仅适合「简单多人填表」的降级备选 |
| **C. 自研 OT ↔ CRDT 适配层** | 语义双向转换 | 理论完整 | 极高、不可控 | 不推荐 |

**推荐路线 A**：与 Univer 官方架构一致，能正确处理表格语义化冲突，且前端 Pro 协同包已安装到位。

---

## 4. 推荐方案 A 详细设计

### 4.1 总体架构

```
浏览器 SpreadsheetEditorPage
  ├─ UniverSheetsCorePreset / UniverSheetsAdvancedPreset
  └─ UniverSheetsCollaborationPreset（协同 + 协同光标 + 历史）
        │  /universer-api（HTTP + WebSocket Upgrade，Vite / Nginx 代理）
        ▼
univer-server（Docker 版）
  ├─ Universer（Go）：Comb WebSocket 房间服务 + Snapshot 快照服务
  └─ Collaboration-server（Node）：OT Transform + Apply + revision
        │
        ├── Univer 协同数据库（MySQL 8+ / PostgreSQL 13+）：snapshot / changeset / revision
        └── Redis 5.0+：多节点 pub/sub + Session Ticket 共享存储
        │
        ├── USIP 身份与权限集成 ←── Spring Boot（JWT + notes.author_id / note_collaborators）
        └── 事件同步（EVENT_SYNC）──→ Spring Boot → notes.content（JSON 快照）
```

现有 Hocuspocus（`collab-server:1234`）继续服务富文本笔记，两套协同体系彼此独立、通过 `notes.id` 关联。

### 4.2 标识与权限映射

- **Unit ID 映射**：`unitID = "sheet-{noteId}"`，与 `notes.id` 一对一；不与富文本 Yjs 文档的 `documentName = String(noteId)` 混用，避免状态表冲突。
- **身份来源**：沿用本项目 JWT。USIP 鉴权适配器从 HTTP Header / WebSocket 握手解析 JWT，校验签名与过期时间，返回 `userID`、`name`、`avatar`、`color`。
- **权限来源**：沿用 `NoteService.assertCanRead` 等价逻辑——`notes.author_id = userID` 或 `note_collaborators` 包含该用户，且 `is_deleted = 0`；只读/无权限请求在 `/universer-api/authz`、`/snapshot`、`/comb/connect` 与 changeset 提交处一律拒绝。
- **权限撤销联动**：`CollabNotifier` 在协作者被移除或笔记删除时，除调用 Hocuspocus `/close/{noteId}` 外，还需使该用户在 Univer 侧对应 Unit 的 Session / WebSocket 立即失效（通过 USIP 提供的会话管理能力或按 `unitID + userID` 断开房间连接）。

### 4.3 前端改造（`SpreadsheetEditorPage.tsx`）

0.25.1 的 `UniverSheetsCollaborationPreset` 源码要求**先加载 `UniverSheetsAdvancedPreset`**，并默认把端点指向同源的 `/universer-api`：

```ts
import { createUniver, LocaleType, mergeLocales } from '@univerjs/presets';
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import { UniverSheetsAdvancedPreset } from '@univerjs/preset-sheets-advanced';
import { UniverSheetsCollaborationPreset } from '@univerjs/preset-sheets-collaboration';

const { univerAPI } = createUniver({
  locale: LocaleType.ZH_CN,
  locales: { [LocaleType.ZH_CN]: mergeLocales(UniverPresetSheetsCoreZhCN) },
  presets: [
    UniverSheetsCorePreset({ container: containerEl }),
    UniverSheetsAdvancedPreset(),
    UniverSheetsCollaborationPreset({
      universerEndpoint: window.location.origin,
      univerContainerId: 'spreadsheet-container', // 需与容器 id 一致
      enableOfflineEditing: true,
      enableSingleActiveInstanceLock: true, // 按业务确认是否保留
    }),
  ],
});

const unitId = `sheet-${noteId}`;
const collab = univerAPI.getCollaboration();
const workbook = await collab.loadSheetAsync(unitId);
const disposable = collab.subscribeCollaborators(unitId, (members) => {
  // 渲染「N 人协作中」与成员列表
});
const status = collab.getCollaborationStatus(unitId);
// SYNCED / PENDING / AWAITING / AWAITING_WITH_PENDING / FETCH_MISS / CONFLICT / OFFLINE
```

关键改动点：

1. `univerAPI.createWorkbook(initData)` 替换为 `collab.loadSheetAsync(unitId)`；协同光标的渲染由 `collaboration-client-ui` 自动提供。
2. **移除手动整份快照 `save()`**：协同模式下每次编辑由 changeset 自动提交，保存状态改由 `getCollaborationStatus` 驱动（`SYNCED` 才算已保存），避免整份覆盖写与 changeset 互相打架。
3. 标题继续走现有 `Y.Map('meta')` 轻量同步（也可统一收进 Univer Unit 元数据，但保留 Yjs 成本最低）。
4. 新建表格流程：先 `POST /api/notes` 创建 `noteType='spreadsheet'` 得到 `noteId`，由 USIP/管理接口初始化 `sheet-{noteId}` 的 Unit，再进入 `/editor/{noteId}` 加载协同文档。
5. 顶栏导出（Markdown / HTML / 纯文本）继续读取本地 `workbook.getSnapshot()`，但需保证与最新 revision 一致。

### 4.4 后端改造（Spring Boot）

| 模块 | 改动 |
|---|---|
| USIP 适配器 | 新增身份/授权端点，校验 JWT + 笔记权限，映射 `userID` 与角色 |
| 事件同步 | 订阅 Univer changeset 落库事件（或定时导出最新 snapshot），写回 `notes.content` 的 JSON 字符串并更新 `notes.updated_at`，保证列表预览、搜索、AI 工具（`NoteAiTools`）、导出读到的不是旧数据 |
| 生命周期联动 | 笔记删除/恢复时同步删除/恢复 Univer Unit；协作者移除时触发断连（扩展 `CollabNotifier`） |
| 内容读取 | `SpreadsheetEditorPage` 的 `replace(/<[^>]+>/g, '')` 改为直接 `JSON.parse`（保留旧数据容错），避免 JSON 中出现 `<` 之类字符时被误删 |
| 配置 | `.env` 增加 `UNIVER_*` 端点、内部调用令牌与许可证配置，明文密钥不入库 |

### 4.5 存量数据迁移

现有 `note_type='spreadsheet'` 的笔记，`notes.content` 保存的是 Univer 快照 JSON，可作为 Unit 初始数据：

- **推荐一次性迁移脚本**：遍历所有表格笔记，调用 Univer 服务端 Unit 创建接口（或 `createUnitFromSnapshot` 等价管理 API），以 `sheet-{noteId}` 创建 Unit，导入 `notes.content`；记录失败项以便重试。
- **懒迁移备选**：首次打开时若 Unit 不存在则用快照创建；必须加幂等标记/锁，避免多人同时首次打开重复创建（与富文本 HTML 懒迁移竞态同理）。

### 4.6 部署与代理

1. `docker-compose.yml` 新增 `univer-server` 服务（官方 Docker 版）与其依赖的 MySQL/PostgreSQL（可复用现有 MySQL，建议独立 schema）和 Redis（compose 已有 `redis` 服务，当前未启用）。
2. 端口避开已占用的 `3000 / 8080 / 1234 / 1235 / 3306 / 6379`。
3. Vite `server.proxy` 与 `frontend/nginx.conf` 新增 `/universer-api` 代理，**必须开启 WebSocket Upgrade**（`ws: true`），覆盖 `/universer-api/comb/connect` 等 WS 端点。
4. 授权：Univer Pro 协同编辑、协同光标与历史属于商业能力，未授权版本在水印、协作数量等方面受限；需先确认是否采购许可证再进入实施。
5. **本机资源提醒**：当前开发机物理内存 16 GB、无页面文件，提交内存余量常只有 1.7~3.7 GB，而 univer-server 官方要求至少 2 GB。建议先开启 Windows 虚拟内存，或把 Univer 服务部署到独立机器/WSL 后再启动。

---

## 5. 备选方案 B：不引入商业授权的轻量实现

若业务明确不采购 Univer Pro，且只要求「多人同时填单元格」，可复用现有 Hocuspocus/Yjs：

- 在 `useYjsCollaboration` 返回的 `ydoc` 中增加 `ydoc.getMap('cells')`，键为 `${sheetId}:${row}:${col}`，值为单元格对象 `{ v, s }`。
- 监听 Univer 的 `SetCellValue` / `SetCellStyle` 等 Command，把变更写入 Y.Map；远端 Y.Map 的 `observe` 回调通过 `univerAPI.executeCommand` 回写本地表格。
- 落盘复用 `note_yjs_states`（与标题 `meta` 同一个 Y.Doc），`notes.content` 仍保留 JSON 快照。

**必须接受的局限**（因此仅作降级备选）：

- 整行/整列插入、删除、移动会导致单元格坐标错位，除非自己实现坐标变换；
- 公式引用、跨表引用、数组公式、条件格式等复杂语义无法自动协同；
- 撤销/重做与 Univer 原生命令栈需要单独适配；
- 协同光标、在线成员、历史版本都要自行实现。

---

## 6. 实施步骤

1. **授权与 PoC**：确认 Univer Pro 许可证；部署 `univer-server` + Redis；用官方 Starter Kit 验证双浏览器协同、断线重连与服务重启持久化。
2. **身份与权限打通**：实现 USIP 鉴权适配器，接入本项目 JWT 与 `note_collaborators`；验证非授权用户无法读快照、拿 Session Ticket、建 WS 连接或提交 changeset。
3. **前端接入**：按 4.3 改造 `SpreadsheetEditorPage.tsx`，替换保存链路，接入在线成员、协同光标与保存状态。
4. **存量迁移与事件同步**：执行表格笔记迁移脚本；打通 changeset → `notes.content` 快照写回，验证列表/搜索/AI/导出。
5. **联调验收与上线**：按第 7 节清单双端验收，补充 compose / Nginx / `.env` 配置与监控。

## 7. 验收清单

- [ ] 两个账号在两个浏览器同时编辑同一篇表格的不同单元格与同一单元格，内容收敛一致、无覆盖
- [ ] 语义冲突正确：A 在 C2 输入、B 在 B 列前插入一列，最终 A 的内容位于 D2
- [ ] 协同光标、在线成员数、保存状态（`SYNCED` / `PENDING` / `OFFLINE`）准确
- [ ] 断网编辑 + 另一人在线编辑 + 恢复网络，changeset 补齐且无重复提交
- [ ] 非作者且非协作者无法加载 Unit / 建立 WS 连接；被移除协作者立即断连
- [ ] 刷新页面、关闭重开浏览器、协同服务重启后数据完整
- [ ] `notes.content` 快照与 Univer 最新内容一致，列表预览、搜索、AI 工具与导出正常
- [ ] 富文本笔记（Yjs/Hocuspocus）与表格笔记（OT/univer-server）互不影响
- [ ] 存量表格笔记迁移后打开内容完整，无重复创建

## 8. 风险与待决事项

1. **商业授权**：是否采购 Univer Pro 许可证是路线 A 的前置决策；未授权版本存在水印与协作规模限制。
2. **双协同栈并存**：富文本走 Yjs + Hocuspocus，表格走 OT + univer-server，部署、监控、备份复杂度上升。
3. **本机内存**：无页面文件且提交内存紧张，启动 univer-server 前需释放内存或开启虚拟内存。
4. `enableSingleActiveInstanceLock` 默认开启，需确认业务是否允许同一账号多标签同时编辑。
5. AI 应用建议、Markdown/HTML 导入若涉及表格笔记，不能直接写 `notes.content`，必须改走 Univer 服务端 Unit API，否则会被协同 revision 覆盖。

## 9. 已实施：Univer 开源核心 + Yjs 适配层（无商业授权）

### 9.1 分层与数据流

| 层 | 责任 | 代码 |
|---|---|---|
| 表格层 | Univer 开源核心渲染格子、处理输入与工具栏 | `frontend/src/pages/SpreadsheetEditorPage.tsx` |
| 适配层 | Univer 命令 ↔ Yjs 共享类型双向映射、存量快照迁移 | `frontend/src/collab/yjsSheet.ts` |
| 协同层（复用） | JWT 鉴权、作者/协作者权限、房间广播、awareness、二进制落盘 | `collab-server/` + `useYjsCollaboration.ts` + `note_yjs_states` |

两层只通过「读单元格 / 写单元格」对接，后续替换表格库无需改动协同层与后端。

### 9.2 Yjs 数据模型

挂在同一个 `Y.Doc` 的 `sheet` 根 map 下（与富文本笔记的 `default` XML 片段互不干扰）：

- `rows` / `cols`：`Y.Map<number>`，`稳定 ID → 分数 order`。插入行/列时取相邻 order 的中点，空间不足时整体重排；并发插入相同中点时按 ID 字典序稳定排序，不丢不重复。
- `cells`：`Y.Map<Y.Map<any>>`，key 为 `${rowId}:${colId}`，字段 `v`（值）/ `f`（公式）/ `s`（inline 样式 JSON）。
- `initHash`：存量快照内容指纹，迁移时由快照内容生成确定性 ID（`r-${hash}-${i}` / `c-${hash}-${j}`），多人同时首次打开一篇老笔记时两边写入相同 key 与相同值，Yjs 合并幂等，不会重复插入。

### 9.3 双向同步机制

- **本地 → Yjs**：监听 `univerAPI.Event.CommandExecuted`，处理 `sheet.command.set-range-values`、`sheet.command.set-style`、插入/删除行列命令，以 `LOCAL_ORIGIN` 写入 Yjs。
- **远端 → Univer**：`rows`/`cols`/`cells` 的 `observeDeep` 触发增量回放；用公共前缀/后缀 diff 定位增删行列位置（避开 Univer 权限检查的 anchorRow 越界），再用 `executeCommand(..., { fromCollab: true })` 一次性回放单元格差异，本地命令监听器跳过 `fromCollab` 以避免回环。
- **派生快照**：适配层监听 Yjs 变更，3 秒防抖后把 `workbook.getSnapshot()` 写回 `notes.content`（JSON），供列表预览、搜索、AI 与导出使用。

### 9.4 实时协同光标/选区

新增 `frontend/src/collab/yjsSheetCursors.ts`，与富文本笔记共用同一个 awareness 通道（`sheetCursor` 字段，不落库）：

- **本地 → awareness**：监听 `sheet.operation.set-selections` 命令，把选区起止行列转成稳定 `rowId`/`colId`，连同姓名与颜色写入 awareness，因此插入行列后对方的选区仍锚定在原单元格。
- **远端 → 覆盖层**：读取 awareness 中其他客户端的 `sheetCursor`，按 ID 反查本地行列下标，再用 Univer 引擎主 canvas（相对覆盖层偏移）+ `viewMain` 视口位置 + 骨架累积行列高度/宽度 + 当前滚动偏移换算屏幕坐标，渲染彩色边框与姓名标签；滚动、骨架重建、行列变化、窗口 resize 时自动重绘。
- 覆盖层 `pointer-events: none`，不影响单元格点击与选中。

### 9.5 能力边界

- 支持：单元格值/公式/样式、插入与删除行列、在线人数、实时协同光标与选区、多人并发编辑与自动合并、存量快照幂等迁移、权限复用。
- 降级：Univer 开源核心不含完整公式引擎（复杂 Excel 函数不支持）；协同撤销栈只撤销本地操作；两人同时在同一位置插行/列以 ID 顺序收敛但不保证「谁的行在上」的业务语义。

### 9.6 验收结果（真实双浏览器）

- 两人打开同一表格，右上角「2 人协作中」；A 写 A5、B 写 B5、双方并发写 C5/D5，两端均显示全部 4 个单元格，无 `pageerror`。
- A 在第 5 行上方插入一行，B 端无权限弹窗，B 端已有内容自动下移到第 6 行，与 A 端一致。
- `note_yjs_states` 二进制与 `notes.content` 快照均包含双方全部写入，刷新与重开后数据完整。
- A 选中 A3、B 选中 D7：B 端看到 A 的彩色边框与「表格光标A…」姓名标签精确落在 A3，A 端看到 B 的标签落在 D7；B 插入行后 A 端光标覆盖层实时重绘，无新增页面错误。

### 9.7 表格时光机与快照一致性（2026-12-29 新增）

- **权威落盘收口**：`collab-server/src/sheetSnapshot.js` 的 `serializeSheetToJson` 直接从权威 Y.Doc 的 `sheet` 映射生成规范化工作簿 JSON（行列按分数排序、`s` 样式 JSON 还原为对象、保留公式 `f`、字段与键顺序固定）。`persistence.js` 在写 `note_yjs_states` 的同一数据库事务内把该 JSON 写回 `notes.content` 并同步 `meta.title`（未初始化行列的 Y.Doc 不覆盖既有 content），同时打印 `storeState` 失败原因避免静默回滚。前端移除了既有表格笔记 3 秒防抖 `REST PUT` 覆盖 `content` 的旧逻辑，保存状态直接反映协同落盘节奏；新建表格首次入库仍写入初始 JSON。
- **字段容量**：`notes.content` 从 `TEXT`（64KB）升级为 `MEDIUMTEXT`（16MB），由 `schema.sql` 与 `SchemaMigrationRunner` 自动无损迁移，全文索引 `ft_notes_search` 保留。
- **公式 `f` 全链路补齐**：修复 `yjsSheet.ts` 中 `cellFromMap`、`serializableCell`、`applyRemote` 漏读/漏比 `f` 的问题；尤其修复 `updateCellMap` 的「空单元格删除」条件原先只看 `v` 与 `s`，会把刚输入尚未算出缓存值 `v` 的公式单元格（`v=null, f='=...'`）立即删掉的缺陷。
- **表格时光机**：
  - 复用 `/api/notes/{id}/versions`（SHA-256 去重、手动备注存档、5 分钟自动存档冷却、`PRE_RESTORE` 回滚前备份、按角色权限控制）。前端与协同端序列化规则一致，保证哈希去重准确。
  - 新增只读 `getSheetSnapshotJson(ydoc)`（不改写 Y.Doc）与 `restoreSheetSnapshotToYDoc(ydoc, json, title)`：复用现有行列稳定 `rowId`/`colId` 按位置对齐，仅增删/修改差异项，在单 Yjs 事务（origin `'version-restore'`）内替换行/列/单元格并更新 `meta.title`；本地与远端 `attachUniverYjsAdapter` 监听者都会触发 `applyRemote` 回放至 Univer 网格。
  - `VersionHistoryModal` 新增 `noteType="spreadsheet"` 模式：用 React `<table>` 渲染带 A/B/C 列标与行号的网格预览（显示公式或值，超过 40×16 截断提示），差异视图按 `坐标 | 值/公式` 行做 LCS 对比；VIEW 用户可预览但无保存/恢复入口。

### 9.8 本轮验收结果

- `mvn test` 46 项通过；`node --test`（`collab-server/test/sheetSnapshot.test.mjs`）3 项通过；前端 `tsc --noEmit` 通过。
- Playwright 双账号（OWNER + EDIT）全程**拦截对笔记的 REST PUT** 验证：
  - 协同服务将含公式 `=B2*5` 的规范化 JSON 与 `note_yjs_states` 一致写入 MySQL；
  - 手动存档 #1 网格预览正确；修改 `B2` 与新增 `D3` 后差异视图准确标出 `-B2 | 10`、`+B2 | 20`、`+D3`；
  - 回滚 #1 自动生成 `PRE_RESTORE` 备份，另一客户端无操作实时同步回滚（与 #1 零差异），`notes.content` 同步回滚且公式 `f` 保留；
  - 编辑后立刻关闭全部客户端页面，协同服务仍在服务端把最新快照写入 `notes.content`；
  - VIEW 用户预览正常、存档与恢复按钮数为 0，无 `pageerror`。

## 参考

- Univer 0.25 文档：https://dream-num.github.io/documentation/v0.25/zh-CN/guides/pro
- 服务端部署：https://dream-num.github.io/documentation/v0.25/zh-CN/guides/pro/server/
- USIP 集成：https://dream-num.github.io/documentation/v0.25/zh-CN/guides/pro/usip/
- 事件同步：https://dream-num.github.io/documentation/v0.25/zh-CN/guides/pro/event-sync/
- 官方 OT 设计说明（含「为何不用 CRDT」）：https://docs.univer.ai/blog/ot
- 协同 SDK 包索引：https://docs.univer.ai/server/collaboration/packages
