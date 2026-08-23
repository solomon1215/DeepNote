# DeepNote 实时协作通信实现文档

## 1. 技术架构概览

### 1.1 技术栈

| 层级 | 技术 | 作用 |
|------|------|------|
| 前端 | `@stomp/stompjs` v7.3 | STOMP over WebSocket 客户端 |
| 前端 | React Hooks | 状态管理与生命周期 |
| 前端 | Tiptap | 富文本编辑器 |
| 后端 | Spring WebSocket | STOMP 消息代理 |
| 后端 | SimpMessagingTemplate | 服务端消息广播 |
| 协议 | STOMP 1.1 | 基于 WebSocket 的消息协议 |
| 认证 | JWT (HS256) | 握手阶段身份验证 |

### 1.2 整体架构

```
┌──────────────┐         ┌──────────────────────────────┐         ┌──────────────┐
│   Browser A  │◄─WS───►│        Spring Boot            │◄─WS───►│   Browser B  │
│              │         │                              │         │              │
│ stompjs      │         │  ┌────────────────────────┐  │         │ stompjs      │
│   │          │         │  │ SimpMessagingTemplate   │  │         │   │          │
│   ▼          │         │  │   (广播到 /topic/*)     │  │         │   ▼          │
│ subscribe    │         │  └──────────▲─────────────┘  │         │ subscribe    │
│ /topic/collab│         │             │                  │         │ /topic/collab│
│   │          │         │  ┌──────────┴─────────────┐  │         │   │          │
│   ▼          │         │  │ NoteCollabController    │  │         │   ▼          │
│ editor       │         │  │ @MessageMapping         │  │         │ editor       │
│ .setContent()│         │  │ /app/collab/{noteId}    │  │         │ .setContent()│
└──────┬───────┘         │  └──────────▲─────────────┘  │         └──────┬───────┘
       │                 │             │                  │                │
       │  publish        │  ┌──────────┴─────────────┐  │   publish       │
       └────────────────►│  │ ChannelInterceptor      │  │◄────────────────┘
                         │  │ (JWT 认证)              │  │
                         │  └──────────▲─────────────┘  │
                         │             │                  │
                         │  ┌──────────┴─────────────┐  │
                         │  │ TokenHandshakeHandler   │  │
                         │  │ (HTTP→WS 升级认证)      │  │
                         │  └────────────────────────┘  │
                         └──────────────────────────────┘
                                    ▲
                                    │ ?token=xxx
                           ws://localhost:8080/ws
```

### 1.3 STOMP 消息路由

| 方向 | 目的地格式 | 用途 |
|------|-----------|------|
| 客户端 → 服务端 | `/app/collab/{noteId}` | 发送编辑/加入/离开消息 |
| 服务端 → 客户端 | `/topic/collab/{noteId}` | 广播内容变更/用户列表 |

---

## 2. 后端实现

### 2.1 WebSocket 配置

**文件**: `backend/src/main/java/com/fullnotebook/config/WebSocketConfig.java`

#### 2.1.1 STOMP 消息代理配置

```java
@Override
public void configureMessageBroker(MessageBrokerRegistry config) {
    config.enableSimpleBroker("/topic");              // 订阅前缀
    config.setApplicationDestinationPrefixes("/app"); // 应用前缀
}
```

- `enableSimpleBroker("/topic")`: 启用内存中的简单消息代理，所有以 `/topic` 开头的目的地由代理管理，支持一对多广播
- `setApplicationDestinationPrefixes("/app")`: 所有以 `/app` 开头的消息会路由到 `@MessageMapping` 注解的 Controller 方法

#### 2.1.2 WebSocket 端点注册

```java
@Override
public void registerStompEndpoints(StompEndpointRegistry registry) {
    registry.addEndpoint("/ws")
            .setAllowedOriginPatterns("*")
            .setAllowedOrigins("*")
            .setHandshakeHandler(new TokenHandshakeHandler(jwtProvider));
}
```

**关键决策**: 不使用 `.withSockJS()`。SockJS 端点不接受原生 WebSocket 升级请求（返回 400），而 `@stomp/stompjs` 在 Vite 环境下使用原生 WebSocket。

#### 2.1.3 JWT 握手认证 (TokenHandshakeHandler)

