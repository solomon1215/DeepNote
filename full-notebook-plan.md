# Full Notebook — 前后端分离笔记应用项目规划

> 版本：v2.0 | 更新时间：2026-08-21 | 设计稿已完成

---

## 1. 项目概览

### 1.1 项目简介

Full Notebook 是一个支持多人实时协作的全功能笔记应用，提供富文本编辑、Markdown 支持、标签管理和全文搜索等功能。

### 1.2 核心特性

| 特性 | 描述 |
|------|------|
| 富文本编辑 | 基于 TipTap 的所见即所得编辑器，支持格式化文本、图片、链接、代码块等 |
| Markdown | 原生 Markdown 编辑与实时预览，支持双向切换 |
| 标签分类 | 多标签管理，支持按标签筛选和归类 |
| 全文搜索 | 基于数据库全文索引的高效搜索 |
| 实时协作 | 基于 WebSocket + CRDT 的多人同时编辑 |
| 用户系统 | 注册、登录、JWT 认证、权限管理 |
| 国际化 | 中英文切换，localStorage 记忆用户语言偏好 |

### 1.3 设计规范

| 项目 | 值 |
|------|-----|
| 主色 | `#1E3A5F` (深蓝) |
| 强调色 | `#FF6B35` (橙色) |
| 成功色 | `#4CAF50` |
| 警告色 | `#FF9800` |
| 信息色 | `#2196F3` |
| 危险色 | `#E53E3E` |
| 标题字体 | Space Grotesk |
| 正文字体 | Inter |
| 圆角 | 4px / 8px / 12px / 16px / 9999px |

---

## 2. 技术栈总览

### 2.1 前端技术栈

```
frontend/
├── React 18+                  # UI 框架
├── TypeScript                 # 类型安全
├── Vite                       # 构建工具
├── Ant Design 5.x             # UI 组件库
├── @ant-design/icons          # 图标库
├── Redux Toolkit              # 状态管理
├── Redux Toolkit Query (RTKQ) # API 数据获取与缓存
├── React Router v6            # 路由管理
├── TipTap 2.x                 # 富文本编辑器核心
│   ├── @tiptap/starter-kit    # 基础扩展包
│   ├── @tiptap/extension-*    # 各种扩展
│   └── @tiptap/extension-collaboration  # 协作扩展
├── Yjs + y-websocket          # CRDT 实时协作
├── Axios                      # HTTP 客户端
├── i18next                    # 国际化框架
├── Tailwind CSS               # 工具类样式（辅助 antd）
└── Vitest + Testing Library   # 测试框架
```

### 2.2 后端技术栈

```
backend/
├── Java 17+ / Spring Boot 3.x       # 应用框架
├── Spring Security                   # 安全框架
├── Spring Data JPA                   # 数据访问
├── MySQL 8.x                         # 关系型数据库
├── Redis 7+                          # 缓存 + 会话 + 消息队列
├── Yjs (y-websocket server)          # CRDT 服务端
├── WebSocket (Spring WebSocket)      # 实时通信
├── Flyway                            # 数据库迁移
├── MapStruct                         # DTO 映射
├── Lombok                            # 代码简化
├── SpringDoc OpenAPI                  # API 文档
└── MinIO                             # 对象存储（图片附件）
```

### 2.3 基础设施

```
infrastructure/
├── Docker + Docker Compose          # 容器化
├── Nginx                            # 反向代理 + 静态资源
└── GitHub Actions                   # CI/CD
```

---

## 3. 页面布局设计（基于设计稿）

### 3.1 主页布局

```
┌──────────────┬──────────────────────────────────────────────┐
│   Logo       │  你好, John                                   │
│   搜索框     │  今天想记录点什么?                              │
│   ☰ 展开/收起│                                              │
│              │  ┌──────────┐ ┌──────────┐ ┌──────────┐     │
│   全部笔记   │  │ 新建笔记  │ │ 模板中心  │ │ AI 写作   │     │
│   收藏       │  └──────────┘ └──────────┘ └──────────┘     │
│   协作       │                                              │
│   归档       │  最近笔记          编辑过 | 浏览过 | 全部      │
│              │  ──────────────────────────────────────────  │
│              │  📄 产品需求文档 v2.0   工作 Planning  2分钟前 │
│              │  📄 前端技术选型笔记    学习          1小时前   │
│   ⚙ 🌐 👤   │  ...                                          │
└──────────────┴──────────────────────────────────────────────┘
```

