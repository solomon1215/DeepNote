# DeepNote

[![CI](https://github.com/solomon1215/DeepNote/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/solomon1215/DeepNote/actions/workflows/ci.yml)

DeepNote 是一个全栈 AI 笔记应用，支持 Markdown 笔记、表格协同编辑与 AI 写作助手。

## 技术栈

- **前端**：Vite + React + TypeScript + Ant Design + Tiptap + RTK Query
- **后端**：Spring Boot + MyBatis + MySQL + JWT（HttpOnly Cookie 鉴权）
- **协同**：Hocuspocus（Yjs）实时协作、Univer 表格
- **存储**：本地文件存储（可替换为对象存储）、图片上传与定时清理
- **测试与 CI**：JUnit + Vitest + Node Test，GitHub Actions 自动执行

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
