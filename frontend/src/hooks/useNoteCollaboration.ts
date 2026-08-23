import { useEffect, useRef, useCallback } from 'react';
import { Client } from '@stomp/stompjs';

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

  useEffect(() => {
    if (!noteId || !userId) return;

    let client: Client;
    try {
      const token = localStorage.getItem('notebook-token');
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsHost = import.meta.env.DEV ? 'localhost:8080' : window.location.host;
      const wsUrl = `${protocol}//${wsHost}/ws?token=${token || ''}`;

      client = new Client({
        webSocketFactory: () => new WebSocket(wsUrl),
        reconnectDelay: 5000,
        heartbeatIncoming: 4000,
        heartbeatOutgoing: 4000,
        onConnect: () => {
          client.subscribe(`/topic/collab/${noteId}`, (message: any) => {
            try {
              const msg: CollabMessage = JSON.parse(message.body);
              if (msg.userId === userId) return;

              isRemoteUpdate.current = true;

              if (msg.type === 'content' && msg.content !== undefined) {
                onRemoteContentChange?.(msg.content);
              }
              if (msg.type === 'title' && msg.title !== undefined) {
                onRemoteTitleChange?.(msg.title);
              }

              setTimeout(() => {
                isRemoteUpdate.current = false;
              }, 100);
            } catch (err) {
              console.error('Failed to parse collab message:', err);
            }
          });

          client.publish({
            destination: `/app/collab/${noteId}`,
            body: JSON.stringify({
              noteId,
              userId,
              username,
              type: 'join',
            }),
          });
        },
        onDisconnect: () => {
          try {
            client.publish({
              destination: `/app/collab/${noteId}`,
              body: JSON.stringify({
                noteId,
                userId,
                username,
                type: 'leave',
              }),
            });
          } catch {
            // client may already be disconnected
          }
        },
        onStompError: (frame) => {
          console.warn('STOMP error:', frame.headers?.['message']);
        },
      });

      client.activate();
      clientRef.current = client;
    } catch (err) {
      console.warn('WebSocket connection failed:', err);
    }

    return () => {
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
  };
}