```java
private static class TokenHandshakeHandler extends DefaultHandshakeHandler {
    private final JwtProvider jwtProvider;

    @Override
    protected Principal determineUser(
            ServerHttpRequest request,
            WebSocketHandler wsHandler,
            Map<String, Object> attributes) {

        // 方式1: 从 URL 查询参数提取 token
        URI uri = request.getURI();
        String query = uri.getQuery();
        if (query != null) {
            String[] params = query.split("&");
            for (String param : params) {
                String[] kv = param.split("=", 2);
                if (kv.length == 2 && "token".equals(kv[0])) {
                    String token = kv[1];
                    if (jwtProvider.validateToken(token)) {
                        Long userId = jwtProvider.getUserIdFromToken(token);
                        attributes.put("token", token);
                        attributes.put("userId", userId);
                        return () -> String.valueOf(userId);
                    }
                }
            }
        }

        // 方式2: 从 Authorization HTTP 头提取（备用）
        String authHeader = request.getHeaders().getFirst("Authorization");
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            String token = authHeader.substring(7);
            if (jwtProvider.validateToken(token)) {
                Long userId = jwtProvider.getUserIdFromToken(token);
                attributes.put("token", token);
                attributes.put("userId", userId);
                return () -> String.valueOf(userId);
            }
        }

        return super.determineUser(request, wsHandler, attributes);
    }
}
```

**为什么通过 URL 传递 Token?**

浏览器的原生 `WebSocket` 构造函数 `new WebSocket(url)` 不支持设置自定义 HTTP 头。`@stomp/stompjs` 的 `connectHeaders` 选项是在 STOMP CONNECT 帧体中传递，不是 HTTP 头。因此唯一可靠的方式是将 token 放入 URL 查询参数。

#### 2.1.4 入站通道拦截器 (ChannelInterceptor)

```java
@Override
public void configureClientInboundChannel(ChannelRegistration registration) {
    registration.interceptors(new ChannelInterceptor() {
        @Override
        public Message<?> preSend(Message<?> message, MessageChannel channel) {
            StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(
                message, StompHeaderAccessor.class);

            if (accessor != null && accessor.getCommand() != null
                    && accessor.getSessionAttributes() != null) {

                String token = (String) accessor.getSessionAttributes().get("token");

                if (token == null || token.isEmpty()) {
                    var authHeaders = accessor.getNativeHeader("Authorization");
                    if (authHeaders != null && !authHeaders.isEmpty()) {
                        token = authHeaders.get(0).replace("Bearer ", "");
                    }
                }

                if (token != null && !token.isEmpty()
                        && jwtProvider.validateToken(token)) {
                    Long userId = jwtProvider.getUserIdFromToken(token);
                    accessor.getSessionAttributes().put("token", token);
                    accessor.getSessionAttributes().put("userId", userId);
                }
            }
            return message;
        }
    });
}
```

此拦截器对**每条 STOMP 消息**执行，确保 session attributes 中始终有有效的用户身份。

---

### 2.2 消息 DTO

**文件**: `backend/src/main/java/com/fullnotebook/dto/NoteCollabMessage.java`

```java
@Data
@NoArgsConstructor
@AllArgsConstructor
public class NoteCollabMessage {
    private Long noteId;
    private Long userId;
    private String username;
    private String content;
    private String title;
    private String type;
    private List<UserInfo> users;

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class UserInfo {
        private Long userId;
        private String username;
    }
}
```

**消息类型说明**:

| type | 触发时机 | 携带数据 | 是否持久化 |
|------|---------|---------|-----------|
| `join` | 用户连接后 | userId, username | 否 |
| `leave` | 用户断开前 | userId, username | 否 |
| `content` | 用户编辑内容 | content, title | **是**（写入 MySQL） |
| `title` | 用户编辑标题 | title | 否 |
| `user_list` | 服务端广播 | users[] | 否 |

---

### 2.3 协作控制器

**文件**: `backend/src/main/java/com/fullnotebook/controller/NoteCollabController.java`

#### 2.3.1 在线用户管理

```java
private final Map<Long, Map<Long, String>> onlineUsers = new ConcurrentHashMap<>();
// 结构: noteId -> {userId -> username}
```

