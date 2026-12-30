# DeepNote

[![CI](https://github.com/solomon1215/DeepNote/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/solomon1215/DeepNote/actions/workflows/ci.yml)

DeepNote 是一个全栈 AI 笔记应用，支持 Markdown 笔记、在线表格、版本历史、图片上传、AI 写作助手与多人实时协同编辑。

## 功能特性

- **笔记管理**：Markdown 编辑器、标签、收藏、归档、搜索分页、最近编辑 / 已收藏 / 全部视图
- **在线表格**：基于 Univer 的表格编辑，支持模板创建与复用
- **版本历史**：手动保存与自动快照，可查看和恢复历史版本
- **AI 写作助手**：接入 DeepSeek，在编辑器内对话生成与润色内容
- **图片上传**：本地存储抽象，支持定时清理未被引用的图片文件
- **实时协同**：基于 Yjs + Hocuspocus 的多端同步编辑
- **导入导出**：富文本支持 Markdown 导入与 Markdown / PDF 导出，表格支持 Excel 导入与 Excel / PDF 导出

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
| backend | 8080 | Spring Boot 核心接口：鉴权、笔记/标签/模板/版本、图片、AI 代理、定时清理 |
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

### 4. 开始使用

打开 `http://localhost:3000`，注册并登录后即可新建笔记、搜索/收藏/归档、进入编辑器写作或切换到表格模式，AI 助手在编辑器右下角开启，多人打开同一篇笔记时自动进入协同编辑。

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

## 目录结构

```text
backend/         Spring Boot 后端（Java 包 com.deepnote）
frontend/        React 前端
collab-server/   Node 协同服务
docs/            设计与功能报告
design/          早期原型设计稿
```
