# DeepNote 笔记问答系统（全库问答）架构与实施方案

> 版本：v1.0 | 更新时间：2027-01-02 | 状态：方案评审稿（未实施）

---

## 1. 背景与目标

### 1.1 背景

DeepNote 已有：对话式 AI 助手（`AiController`，带 `NoteAiTools` 工具调用）、编辑页 AI 写作（`AiWritingController`，SSE 流式）、ngram 全文搜索（`NoteService.searchNotes`）。但这些都**只针对单篇笔记或关键词匹配**，无法回答「我的笔记里关于 X 的结论是什么」「哪几篇笔记提到过 Y，有没有矛盾」这类跨篇自然语言问题。

本项目新建独立的 `qa-service`（Python），提供**基于全部可读笔记的检索增强问答（RAG）**，与现有服务并行部署。

### 1.2 目标（一句话定义成功）

> 用户用自然语言提问，系统从**当前账号可读的所有未删除笔记**中检索相关片段，生成**只依据这些片段**的回答，逐条标注引用来源并可点击跳回原笔记；检索不到依据时明确回答「笔记里没有相关信息」。

### 1.3 非目标（本期不做）

- 不做笔记的写入/修改（问答服务对笔记数据只读）
- 不做多轮 Agent 自主决策（不用 ReAct；追问改写放后续阶段）
- 不做多租户计费、团队空间等企业化功能

---

## 2. 成功标准与验收口径

| 维度 | 指标 | 验收方式 |
|------|------|----------|
| 相关性 | 评测集 recall@5 ≥ 0.8 | 20–30 条人工标注问题 + 期望命中的笔记 |
| 引用准确 | 回答中的 `[n]` 引用全部指向真实提供的片段 | 后端校验 + 抽查 |
| 拒答正确 | 检索无依据时拒答率 ≥ 90%，不编造 | 评测集含 5 条库内无答案的问题 |
| 首字延迟 | SSE 首个 `delta` ≤ 3s（本地，CPU embedding 缓存命中） | E2E 计时 |
| 权限隔离 | **零跨用户泄露**（硬性条件） | 越权用例单测 + E2E |
| 取消 | 关闭页面/点停止后 ≤ 1s 停止生成并释放资源 | E2E |

---

## 3. 总体架构

### 3.1 组件图

```
┌──────────────┐   /qa-api/qa/stream (SSE)   ┌─────────────────────────────┐
│   前端 :3000 │────────────────────────────►│  qa-service (Python :8090)  │
│  Vite 代理   │                             │  FastAPI + sse-starlette    │
└──────┬───────┘                             │                             │
       │ /api/* (原有)                        │  ┌───────────────────────┐  │
       ▼                                     │  │ 检索编排 RetrievalPipeline│ │
┌──────────────┐    轮询增量同步               │  │  jieba + bm25s        │  │
│ backend :8080│◄────────────────────────────│  │  bge-small-zh + Chroma│  │
│  (Java)      │   /internal/qa/readable-    │  └──────────┬────────────┘  │
│  权限唯一权威  │◄────filter (内部批量判权)────│─────────────┘               │
└──────┬───────┘                             └──────────────┬──────────────┘
       │ JDBC                                       │ HTTPS (OpenAI 兼容)
       ▼                                            ▼
┌──────────────┐   直写 MySQL               ┌──────────────────┐
│ collab-server│───────────────────────────►│ MySQL deepnote-  │   DeepSeek API
│  (Node)      │                            │ mysql-1          │   (chat 流式)
└──────────────┘                            └──────────────────┘
```

### 3.2 职责划分

| 组件 | 职责 | 明确不负责 |
|------|------|-----------|
| `qa-service`（新建，Python） | 笔记同步、切块、索引、混合召回、上下文拼装、调 DeepSeek 流式生成、SSE 输出、限流 | 用户认证签发、笔记写操作、权限判定 |
| `backend`（Java） | 权限唯一权威：新增内部接口批量判权；JWT 签发与校验规则 | 检索与生成逻辑 |
| `frontend` | 新增「全库问答」入口（挂现有 AI 助手侧栏）、SSE 展示、引用跳转 | 检索逻辑 |
| `collab-server` | 无改动；但因其**直写 MySQL**，索引同步不能只依赖 Java 的笔记接口 | — |
| MySQL | 笔记数据唯一来源（`notes.content_text` 已是纯文本）；`qa-service` 用只读账号访问 | 不存向量、不存索引 |