- **左侧导航栏**：80px 收起（图标+文字），200px 展开（+搜索框），可折叠
- **右侧主内容区**：欢迎语 + 快捷操作卡片 + 筛选标签 + 笔记行列表

### 3.2 编辑器页布局

```
┌──────────────┬──────────────────────────────────────────────┐
│  ← 返回      │  产品需求文档 v2.0        4人协作中  分享 保存 │
│  🔍 搜索笔记 │  ──────────────────────────────────────────  │
│  ＋ 新建     │  B I U S  H1 H2 H3  ≡ ≡ ≡ ⊞  🔗 📷 <> ⊞   │
│              │  ──────────────────────────────────────────  │
│  产品需求文档 │                                              │
│  前端技术选型 │  Project Roadmap Q4                           │
│  会议纪要    │                                              │
│  读书笔记    │  This document outlines our strategic...      │
│  API 设计规范 │                                              │
│  周报模板    │  Objectives                                   │
│              │  • Launch the redesigned dashboard            │
│              │  • Complete API v2 migration                  │
│              │  ...                                          │
└──────────────┴──────────────────────────────────────────────┘
```

- **左侧笔记列表**：280px，固定宽度，带搜索和新建按钮
- **右侧编辑区**：工具栏 + 富文本编辑器 + 底部状态栏

### 3.3 登录页

居中卡片式登录表单，渐变背景 `#1E3A5F → #2D5A8F`

---

## 4. 数据库表设计

### 4.1 ER 图

```
┌─────────────┐       ┌─────────────┐       ┌─────────────┐
│    users    │       │    notes    │       │    tags     │
├─────────────┤       ├─────────────┤       ├─────────────┤
│ id (PK)     │◄──┐   │ id (PK)     │◄──┐   │ id (PK)     │
│ username    │   │   │ title       │   │   │ name        │
│ email       │   │   │ content     │   │   │ color       │
│ password    │   │   │ author_id   │───┘   │ user_id     │───┐
│ avatar      │   │   │ created_at  │       └─────────────┘   │
│ created_at  │   │   │ updated_at  │                         │
│ updated_at  │   │   │ is_deleted  │                         │
└─────────────┘   │   └─────────────┘                         │
                  │                                           │
                  │   ┌─────────────┐                         │
                  │   │  note_tags  │                         │
                  │   ├─────────────┤                         │
                  │   │ note_id (FK)│──────┐                  │
                  │   │ tag_id (FK) │◄─────┼──────────────────┘
                  │   └─────────────┘      │
                  │                        │
                  │   ┌─────────────┐      │
                  │   │ collaborators│      │
                  │   ├─────────────┤      │
                  │   │ note_id (FK)│──────┘
                  │   │ user_id (FK)│──────►(users.id)
                  │   │ permission  │
                  │   └─────────────┘
```

### 4.2 核心表结构

```sql
-- 用户表
CREATE TABLE users (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    username VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(100) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    avatar VARCHAR(500),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 笔记表
CREATE TABLE notes (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    title VARCHAR(255) NOT NULL,
    content LONGTEXT,
    author_id BIGINT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    is_deleted BOOLEAN DEFAULT FALSE,
    FOREIGN KEY (author_id) REFERENCES users(id)
);

-- 标签表
CREATE TABLE tags (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(50) NOT NULL,
    color VARCHAR(7) DEFAULT '#3B82F6',
    user_id BIGINT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id),
    UNIQUE KEY unique_tag_user (name, user_id)
);

-- 笔记-标签关联表
CREATE TABLE note_tags (
    note_id BIGINT NOT NULL,
    tag_id BIGINT NOT NULL,
    PRIMARY KEY (note_id, tag_id),
    FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

-- 协作者表
CREATE TABLE collaborators (
    id BIGINT PRIMARY KEY AUTO_INCREMENT,
    note_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    permission ENUM('VIEW', 'EDIT', 'ADMIN') DEFAULT 'VIEW',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY unique_collab (note_id, user_id)
);

-- 全文索引
ALTER TABLE notes ADD FULLTEXT INDEX ft_notes_content (title, content);
```

