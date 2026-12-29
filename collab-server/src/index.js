import http from 'node:http';
import { Server } from '@hocuspocus/server';
import { loadConfig } from './config.js';
import { createDbPool, canAccessNote } from './db.js';
import { createAuthenticator } from './auth.js';
import { createPersistence } from './persistence.js';

const config = loadConfig();
const pool = createDbPool(config.db);
const persistence = createPersistence(pool);
const authenticate = createAuthenticator({ pool, jwtConfig: config.jwt });

const server = new Server({
  name: 'fullnotebook-collab',
  port: config.port,
  quiet: true,
  timeout: 60000,
  debounce: 2000,
  maxDebounce: 10000,
  websocketOptions: {
    maxPayload: 2 * 1024 * 1024,
  },

  async onConnect({ requestHeaders }) {
    const origin = requestHeaders.get('origin');
    if (origin && !config.allowedOrigins.includes(origin)) {
      throw new Error('Origin not allowed');
    }
  },

  async onAuthenticate(data) {
    return authenticate(data);
  },

  async onLoadDocument({ documentName, context }) {
    const noteId = Number(documentName);
    const userId = context?.userId;
    if (!Number.isInteger(noteId) || !Number.isInteger(userId)) {
      throw new Error('Not authorized');
    }
    // 二次权限校验，防止认证后权限被撤销
    if (!(await canAccessNote(pool, noteId, userId))) {
      throw new Error('Not authorized');
    }
    const state = await persistence.loadState(documentName);
    // 无历史状态时不返回空 Uint8Array（Y.applyUpdate 会抛 Unexpected end of array），
    // 保持服务端空文档，由前端从 notes.content HTML 懒迁移初始化。
    return state ?? undefined;
  },

  async onStoreDocument({ documentName, document }) {
    await persistence.storeState(documentName, document);
  },
});

// 内部管理端口（仅回环地址）：协作者被移除时由 Spring Boot 调用，立即断开该笔记在线连接
const adminServer = http.createServer(async (req, res) => {
  const send = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  };

  try {
    if (req.method === 'GET' && req.url === '/health') {
      return send(200, { status: 'ok' });
    }

    const match = /^\/close\/(\d+)$/.exec(req.url || '');
    if (req.method === 'POST' && match) {
      if (req.headers['x-internal-token'] !== config.internalToken) {
        return send(403, { error: 'Forbidden' });
      }
      server.hocuspocus.closeConnections(match[1]);
      return send(200, { closed: Number(match[1]) });
    }

    return send(404, { error: 'Not found' });
  } catch (err) {
    return send(500, { error: err.message });
  }
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Collab] 收到 ${signal}，正在落盘并关闭服务...`);
  try {
    await server.destroy();
    await new Promise(resolve => adminServer.close(resolve));
    await pool.end();
    process.exit(0);
  } catch (err) {
    console.error('[Collab] 优雅退出失败:', err);
    process.exit(1);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

await server.listen();
adminServer.listen(config.adminPort, config.adminHost);
console.log(`[Collab] Hocuspocus 已启动：ws://localhost:${config.port}，JWT 算法 ${config.jwt.algorithm}，管理端口 ${config.adminPort}`);