### 3.3 关键设计决策（及理由）

| 决策 | 结论 | 理由 |
|------|------|------|
| 独立服务还是并入 Java | 独立 Python 服务 | 语义检索/本地模型生态以 Python 为主；权限仍由 Java 权威判定 |
| 向量数据库 | **Chroma 嵌入式**（备选 Qdrant Docker 单机） | 个人规模（约 8000 chunk / 16MB 向量）不需要独立服务；Qdrant 作为量大后的迁移目标 |
| 关键词检索 | **jieba + bm25s**（进程内） | 不需要额外数据库；检索粒度是 chunk 而非整篇笔记，优于复用 MySQL 整篇级全文索引 |
| 框架 | **不用 LangChain / LangGraph，不用 ReAct** | 流程是固定直线（检索→生成），无分支循环；自写可控、可调试、提示词完全受控 |
| 语言 | Python | 中文分词/embedding/rerank 的第一支持语言；Windows 上原生依赖少 |
| 判权方式 | 查询时把候选 noteId 批量交 Java 校验 | 协作者/删除状态动态变化，索引里存权限会泄露或失效 |

---

## 4. 技术选型清单

```
fastapi            Web 框架 + 依赖注入
sse-starlette      SSE 流式响应（配合 anyio 取消）
uvicorn[standard]  ASGI 服务器
httpx              调 Java 内部接口（连接池复用）
openai             DeepSeek OpenAI 兼容端点（chat.completions.stream）
jieba              中文分词
bm25s              BM25 打分（稀疏矩阵，支持落盘）；小规模备选 rank_bm25
sentence-transformers  加载 bge-small-zh-v1.5（CPU 可跑）
chromadb           嵌入式向量库（PersistentClient，本地目录）
pydantic / pydantic-settings  请求校验与配置
pytest / pytest-asyncio    测试
```

模型与索引参数：

| 项 | 取值 |
|----|------|
| embedding 模型 | `BAAI/bge-small-zh-v1.5`，512 维，归一化后用 cosine |
| 切块 | 400–600 字/块，重叠 80 字，按标题/段落边界优先切分 |
| 向量召回 | top 20 |
| BM25 召回 | top 20（jieba 分词、去标点、转小写） |
| 融合 | RRF（k=60）合并去重，取 top 8 段 |
| 上下文预算 | 拼装后 ≤ 6000 token（超限按得分截断） |

资源占用预估（本机 Windows，无 GPU）：内存增量约 0.5–1GB，磁盘约 300MB；全量回填 8000 chunk 在 CPU 上约数分钟。

---

## 5. 数据与索引设计

### 5.1 索引内容

Chroma collection `note_chunks`，每条记录：

```jsonc
{
  "id": "chunk:{noteId}:{chunkIndex}",
  "embedding": [512 维],
  "document": "片段纯文本",
  "metadata": {
    "note_id": 123,          // 仅定位用，不存权限
    "chunk_index": 0,
    "note_title": "…",       // 展示用快照，以同步时为准
    "start_offset": 120,     // 在 content_text 中的字符偏移（跳转定位）
    "updated_at": "2027-01-02T10:00:00"
  }
}
```

**索引里绝不存 `author_id` / 协作者信息**——权限是动态的，只信 Java 查询时校验。

BM25 索引与 chunk 文本同源：`bm25s` 索引随同步任务一起重建（8000 chunk 毫秒~秒级），并落盘到数据目录加速重启。

### 5.2 增量同步

- **来源**：轮询 MySQL（只读账号）`SELECT … FROM notes WHERE updated_at > :last_sync`，取 `id, title, content_text, updated_at, is_deleted`；`is_deleted=1` 的记 tombstone 立即从 Chroma/BM25 剔除。
- **为什么轮询而不是监听 Java 接口**：`collab-server` 直写 MySQL，绕过了 Java 的笔记 API；轮询覆盖所有写入口。
- **归档**（`is_archived=1`）：默认纳入问答范围，后续可通过 `scope` 参数排除。
- **全量回填**：`scripts/backfill.py` 支持从零重建（换模型/清库用），幂等。
- **同步频率**：默认 30s，可配置；单次批量 ≤ 200 篇，防止首启冲击。
- **一致性**：同步事务内「先写 Chroma、再重建 BM25 增量、最后更新 `last_sync`」；失败重试幂等（chunk id 确定性生成，upsert 覆盖）。