纯内存存储，服务器重启后清空。生产环境应使用 Redis。

#### 2.3.2 消息处理主逻辑

```java
@MessageMapping("/collab/{noteId}")
public void handleNoteUpdate(
        @DestinationVariable Long noteId,
        @Payload NoteCollabMessage message,
        StompHeaderAccessor headerAccessor) {

    message.setNoteId(noteId);

    // 从 session attributes 提取用户身份
    String token = null;
    if (headerAccessor.getSessionAttributes() != null) {
        token = (String) headerAccessor.getSessionAttributes().get("token");
    }
    if (token != null && jwtProvider.validateToken(token)) {
        Long userId = jwtProvider.getUserIdFromToken(token);
        message.setUserId(userId);
    }

    String destination = "/topic/collab/" + noteId;

    // === 处理 join ===
    if ("join".equals(message.getType())) {
        onlineUsers.computeIfAbsent(noteId, k -> new ConcurrentHashMap<>())
                .put(message.getUserId(), message.getUsername());

        NoteCollabMessage userListMsg = new NoteCollabMessage();
        userListMsg.setNoteId(noteId);
        userListMsg.setType("user_list");
        userListMsg.setUsers(getUserList(noteId));
        messagingTemplate.convertAndSend(destination, userListMsg);
        return;
    }

    // === 处理 leave ===
    if ("leave".equals(message.getType())) {
        Map<Long, String> users = onlineUsers.get(noteId);
        if (users != null) {
            users.remove(message.getUserId());
            if (users.isEmpty()) onlineUsers.remove(noteId);
        }

        NoteCollabMessage userListMsg = new NoteCollabMessage();
        userListMsg.setNoteId(noteId);
        userListMsg.setType("user_list");
        userListMsg.setUsers(getUserList(noteId));
        messagingTemplate.convertAndSend(destination, userListMsg);
        return;
    }

    // === 处理 content（含数据库持久化） ===
    if ("content".equals(message.getType()) && message.getContent() != null) {
        Note note = noteMapper.findById(noteId);
        if (note != null) {
            note.setTitle(message.getTitle() != null ? message.getTitle() : note.getTitle());
            note.setContent(message.getContent());
            noteMapper.update(note);
        }
    }

    // 广播原始消息
    messagingTemplate.convertAndSend(destination, message);
}
```

**为什么用 `SimpMessagingTemplate` 而不是 `@SendTo`?**

`@SendTo` 只能广播与入站消息相同的内容。`user_list` 消息需要组装完整用户列表后发送，必须使用 `SimpMessagingTemplate.convertAndSend()` 灵活控制广播内容。

---

### 2.4 Spring Security 配置

**文件**: `backend/src/main/java/com/fullnotebook/config/SecurityConfig.java`

```java
.authorizeHttpRequests(auth -> auth
    .requestMatchers("/api/auth/**").permitAll()
    .requestMatchers("/ws", "/ws/**").permitAll()
    .anyRequest().authenticated()
)
```

**注意**: `"/ws/**"` 不匹配 `/ws` 精确路径，必须同时写 `"/ws", "/ws/**"`。

---

## 3. 前端实现

### 3.1 Vite 代理配置

**文件**: `frontend/vite.config.ts`

```typescript
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:8080',
        ws: true,
      },
    },
  },
});
```

Vite 8 的 WebSocket 代理在某些场景下不工作，因此前端在开发环境直连 `ws://localhost:8080`。

---

### 3.2 协作 Hook

**文件**: `frontend/src/hooks/useNoteCollaboration.ts`

#### 3.2.1 接口定义

```typescript
export interface CollabUser {
  userId: number;
  username: string;
}

interface CollabMessage {
  noteId: number;
  userId: number;
  username: string;
  content?: string;
  title?: string;
  type: 'content' | 'title' | 'cursor' | 'join' | 'leave' | 'user_list';
  users?: CollabUser[];
}

interface UseNoteCollaborationProps {
  noteId: number;
  userId: number;
  username: string;
  onRemoteContentChange?: (content: string) => void;
  onRemoteTitleChange?: (title: string) => void;
}
```

#### 3.2.2 WebSocket 连接建立

