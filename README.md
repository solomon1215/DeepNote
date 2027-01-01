# DeepNote

[![CI](https://github.com/solomon1215/DeepNote/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/solomon1215/DeepNote/actions/workflows/ci.yml)

DeepNote 是一个全栈 AI 笔记应用：富文本与在线表格双编辑器、CRDT 多人实时协同、全文搜索、版本历史、AI 写作助手、写作统计、公开分享与完整移动端适配。

## 功能特性

### 笔记与编辑

- **富文本编辑器**：基于 Tiptap，标题/列表/引用/代码块/图片等，所见即所得
- **在线表格**：基于 Univer 的表格编辑，公式自动计算，支持模板创建与复用；移动端自动切换轻量只读预览（内置公式求值，直接显示计算结果）
- **标签 / 文件夹 / 收藏 / 归档 / 置顶 / 回收站**：完整的笔记组织与生命周期管理，删除进回收站可恢复
- **版本历史**：手动保存与自动快照（冷却节流），可查看差异并一键恢复
- **评论与通知**：笔记内协作评论（@提醒），站内通知铃铛
- **双向链接**：富文本中输入 `[[` 唤起笔记候选，插入笔记链接芯片；`note_links` 索引表支撑反向链接面板（编辑器右上链形图标），点击反链直接跳转
- **数学公式（KaTeX）**：`$...$` 行内、`$$...$$` 块级输入规则，点击公式弹窗编辑 LaTeX，Markdown / PDF 导出均保留公式渲染
- **模板中心**：系统模板 + 个人模板（内置模板中英双语），新建笔记可从模板起步

### 搜索

- **MySQL ngram 全文搜索**：`FULLTEXT ... WITH PARSER ngram` 索引，多关键词布尔模式检索并按相关度排序
- 单字/特殊字符关键词自动降级 `LIKE`，结果返回高亮标题与正文摘要（`<mark>` 渲染）
- 侧边栏搜索下拉支持 ↑/↓ 选择、Enter 打开，协作者只能搜到有权限的笔记
- **命令面板（Ctrl+K）**：全局唤起，即时检索笔记并跳转，集成导航、新建笔记、主题/语言切换等快捷命令，键盘 ↑/↓/Enter 驱动

### 实时协作

- **CRDT 同步**：Yjs + Hocuspocus，多端同时编辑富文本与表格，协作者光标与在线状态实时可见
- **权限分级**：协作者分 VIEW / EDIT / ADMIN 三级，只读者误操作自动回弹
- **数据一致性**：Yjs 权威状态（`note_yjs_states`）与展示快照（`notes.content`）在同一数据库事务内落盘，杜绝双表漂移

### AI 助手

- 接入 DeepSeek，提供两条写作链路：
  - **对话式助手**：编辑器右下角打开，支持续写、润色、摘要、翻译等；AI 可调用笔记工具（检索笔记、读取上下文）辅助回答，生成/修改建议需确认后应用
  - **编辑页 AI 写作**：选中正文弹出浮动工具条，通过 SSE 流式逐字生成且可随时停止；支持润色、扩写、精简、续写、改为列表、翻译（可选目标语言）、自定义指令，「更多」中另有提炼摘要、提炼大纲、错别字纠错、生成标题、调整语气；结果以富文本 HTML 预览并插入，列表/标题层级在编辑器中保持真实排版；顶栏闪电按钮开启「写作诊断」，对照账号内其他相关笔记找出信息矛盾、遗漏要点与结构问题，可一键插入建议或跳转关联笔记
- **参考笔记**：默认自动按当前标题/选区关键词检索本人有权限的相关笔记（最多 3 篇，无命中时回退最近笔记），也可手动勾选指定参考笔记或关闭「参考其他笔记」；结果中列出实际引用的笔记来源

### 导入导出与分享

- 富文本：Word (.docx) / Markdown 导入，Markdown / PDF 导出
- 表格：Excel 导入，Excel / PDF 导出
- 公开分享：为单篇笔记生成只读分享页

### 写作统计

- 总览（笔记数/字数/本月新增）、近 30 天趋势、84 天活跃热力图、标签 Top 8、高产笔记 Top 5
- 全部聚合 SQL 经真实 MySQL `EXPLAIN` 验证走索引，无全表扫描

### 用户系统与图片

- 注册 / 登录 / JWT（HttpOnly Cookie）、注册邮箱验证（激活邮件 + 重发）、忘记密码与邮件重置、头像上传
- 图片上传与粘贴，`file_assets` 元数据管理；孤儿图片定时清理（打标延迟删除、7 天冷静期、回收站与历史版本引用保护、多实例锁；默认启用，可通过 `FILE_CLEANUP_DRY_RUN=true` 切回演习模式）

### 界面与国际化

- **暗色模式**：一键切换，跟随 localStorage 记忆
- **中英双语**：i18next 全量覆盖
- **移动端适配**：断点 + 组件级抽屉化——移动抽屉导航、列表卡片化、编辑器顶栏两行式、表格只读预览，桌面功能不受影响

## 系统架构

```text
浏览器 ──> frontend (:3000) ──REST/SSE──> backend (:8080) ──> MySQL (:3306)
              │                              │
              └──────WebSocket──────> collab-server (:1234)
                                             │
                                             └──> MySQL (:3306)
backend ──> DeepSeek API（AI 写作助手）
```

| 服务 | 端口 | 说明 |
|---|---|---|
| frontend | 3000 | React 单页应用，提供全部页面与编辑器 |
| backend | 8080 | Spring Boot 核心接口：鉴权、笔记/标签/文件夹/模板/版本/评论/通知/搜索/统计、图片与清理、AI 对话与编辑页 AI 写作 |
| collab-server | 1234 / 1235 | Hocuspocus 实时协同（1234 WebSocket，1235 本机管理口） |
| MySQL | 3306 | 唯一数据源，数据库名 `deepnote`（Docker 容器 `deepnote-mysql-1`） |
| DeepSeek API | - | 外部大模型，由后端调用 |

## 技术栈

- **前端**：Vite、React、TypeScript、Ant Design、Tiptap、Univer、RTK Query、Yjs
- **后端**：Spring Boot 3.2、Java 17、MyBatis、MySQL 8、Spring Security、JWT（HttpOnly Cookie）
- **协同**：Node.js 22、Hocuspocus、Yjs、mysql2
- **存储**：本地文件存储（`FileStorageService` 抽象，可替换为对象存储）
- **测试与 CI**：JUnit、Vitest + Testing Library、Node Test、GitHub Actions

## 本地启动

### 1. 准备环境变量

```bash
cp .env.example .env
```

按需填写 `.env` 中的数据库密码、`JWT_SECRET`、`DEEPSEEK_API_KEY` 等配置，`.env` 不会提交到仓库。

### 2. 启动 MySQL

```bash
docker compose up -d mysql
```

### 3. 启动三端服务

```bash
# 后端 http://localhost:8080
cd backend && mvn spring-boot:run

# 前端 http://localhost:3000
cd frontend && npm install && npm run dev

# 协同服务 1234（WebSocket）/ 1235（管理端口）
cd collab-server && npm install && npm start
```

### 4. 手机真机调试（可选）

前端默认监听 `0.0.0.0`，手机连同一 Wi-Fi 访问 `http://<电脑局域网IP>:3000` 即可体验移动端适配。

### 5. 开始使用

打开 `http://localhost:3000`，注册并登录后即可新建笔记、搜索/收藏/归档、进入编辑器写作或切换到表格模式。AI 对话助手在编辑器右下角开启；在编辑器内选中一段文字可唤起 AI 写作工具条，顶栏闪电按钮进行写作诊断。多人打开同一篇笔记时自动进入协同编辑。

## 测试

```bash
# 后端
cd backend && mvn -B test

# 前端（类型检查 + 单测 + 构建）
cd frontend && npx tsc --noEmit --skipLibCheck && npm test && npm run build

# 协同服务
cd collab-server && npm test
```

CI 在每次 push 到 `master` 或 `feat/**` 分支、以及提交 PR 时自动运行上述检查，也可以在 Actions 页面手动触发（workflow_dispatch）。

## 设计与实现文档

| 文档 | 内容 |
|---|---|
| `docs/yjs-crdt-migration-plan.md` | STOMP 快照广播 → Yjs CRDT 的全量迁移方案与实施记录 |
| `docs/realtime-collaboration.md` | 实时协作通信链路实现 |
| `docs/collaboration-permission-changelog.md` | 协作权限分级（VIEW/EDIT/ADMIN）与协同双表一致性改造 |
| `docs/univer-spreadsheet-collaboration-plan.md` | 表格多人协同改造（无授权开源路线） |
| `docs/ngram-fulltext-search.md` | 全文搜索索引、查询策略与降级逻辑 |
| `docs/image-cleanup-scheduler-report.md` | 孤儿图片定时清理与图片生命周期治理 |
| `docs/mobile-responsive-adaptation-plan.md` | 移动端适配三期方案 |
| `deepnote-plan.md` | 项目初期规划（部分已被后续实现演进） |

## 路线图

- [x] 数学公式渲染（KaTeX）：`$...$` 行内、`$$...$$` 块级输入规则，点击公式弹窗编辑 LaTeX
- [x] 编辑页 AI 写作扩展：选中文本流式改写（13 种写作动作）、富文本插入、手动选择参考笔记与跨笔记写作诊断

## 目录结构

```text
backend/         Spring Boot 后端（Java 包 com.deepnote）
frontend/        React 前端
collab-server/   Node 协同服务
docs/            设计与功能报告
design/          早期原型设计稿
```