---

## 6. 检索与生成流程

```
问题 → 抽取检索词(jieba) ─┬─► Chroma 向量召回 top20 ─┐
                          └─► bm25s 关键词召回 top20 ─┴─► RRF 融合去重 → 候选 chunk(带 noteId)
                                                                     │
                                        Java /internal/qa/readable-filter 批量判权
                                                                     │
                                              可读 chunk → 重排截断 top8 → 拼上下文
                                                                     │
                                     DeepSeek chat.completions（stream）→ SSE 输出
```

### 6.1 提示词约束（系统提示，要点）

1. 只依据提供的片段回答；片段不足以回答时，明确说「笔记里没有相关信息」，禁止编造。
2. 每个事实性结论标注来源编号 `[1][2]`，编号对应拼装时给出的片段顺序。
3. 片段之间信息冲突时，指出冲突并分别标注来源（这是笔记问答的常见真实需求）。
4. 不输出片段之外的代码/链接；不复述片段原文超过连续 50 字。

### 6.2 引用后处理

- 流结束后，从完整回答中提取 `[n]`，与本次 `references` 的编号集合求交集，丢弃非法编号（防幻觉引用）。
- `references` 返回 `{index, noteId, title, snippet, score}`；`done` 事件携带清洗后的完整回答与最终引用列表。

---

## 7. 接口契约

### 7.1 对前端：`POST /qa-api/qa/stream`（SSE）

请求体：

```jsonc
{
  "question": "……",
  "history": [ { "role": "user" | "assistant", "content": "…" } ],  // 最多 6 条，阶段二用于追问改写
  "scope": { "tagIds": [1], "folderId": 2, "excludeArchived": false }  // 全部可选，默认全库
}
```

SSE 事件（与现有 `AiWritingController` 约定风格一致，事件名无空格）：

| 事件 | data | 说明 |
|------|------|------|
| `references` | `[{index, noteId, title, snippet}]` | 检索与判权完成后先发 |
| `delta` | 文本增量 | 逐字输出 |
| `done` | `{answer, references}` | 清洗后的完整回答 + 最终引用 |
| `error` | `{message, code}` | 超时/取消/模型异常 |

超时：总时长 120s；客户端断开（anyio 取消）立即终止上游流并释放资源。

### 7.2 Java 内部接口（新增）：`POST /internal/qa/readable-filter`

- 请求：`{ userId, noteIds: [..] }`（单次 ≤ 50 个）
- 响应：`{ readableNoteIds: [..] }`，一次 SQL 完成 `author_id = ? OR EXISTS(note_collaborators) AND is_deleted = 0` 判定
- 鉴权：服务间共享 `INTERNAL_TOKEN`（配置项），仅监听本机/内网；不对外网暴露
- 语义：返回空集时 `qa-service` 直接走拒答分支

### 7.3 限流与超时（qa-service 侧）

- 按 userId：问答 10 次/分钟、并发 2 路；超出返回 `429`（SSE 前拦截）
- DeepSeek 调用超时 90s；同步任务异常不阻塞问答主链路
- 注：现有 `/api/ai/chat*`、`/api/ai/writing` 仍无限流，遗留项记录在 §11

---

## 8. 权限与安全

### 8.1 原则

1. **权限判定只在查询时进行**，由 Java 唯一裁决；索引、BM25、Chroma 中的任何元数据都不作为放行依据。
2. 已删除笔记（`is_deleted=1`）同步时立即剔除 + 判权兜底双保险。
3. 分享链接（`share_token`）不改变问答范围：未登录的分享访客不能使用问答。

### 8.2 必须覆盖的越权用例（单测 + E2E）

1. 用户 A 提问，命中用户 B 的私有笔记 → `references` 中不出现、正文不泄露内容
2. 用户 B 曾是协作者后被移除 → 下次同步/判权后不可再命中
3. 笔记删除后 tombstone 未生效的窗口期 → 判权兜底拦截

### 8.3 密钥与配置

`qa-service/.env`：`DEEPSEEK_API_KEY`、`INTERNAL_TOKEN`、`DB_URL_RO`（只读账号）、`SYNC_INTERVAL_SECONDS`；`.env` 与 Chroma 数据目录（`qa-service/data/`）均加入 `.gitignore`；日志不打印笔记正文全文（片段截断 ≤ 120 字）。

---

## 9. 目录结构建议