---

## 5. 核心 API 设计

### 5.1 认证相关

```
POST   /api/auth/register        # 用户注册
POST   /api/auth/login           # 用户登录
POST   /api/auth/refresh         # 刷新 Token
POST   /api/auth/logout          # 退出登录
```

### 5.2 笔记相关

```
GET    /api/notes                # 获取笔记列表（支持分页、标签筛选）
POST   /api/notes                # 创建笔记
GET    /api/notes/:id            # 获取笔记详情
PUT    /api/notes/:id            # 更新笔记
DELETE /api/notes/:id            # 删除笔记（软删除）
```

### 5.3 标签相关

```
GET    /api/tags                 # 获取用户所有标签
POST   /api/tags                 # 创建标签
PUT    /api/tags/:id             # 更新标签
DELETE /api/tags/:id             # 删除标签
```

### 5.4 搜索相关

```
GET    /api/search?q=keyword     # 全文搜索笔记
```

### 5.5 协作相关

```
POST   /api/notes/:id/collaborators       # 添加协作者
GET    /api/notes/:id/collaborators       # 获取协作者列表
DELETE /api/notes/:id/collaborators/:uid  # 移除协作者
```

### 5.6 WebSocket 端点

```
WS     /ws/collaboration/:noteId   # 实时协作连接
```

---

## 6. 前端组件结构

```
src/
├── components/
│   ├── layout/                     # 布局组件
│   │   ├── AppLayout.tsx           # 主页布局（可折叠侧边栏 + 主内容区）
│   │   ├── EditorLayout.tsx        # 编辑器布局（笔记列表侧边栏 + 编辑区）
│   │   ├── CollapsibleSidebar.tsx  # 可折叠导航侧边栏
│   │   └── Topbar.tsx              # 编辑器顶栏
│   │
│   ├── editor/                     # 编辑器组件
│   │   ├── TipTapEditor.tsx        # TipTap 主编辑器
│   │   ├── EditorToolbar.tsx       # 工具栏（加粗/斜体/标题/列表等）
│   │   ├── EditorFooter.tsx        # 底部状态栏（字数/保存状态）
│   │   └── MarkdownPreview.tsx     # Markdown 预览
│   │
│   ├── notes/                      # 笔记组件
│   │   ├── NoteRow.tsx             # 笔记行（主页表格行）
│   │   ├── NoteListTable.tsx       # 笔记列表表格（带筛选标签）
│   │   ├── EditorNoteList.tsx      # 编辑器左侧笔记列表
│   │   └── WelcomeSection.tsx      # 欢迎区 + 快捷操作卡片
│   │
│   ├── tags/                       # 标签组件
│   │   ├── TagBadge.tsx            # 标签徽章（antd Tag 封装）
│   │   └── TagFilter.tsx           # 标签筛选 tabs
│   │
│   ├── collaboration/              # 协作组件
│   │   ├── CollaboratorAvatars.tsx # 协作者头像堆叠
│   │   ├── CollaboratorCursor.tsx  # 协作者光标
│   │   └── PresenceIndicator.tsx   # 在线状态指示
│   │
│   └── auth/                       # 认证组件
│       ├── LoginForm.tsx           # 登录表单（antd Form）
│       └── ProtectedRoute.tsx      # 路由守卫
│
├── pages/                          # 页面组件
│   ├── LoginPage.tsx               # 登录页
│   ├── DashboardPage.tsx           # 主页（欢迎+快捷操作+笔记列表）
│   └── NoteEditorPage.tsx          # 编辑器页
│
├── store/                          # Redux Store
│   ├── index.ts
│   ├── api/                        # RTK Query API
│   │   ├── authApi.ts
│   │   ├── notesApi.ts
│   │   └── tagsApi.ts
│   └── slices/
│       ├── authSlice.ts
│       └── appSlice.ts             # 侧边栏状态、语言等
│
├── hooks/
│   ├── useAuth.ts
│   ├── useNotes.ts
│   ├── useCollaboration.ts
│   └── useCollapsibleSidebar.ts    # 侧边栏折叠逻辑
│
├── i18n/                           # 国际化
│   ├── index.ts                    # i18next 配置
│   └── locales/
│       ├── zh.json                 # 中文翻译
│       └── en.json                 # 英文翻译
│
├── services/
│   ├── websocket.ts
│   └── yjs.ts
│
├── styles/
│   ├── tokens.ts                   # 设计 Token 导出
│   └── global.css                  # 全局样式 + Tailwind
│
└── utils/
    ├── date.ts
    └── format.ts
```

