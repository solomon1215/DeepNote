import { useEffect, useState } from 'react';
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { clearActiveYjsSession, setActiveYjsSession } from './activeYjsSession';

export interface CollabUser {
  userId: number;
  username: string;
  color: string;
}

const CURSOR_COLORS = ['#1E3A5F', '#FF6B35', '#4CAF50', '#2196F3', '#9C27B0', '#E53E3E', '#00BCD4', '#FF9800'];

interface UseYjsCollaborationProps {
  noteId: number;
  userId: number;
  username: string;
}

interface CollabSession {
  noteId: number;
  ydoc: Y.Doc;
  provider: HocuspocusProvider;
}

/**
 * 基于 Hocuspocus 的 Yjs 协同会话。
 * 文档同步、在线用户与实时光标均由 Yjs / awareness 协议驱动，不依赖 STOMP。
 */
export function useYjsCollaboration({ noteId, userId, username }: UseYjsCollaborationProps) {
  const [session, setSession] = useState<CollabSession | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isSynced, setIsSynced] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState<CollabUser[]>([]);

  useEffect(() => {
    if (!noteId || !userId) return;

    const ydoc = new Y.Doc();
    const token = localStorage.getItem('notebook-token') || '';
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/collab`;
    const color = CURSOR_COLORS[userId % CURSOR_COLORS.length];

    const provider = new HocuspocusProvider({
      url,
      name: String(noteId),
      token,
      document: ydoc,
      onStatus: ({ status }) => setIsConnected(status === 'connected'),
      onSynced: () => setIsSynced(true),
      onClose: () => {
        // 服务端 closeConnections（如权限变更/移除协作者）只发协议层 CLOSE 消息，
        // 底层 WebSocket 仍处于打开状态；主动关闭底层 socket 以触发自动重连和按最新权限重新鉴权。
        const wsProvider = provider.configuration.websocketProvider;
        wsProvider.webSocket?.close(1000, 'reauth');
      },
      onAuthenticated: ({ scope }) => {
        setIsAuthenticated(true);
        setIsReadOnly(scope === 'readonly');
      },
      onAwarenessChange: (data) => {
        const users: CollabUser[] = [];
        data.states.forEach((state) => {
          const user = state?.user;
          if (user?.name) {
            users.push({ userId: user.userId ?? 0, username: user.name, color: user.color || color });
          }
        });
        setOnlineUsers(users);
      },
      onAuthenticationFailed: ({ reason }) => {
        console.warn('[Collab] 协同鉴权失败:', reason);
        setIsConnected(false);
      },
    });

    provider.awareness?.setLocalStateField('user', { userId, name: username, color });
    setActiveYjsSession(noteId, ydoc);
    setSession({ noteId, ydoc, provider });

    return () => {
      clearActiveYjsSession(noteId);
      provider.awareness?.setLocalState(null);
      provider.destroy();
      ydoc.destroy();
      setSession(null);
      setIsConnected(false);
      setIsSynced(false);
      setIsAuthenticated(false);
      setIsReadOnly(false);
      setOnlineUsers([]);
    };
  }, [noteId, userId, username]);

  return {
    ydoc: session?.ydoc ?? null,
    provider: session?.provider ?? null,
    color: CURSOR_COLORS[userId % CURSOR_COLORS.length],
    isConnected,
    isSynced,
    isAuthenticated,
    isReadOnly,
    onlineUsers,
  };
}
