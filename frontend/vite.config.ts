import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // 缓存放到系统临时目录：避免依赖变化重新预构建时触发工作区批量删除保护
  cacheDir: join(tmpdir(), 'deepnote-vite-cache'),
  plugins: [react()],
  server: {
    port: 3000,
    // 监听局域网，方便手机真机调试移动端适配
    host: true,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '^/collab($|/)': {
        target: 'ws://localhost:1234',
        ws: true,
        configure: (proxy) => {
          proxy.on('error', (err) => {
            console.log('WebSocket proxy error:', err.message);
          });
        },
      },
    },
  },
});
