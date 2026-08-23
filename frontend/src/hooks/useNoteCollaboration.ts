import { useEffect, useRef, useCallback, useState } from 'react';
import { Client } from '@stomp/stompjs';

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
  type: 'content' | 'title' | 'cursor' | 'join' | 'leave';
}

interface UseNoteCollaborationProps {
  noteId: number;
  userId: number;
  username: string;
  onRemoteContentChange?: (content: string) => void;
  onRemoteTitleChange?: (title: string) => void;
}

export function useNoteCollaboration({
  noteId,
  userId,
  username,
  onRemoteContentChange,
  onRemoteTitleChange,
}: UseNoteCollaborationProps) {
  const clientRef = useRef<Client | null>(null);
  const isRemoteUpdate = useRef(false);
  const [onlineUsers, setOnlineUsers] = useState<CollabUser[]>([]);

  useEffect(() => {
    console.log(`[Collab] useEffect triggered: noteId=${noteId}, userId=${userId}, username=${username}`);
    if (!noteId || !userId) {
      console.warn(`[Collab] SKIP: noteId=${noteId}, userId=${userId} — missing required params`);
      return;
    }

    let client: Client;
    try {
      const token = localStorage.getItem('notebook-token');
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsHost = import.meta.env.DEV ? 'localhost:8080' : window.location.host;
      const wsUrl = `${protocol}//${wsHost}/ws?token=${token || ''}`;
      console.log(`[Collab] Connecting to: ${wsUrl.replace(token || '', '***')}`);

      client = new Client({
        webSocketFactory: () => {
          console.log(`[Collab] Creating WebSocket to: ${wsUrl.replace(token || '', '***')}`);
          return new WebSocket(wsUrl);
        },
        reconnectDelay: 5000,
        heartbeatIncoming: 4000,
        heartbeatOutgoing: 4000,
        onConnect: () => {
          console.log(`[Collab] ✅ STOMP CONNECTED! Subscribing to /topic/collab/${noteId}`);
          client.subscribe(`/topic/collab/${noteId}`, (message: any) => {
            try {
              const msg: CollabMessage = JSON.parse(message.body);
              console.log(`[Collab] 📩 Received message: type=${msg.type}, userId=${msg.userId}, myUserId=${userId}, contentLen=${msg.content?.length}`);

              if (msg.type === 'join' && msg.userId !== userId) {
                console.log(`[Collab] 👤 User joined: ${msg.username} (${msg.userId})`);
                setOnlineUsers(prev => {
                  if (prev.some(u => u.userId === msg.userId)) return prev;
                  return [...prev, { userId: msg.userId, username: msg.username }];
                });
                return;
              }

              if (msg.type === 'leave' && msg.userId !== userId) {
                console.log(`[Collab] 👤 User left: ${msg.username} (${msg.userId})`);
                setOnlineUsers(prev => prev.filter(u => u.userId !== msg.userId));
                return;
              }

              if (msg.userId === userId) {
                console.log(`[Collab] ⏭️ Ignoring own message`);
                return;
              }

              isRemoteUpdate.current = true;
              console.log(`[Collab] 🔄 Applying remote change: type=${msg.type}`);

              if (msg.type === 'content' && msg.content !== undefined) {
                console.log(`[Collab] Setting editor content, length=${msg.content.length}`);
                onRemoteContentChange?.(msg.content);
              }
              if (msg.type === 'title' && msg.title !== undefined) {
                console.log(`[Collab] Setting title: ${msg.title}`);
                onRemoteTitleChange?.(msg.title);
              }

              setTimeout(() => {
                isRemoteUpdate.current = false;
              }, 100);
            } catch (err) {
              console.error('[Collab] ❌ Failed to parse collab message:', err);
            }
          });

          const joinMsg = { noteId, userId, username, type: 'join' };
          console.log(`[Collab] 📤 Publishing join message:`, joinMsg);
          client.publish({
            destination: `/app/collab/${noteId}`,
            body: JSON.stringify(joinMsg),
          });

          setOnlineUsers([{ userId, username }]);
        },
        onDisconnect: () => {
          console.log(`[Collab] ⚡ STOMP DISCONNECTED`);
          setOnlineUsers([]);
        },
        onWebSocketClose: (event) => {
          console.warn(`[Collab] 🔌 WebSocket closed: code=${event.code}, reason=${event.reason}`);
          setOnlineUsers([]);
        },
        onWebSocketError: (event) => {
          console.error(`[Collab] 💥 WebSocket error:`, event);
        },
        onStompError: (frame) => {
          console.error(`[Collab] ❌ STOMP error:`, frame.headers?.['message'], frame.body);
        },
      });

      console.log(`[Collab] Activating STOMP client...`);
      client.activate();
      clientRef.current = client;
    } catch (err) {
      console.error('[Collab] ❌ WebSocket connection failed:', err);
    }

    return () => {
      console.log(`[Collab] Cleanup: deactivating client`);
      if (clientRef.current) {
        clientRef.current.deactivate();
        clientRef.current = null;
      }
    };
  }, [noteId, userId, username, onRemoteContentChange, onRemoteTitleChange]);

  const broadcastContentChange = useCallback((content: string, title?: string) => {
    if (isRemoteUpdate.current) return;
    if (!clientRef.current?.connected) return;

    clientRef.current.publish({
      destination: `/app/collab/${noteId}`,
      body: JSON.stringify({
        noteId,
        userId,
        username,
        content,
        title,
        type: 'content',
      }),
    });
  }, [noteId, userId, username]);

  const broadcastTitleChange = useCallback((title: string) => {
    if (isRemoteUpdate.current) return;
    if (!clientRef.current?.connected) return;

    clientRef.current.publish({
      destination: `/app/collab/${noteId}`,
      body: JSON.stringify({
        noteId,
        userId,
        username,
        title,
        type: 'title',
      }),
    });
  }, [noteId, userId, username]);

  return {
    broadcastContentChange,
    broadcastTitleChange,
    isConnected: clientRef.current?.connected ?? false,
    onlineUsers,
  };
}