---

## 7. 实时协作技术实现方案

### 7.1 架构设计

```
┌─────────────────────────────────────────────────────────────┐
│                     客户端 (Browser)                          │
│                                                             │
│   ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐   │
│   │   TipTap    │  │  Yjs Doc   │  │   y-websocket   │   │
│   │   Editor    │──│  (CRDT)    │──│   Provider      │   │
│   └─────────────┘  └─────────────┘  └────────┬────────┘   │
│                                               │            │
└───────────────────────────────────────────────┼────────────┘
                                                │ WebSocket
                                                │
┌───────────────────────────────────────────────┼────────────┐
│                 服务端 (Spring Boot)            │            │
│                                               │            │
│   ┌───────────────────────────────────────────▼────────┐   │
│   │              Yjs WebSocket Server                  │   │
│   │   ┌─────────────┐  ┌─────────────┐  ┌──────────┐ │   │
│   │   │  Room       │  │  Awareness  │  │  Sync    │ │   │
│   │   │  Manager    │  │  Protocol   │  │  Engine  │ │   │
│   │   └─────────────┘  └─────────────┘  └──────────┘ │   │
│   │   ┌─────────────────────────────────────────────┐ │   │
│   │   │           Persistence Layer                 │ │   │
│   │   │  - Redis (热点缓存)  - MySQL (持久化)        │ │   │
│   │   └─────────────────────────────────────────────┘ │   │
│   └───────────────────────────────────────────────────┘   │
└───────────────────────────────────────────────────────────┘
```

### 7.2 数据持久化策略

- **即时保存**：debounce 3秒自动保存到 Redis
- **定时同步**：每 30 秒从 Redis 同步到 MySQL
- **关闭保存**：用户离开时强制保存

---

## 8. 部署架构

```yaml
# docker-compose.yml
services:
  nginx:        # 反向代理 + 前端静态资源
  backend:      # Spring Boot 应用
  mysql:        # 数据库
  redis:        # 缓存
  minio:        # 对象存储
```

---

## 9. 开发计划与里程碑

### Phase 1: 基础框架搭建（1-2周）

- [ ] 初始化前后端项目（Vite + React + Ant Design / Spring Boot）
- [ ] 配置 Docker Compose 开发环境
- [ ] 实现用户认证（注册、登录、JWT）
- [ ] 搭建 Redux Store + RTK Query
- [ ] 配置 i18next 国际化

### Phase 2: 主页与笔记功能（2-3周）

- [ ] 实现主页布局（可折叠侧边栏 + 欢迎区 + 快捷操作 + 笔记表格）
- [ ] 实现笔记 CRUD API
- [ ] 集成 TipTap 编辑器
- [ ] 实现编辑器页布局（左侧笔记列表 + 右侧编辑区）
- [ ] 实现标签系统
- [ ] 实现搜索功能

### Phase 3: 实时协作（2-3周）

- [ ] 集成 Yjs + WebSocket
- [ ] 实现协作状态同步
- [ ] 实现协作者管理
- [ ] 实现光标位置显示

### Phase 4: 优化与部署（1-2周）

- [ ] 性能优化
- [ ] 编写单元测试
- [ ] 配置 CI/CD
- [ ] 生产环境部署