```
qa-service/
├── app/
│   ├── main.py              # FastAPI 入口、SSE 路由、限流
│   ├── config.py            # pydantic-settings 配置
│   ├── api/
│   │   └── qa.py            # /qa/stream、事件协议实现
│   ├── retrieval/
│   │   ├── chunking.py      # 切块（标题/段落感知）
│   │   ├── keyword.py       # jieba 分词 + bm25s
│   │   ├── vector.py        # Chroma 检索
│   │   └── pipeline.py      # RRF 融合、判权调用、上下文拼装
│   ├── generation/
│   │   └── llm.py           # DeepSeek 流式调用、提示词、引用清洗
│   ├── sync/
│   │   ├── poller.py        # MySQL 增量轮询 + tombstone
│   │   └── backfill.py      # 全量回填脚本
│   └── java_bridge.py       # httpx 调 /internal/qa/readable-filter
├── tests/                   # pytest：切块、召回、融合、判权、拒答、引用清洗
├── scripts/backfill.py
├── requirements.txt
├── .env.example
└── data/                    # Chroma + bm25s 落盘（.gitignore）
```

配套改动：

- `docker-compose.yml`：新增 `qa-service`（含 healthcheck），MySQL 增加只读账号初始化
- `frontend/vite.config.ts`：新增代理 `/qa-api` → `http://localhost:8090`
- `backend`：新增 `InternalQaController` + `InternalTokenFilter`（只拦 `/internal/**`）
- `README.md`：服务表新增 qa-service 行，功能清单新增「全库问答」

---

## 10. 实施阶段

| 阶段 | 内容 | 出口标准 |
|------|------|----------|
| **M1 MVP** | 服务骨架 + 增量同步 + 切块/双路索引 + 混合召回 + Java 判权 + SSE 流式 + 前端入口；pytest + 真实浏览器 E2E（跨篇提问、引用跳转、越权拦截、取消） | 评测集跑通、recall@5 基线记录、越权用例全过 |
| **M2 语义调优** | 评测集扩充到 30+；切块/模型/top-k 调参；新增 SQL（如建 chunk 元数据表）必须真实 MySQL `EXPLAIN` | recall@5 ≥ 0.8，拒答率达标 |
| **M3 进阶（按需）** | bge-reranker 重排；多轮追问查询改写（此时评估是否引入 LangGraph） | 延迟与引用准确率不回退 |
| **M4 部署** | Docker 化、健康检查、日志与慢查询监控、备份 Chroma 数据目录 | compose 一键起全栈 |

每阶段沿用现有验证纪律：全量单测（Java/前端/collab 不回退）+ `tsc`/`build` + 真实浏览器 E2E + 截图自检 + 提交推送。

---

## 11. 风险与遗留

| 风险/遗留 | 说明 | 缓解 |
|-----------|------|------|
| 索引同步延迟 | 编辑后最长 30s + 同步周期才可被检索到 | 可配置间隔；M2 可评估 MySQL binlog/CDC |
| 删除窗口期 | tombstone 未跑前的间隙 | 查询时判权兜底（已覆盖） |
| Windows 本机依赖 | torch CPU wheel 较大；首次下载模型约 100MB | 文档写明 pip 源与磁盘要求 |
| 双端配置维护 | JWT/内部 token/DB 只读账号分布在两个服务 | `.env.example` 注释齐全；compose 统一注入 |
| 现有 AI 接口无限流 | `/api/ai/chat*`、`/api/ai/writing` 仍可被刷 | 独立遗留项，建议随 M1 一并在 Java 侧补按 userId 限流 |
| DeepSeek 无 embedding | 不能用同一 Key 做向量化 | 本地 bge-small-zh（已选定），不新增外部依赖 |
| Java/前端不回退 | 新服务不改现有接口 | 只增不改；CI 顺序：Java 全量 → 前端 tsc/test/build → collab → E2E |

---

## 12. 参考资料

- 现有实现对照：`backend/src/main/java/com/deepnote/controller/AiWritingController.java`（SSE 协议与异步鉴权坑）、`backend/src/main/java/com/deepnote/ai/NoteAiTools.java`（工具式问答，本方案是其固定流水线化替代）、`docs/ngram-fulltext-search.md`（现有词法检索）
- 模型：`BAAI/bge-small-zh-v1.5`、`BAAI/bge-reranker-base`
- 相关讨论记录：架构拆分、向量库选型、语言选型见会话记录 2027-01-02