```typescript
export function useNoteCollaboration({ noteId, userId, username, ... }) {
  const clientRef = useRef<Client | null>(null);
  const isRemoteUpdate = useRef(false);
  const [onlineUsers, setOnlineUsers] = useState<CollabUser[]>([]);

  useEffect(() => {
    if (!noteId || !userId) return;

    const token = localStorage.getItem('notebook-token');
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsHost = import.meta.env.DEV ? 'localhost:8080' : window.location.host;
    const wsUrl = `${protocol}//${wsHost}/ws?token=${token || ''}`;

    const client = new Client({
      webSocketFactory: () => new WebSocket(wsUrl),
      reconnectDelay: 5000,
      heartbeatIncoming: 4000,
      heartbeatOutgoing: 4000,
    });

    client.activate();
    clientRef.current = client;

    return () => {
      client.deactivate();
    };
  }, [noteId, userId, username, onRemoteContentChange, onRemoteTitleChange]);
}
```

#### 3.2.3 订阅与消息处理

```typescript
onConnect: () => {
  // 1. 订阅笔记的广播频道
  client.subscribe(`/topic/collab/${noteId}`, (message: any) => {
    const msg: CollabMessage = JSON.parse(message.body);

    // 处理在线用户列表更新
    if (msg.type === 'user_list' && msg.users) {
      setOnlineUsers(msg.users);  // 直接替换
      return;
    }

    // 忽略自己的消息
    if (msg.userId === userId) return;

    // 标记为远程更新，防止回环
    isRemoteUpdate.current = true;

    if (msg.type === 'content' && msg.content !== undefined) {
      onRemoteContentChange?.(msg.content);
    }
    if (msg.type === 'title' && msg.title !== undefined) {
      onRemoteTitleChange?.(msg.title);
    }

    setTimeout(() => { isRemoteUpdate.current = false; }, 100);
  });

  // 2. 发送 join 消息
  client.publish({
    destination: `/app/collab/${noteId}`,
    body: JSON.stringify({ noteId, userId, username, type: 'join' }),
  });

  // 3. 乐观设置自己为在线
  setOnlineUsers([{ userId, username }]);
},
```

#### 3.2.4 防回环机制 (isRemoteUpdate)

```typescript
const isRemoteUpdate = useRef(false);

// 接收远程消息时
isRemoteUpdate.current = true;
onRemoteContentChange?.(msg.content);
setTimeout(() => { isRemoteUpdate.current = false; }, 100);

// 广播本地编辑时
const broadcastContentChange = useCallback((content: string, title?: string) => {
  if (isRemoteUpdate.current) return;  // 远程更新中，跳过广播
  if (!clientRef.current?.connected) return;

  clientRef.current.publish({
    destination: `/app/collab/${noteId}`,
    body: JSON.stringify({ noteId, userId, username, content, title, type: 'content' }),
  });
}, [noteId, userId, username]);
```

**原理**: 当收到远程更新并应用到编辑器时，Tiptap 会触发 `onUpdate`。如果没有 `isRemoteUpdate` 标记，`onUpdate` 会再次广播内容，形成无限循环。100ms 窗口足以让 Tiptap 的 `onUpdate` 完成执行。

---

### 3.3 编辑器集成

**文件**: `frontend/src/pages/NoteEditorPage.tsx`

#### 3.3.1 Hook 调用与回调绑定

```typescript
const handleRemoteContentChange = useCallback((content: string) => {
  if (editorRef.current) {
    editorRef.current.commands.setContent(content, false);
    // false = 不触发 onUpdate，避免回环
  }
}, []);

const handleRemoteTitleChange = useCallback((remoteTitle: string) => {
  setTitle(remoteTitle);
}, []);

const { broadcastContentChange, broadcastTitleChange, isConnected, onlineUsers } =
  useNoteCollaboration({
    noteId: noteId || 0,
    userId: currentUserId,
    username: currentUsername,
    onRemoteContentChange: handleRemoteContentChange,
    onRemoteTitleChange: handleRemoteTitleChange,
  });
```

#### 3.3.2 broadcastRef 防闭包陷阱

```typescript
const broadcastRef = useRef(broadcastContentChange);
broadcastRef.current = broadcastContentChange;  // 每次渲染更新引用
const broadcastTitleRef = useRef(broadcastTitleChange);
broadcastTitleRef.current = broadcastTitleChange;
```

**问题**: `useEditor` 的 `onUpdate` 闭包在首次渲染时创建，捕获的 `broadcastContentChange` 是初始值。后续渲染中 `broadcastContentChange` 因 `useCallback` 依赖变化而更新，但 `onUpdate` 闭包仍持有旧引用。

**解决**: 用 `useRef` 持有最新引用，`onUpdate` 中通过 `broadcastRef.current` 调用。

#### 3.3.3 Tiptap onUpdate → 广播

```typescript
const editor = useEditor({
  // ...
  onUpdate: () => {
    setSaveStatus('unsaved');
    debouncedSave();  // 3 秒防抖 REST 保存
    if (editorRef.current) {
      broadcastRef.current(editorRef.current.getHTML(), titleRef.current);
    }
  },
});
```

#### 3.3.4 协作状态 UI

```tsx
<div className="collab-status">
  <span className={`collab-dot ${isConnected ? 'online' : ''}`} />
  <span className="collab-text">
    {isConnected ? `${onlineUsers.length} 人协作中` : '未连接'}
  </span>
  <div className="collab-avatars">
    {onlineUsers.map((user, index) => (
      <img
        key={user.userId}
        src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${user.username}`}
        alt={user.username}
        className="collab-avatar-stacked"
        title={user.username}
        style={{ zIndex: onlineUsers.length - index }}
      />
    ))}
  </div>
</div>
```

#### 3.3.5 底部连接状态指示

```tsx
<span style={{ color: isConnected ? '#52c41a' : '#ff4d4f' }}>
  {isConnected ? '🟢 实时同步已连接' : '🔴 实时同步未连接'}
</span>
```

---

## 4. 端到端消息流

### 4.1 连接建立流程

```
用户打开笔记页面
    │
    ▼
useEffect 触发，读取 localStorage 中的 JWT token
    │
    ▼
构建 WebSocket URL: ws://localhost:8080/ws?token=xxx
    │
    ▼
new WebSocket(url) 发起 HTTP 升级请求
    │
    ▼
Spring TokenHandshakeHandler.determineUser()
    ├── 从 URL query 参数提取 token
    ├── jwtProvider.validateToken(token) 验证
    ├── jwtProvider.getUserIdFromToken(token) 提取 userId
    ├── 存入 session attributes: {token, userId}
    └── 返回 Principal(userId)
    │
    ▼
WebSocket 连接建立，STOMP 握手完成
    │
    ▼
ChannelInterceptor.preSend() 对每条 STOMP 消息执行
    ├── 从 session attributes 读取 token
    ├── 验证 token 有效性
    └── 确保 userId 始终可用
```

### 4.2 用户加入流程

```
浏览器 A 连接成功，onConnect 触发
    │
    ├──► client.subscribe("/topic/collab/28") 订阅频道
    │
    ├──► client.publish("/app/collab/28", {type:"join"})
    │         │
    │         ▼
    │    Controller.handleNoteUpdate()
    │         ├── onlineUsers.computeIfAbsent(28, ...)
    │         │   .put(userIdA, "Alice")
    │         │
    │         ├── 组装 user_list 消息
    │         └── messagingTemplate.convertAndSend("/topic/collab/28", userListMsg)
    │                   │
    │                   ▼
    │         浏览器 A 收到 user_list → setOnlineUsers([{userIdA, "Alice"}])
    │
    ▼
浏览器 B 连接成功，onConnect 触发
    │
    ├──► client.subscribe("/topic/collab/28")
    │
    ├──► client.publish("/app/collab/28", {type:"join"})
    │         │
    │         ▼
    │    Controller.handleNoteUpdate()
    │         ├── onlineUsers[28].put(userIdB, "Bob")
    │         │
    │         ├── 组装 user_list: [{userIdA,"Alice"}, {userIdB,"Bob"}]
    │         └── messagingTemplate.convertAndSend("/topic/collab/28", userListMsg)
    │                   │
    │                   ▼
    │         浏览器 A 收到 → setOnlineUsers([{A}, {B}])  显示 2 人
    │         浏览器 B 收到 → setOnlineUsers([{A}, {B}])  显示 2 人
    │
    ▼
两个浏览器都正确显示 2 人协作中 + 双方头像
```

### 4.3 内容同步流程

```
用户 A 在 Tiptap 编辑器中输入
    │
    ▼
Tiptap 触发 onUpdate 回调
    │
    ├──► setSaveStatus('unsaved')
    ├──► debouncedSave() (3 秒后通过 REST API 保存)
    │
    ├──► broadcastRef.current(html, title)
    │         │
    │         ├── 检查 isRemoteUpdate.current === true? → 跳过
    │         ├── 检查 clientRef.current?.connected === false? → 跳过
    │         │
    │         ▼
    │    client.publish("/app/collab/28", {
    │        noteId: 28, userId: 1, username: "Alice",
    │        content: "<p>Hello</p>", title: "My Note",
    │        type: "content"
    │    })
    │         │
    │         ▼
    │    Controller.handleNoteUpdate()
    │         │
    │         ├── Note note = noteMapper.findById(28)
    │         ├── note.setContent(message.getContent())
    │         ├── noteMapper.update(note)  ← 实时写入 MySQL
    │         │
    │         └── messagingTemplate.convertAndSend("/topic/collab/28", message)
    │                   │
    │                   ▼
    │         浏览器 B 收到消息
    │              │
    │              ├── msg.userId === userIdB? → 否，继续处理
    │              │
    │              ├── isRemoteUpdate.current = true  ← 开启防回环
    │              │
    │              ├── onRemoteContentChange(msg.content)
    │              │       │
    │              │       ▼
    │              │   editor.commands.setContent("<p>Hello</p>", false)
    │              │                              ↑ false = 不触发 onUpdate
    │              │
    │              └── setTimeout(() => isRemoteUpdate = false, 100ms)
    │
    ▼
用户 B 的编辑器内容实时更新为 "<p>Hello</p>"
```

### 4.4 标题同步流程

```
用户 A 在标题输入框输入
    │
    ▼
onChange 触发 → setTitle(value) + broadcastTitleRef.current(value)
    │
    ▼
client.publish("/app/collab/28", {
    noteId: 28, userId: 1, username: "Alice",
    title: "New Title", type: "title"
})
    │
    ▼
Controller: type 不是 "content"，跳过数据库持久化
    │
    ▼
广播到 /topic/collab/28
    │
    ▼
浏览器 B: onRemoteTitleChange(msg.title) → setTitle("New Title")
```

### 4.5 断开连接流程

```
用户关闭浏览器标签页
    │
    ▼
React 组件卸载 → useEffect cleanup 执行
    │
    ├──► client.deactivate()  ← 优雅关闭 STOMP 连接
    │
    ├──► 前端 onDisconnect 触发
    │       └── setOnlineUsers([])
    │
    ▼
WebSocket 连接关闭
    │
    ▼
后端检测到连接断开（下次广播时自动移除）
    │
    ├──► onlineUsers[28].remove(userIdA)
    │
    └──► 广播 user_list 给剩余用户
```

---

## 5. 关键设计决策

### 5.1 URL 传递 Token 的原因

| 方案 | 是否可行 | 原因 |
|------|---------|------|
| `connectHeaders: {Authorization}` | ❌ | STOMP 帧头，不是 HTTP 头，`getNativeHeader()` 读不到 |
| URL query `?token=xxx` | ✅ | 原生 WebSocket 支持，握手时 HTTP 头可提取 |
| Cookie | ❌ | WebSocket 不自动发送 Cookie |
| localStorage + 后端直读 | ❌ | WebSocket 握手是 HTTP，但升级后无法读取 |

**最终方案**: URL query 参数 + `TokenHandshakeHandler` 在握手阶段提取。

### 5.2 user_list 广播 vs 独立 join/leave

| 方案 | 问题 |
|------|------|
| 各客户端自行维护 join/leave | 后加入的客户端错过先前的 join 消息，导致人数不一致 |
| 服务端维护 user_list 广播 | ✅ 所有客户端看到一致的在线列表 |

### 5.3 isRemoteUpdate 100ms 窗口

```
远程消息到达
    │
    ├── isRemoteUpdate = true
    ├── 应用内容到编辑器
    ├── Tiptap 触发 onUpdate
    │       └── broadcastContentChange() 检查 isRemoteUpdate → 跳过
    │
    └── 100ms 后 isRemoteUpdate = false
```

Tiptap 的 `onUpdate` 是同步执行的，100ms 窗口足够覆盖。

### 5.4 setContent(content, false)

```typescript
editor.commands.setContent(content, false);
//                              ^^^^^
//                              false = "emitUpdate = false"
```

`false` 告诉 Tiptap 不要触发 `onUpdate` 事件。这是**双重防回环**：
- 第一层：`isRemoteUpdate` 标记（即使 `onUpdate` 被触发也会跳过广播）
- 第二层：`setContent` 的 `emitUpdate=false`（根本不触发 `onUpdate`）

### 5.5 broadcastRef 防闭包过期

```typescript
// useEditor 的 onUpdate 在首次渲染时创建闭包
// broadcastContentChange 是 useCallback 返回的稳定引用
// 但 useEffect 重新执行时会创建新的 client 和新的 broadcastContentChange
// onUpdate 闭包捕获的是旧的 broadcastContentChange

// 解决: 用 ref 始终持有最新引用
const broadcastRef = useRef(broadcastContentChange);
broadcastRef.current = broadcastContentChange;  // 每次渲染更新
// onUpdate 中: broadcastRef.current(html, title)  ← 永远是最新函数
```

---

## 6. 数据库交互

### 6.1 content 消息实时写入 MySQL

当 `type === "content"` 时，后端**立即**将内容写入数据库（无防抖/批量）：

```java
if ("content".equals(message.getType()) && message.getContent() != null) {
    Note note = noteMapper.findById(noteId);
    if (note != null) {
        note.setTitle(message.getTitle() != null ? message.getTitle() : note.getTitle());
        note.setContent(message.getContent());
        noteMapper.update(note);
    }
}
```

### 6.2 双重持久化机制

| 路径 | 触发方式 | 频率 | 用途 |
|------|---------|------|------|
| WebSocket | 每次内容变更 | 实时 | 多人协作时实时同步 |
| REST API | 3 秒防抖 | 定期 | 兜底保存，防止 WebSocket 丢失 |

---

## 7. 踩坑记录

### 7.1 SockJS 400 错误

**现象**: `WebSocket connection to 'ws://localhost:3000/ws' failed: Unexpected response code: 400`

**原因**: 后端使用 `.withSockJS()` 注册端点，SockJS 要求特定的协议参数（如 `?transport=websocket`），原生 WebSocket 升级请求缺少这些参数。

**解决**: 移除 `.withSockJS()`，改用原生 WebSocket 端点。

### 7.2 Vite 8 WebSocket 代理失效

**现象**: 通过 `ws://localhost:3000/ws` 连接失败，直接 `ws://localhost:8080` 可以。

**原因**: Vite 8 的 `http-proxy` 实现在某些场景下不正确代理 WebSocket 升级请求。

**解决**: 开发环境前端直连 `ws://localhost:8080`。

### 7.3 闭包捕获旧 broadcastContentChange

**现象**: 编辑内容后广播的 content 是旧值。

**原因**: `useEditor` 的 `onUpdate` 闭包在首次渲染时创建，捕获的 `broadcastContentChange` 是初始引用。

**解决**: 用 `useRef` 持有最新引用，`onUpdate` 中通过 `broadcastRef.current` 调用。

### 7.4 协作人数不一致

**现象**: Browser A 显示 2 人，Browser B 显示 1 人。

**原因**: A 先连接发送 join，B 后连接时错过了 A 的 join 消息。

**解决**: 后端维护 `onlineUsers` map，每次 join/leave 广播完整的 `user_list`，前端直接替换本地列表。

### 7.5 Security /ws/** 不匹配 /ws

**现象**: WebSocket 握手被 Spring Security 拦截，返回 403。

**原因**: `requestMatchers("/ws/**")` 只匹配 `/ws/anything`，不匹配 `/ws` 精确路径。

**解决**: 改为 `.requestMatchers("/ws", "/ws/**").permitAll()`。
