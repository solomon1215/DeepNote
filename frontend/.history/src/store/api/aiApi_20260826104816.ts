import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';

interface Result<T> {
  code: number;
  msg: string;
  data: T;
}

export interface AiChatResponse {
  response: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  error?: boolean;
  noteRefs?: NoteRef[];
  pendingUpdate?: PendingUpdate;
}

export interface NoteRef {
  noteId: number;
  title: string;
  action: 'created' | 'updated';
}

export interface PendingUpdate {
  noteId: number;
  title: string;
  content: string;
  summary: string;
  status: 'pending' | 'applied' | 'dismissed';
  appliedAt?: number;
}

export interface ToolEvent {
  tool: string;
  phase: 'start' | 'result' | 'proposal';
  detail?: string;
  noteId?: number;
  title?: string;
  content?: string;
  summary?: string;
}

export interface CurrentNoteContext {
  id: number;
  title: string;
  content: string;
}

const baseQuery = fetchBaseQuery({
  baseUrl: '/api',
  prepareHeaders: (headers) => {
    const token = localStorage.getItem('notebook-token');
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  },
});

const baseQueryWithResult = async (args: any, api: any, extraOptions: any) => {
  const result = await baseQuery(args, api, extraOptions);
  if (result.error) {
    return result;
  }
  const res = result.data as Result<any>;
  if (res.code !== 200) {
    return { error: { status: 'custom', data: res.msg } };
  }
  return { data: res.data };
};

export const aiApi = createApi({
  reducerPath: 'aiApi',
  baseQuery: baseQueryWithResult,
  endpoints: (builder) => ({
    chat: builder.mutation<AiChatResponse, { message: string }>({
      query: (body) => ({ url: '/ai/chat', method: 'POST', body }),
    }),
  }),
});

export const { useChatMutation } = aiApi;

/**
 * 创建SSE流式连接
 * @param message 用户消息
 * @param history 对话历史
 * @param currentNote 当前编辑中的笔记上下文（编辑器内对话时携带）
 * @param onToken 收到token回调
 * @param onTool 收到工具事件回调
 * @param onComplete 完成回调
 * @param onError 错误回调
 * @returns 关闭连接的函数
 */
export function createChatStream(
  message: string,
  history: ChatMessage[],
  currentNote: CurrentNoteContext | null,
  onToken: (token: string) => void,
  onTool: (event: ToolEvent) => void,
  onComplete: () => void,
  onError: (error: Error) => void
): () => void {
  const token = localStorage.getItem('notebook-token');
  let completed = false;

  const completeOnce = () => {
    if (!completed) {
      completed = true;
      onComplete();
    }
  };

  const controller = new AbortController();

  // 兜底超时：60秒后如果还没结束，强制完成
  const timeoutId = setTimeout(() => {
    completeOnce();
    controller.abort();
  }, 60000);

  // 取最近10轮（20条）历史消息
  const recentHistory = history.slice(-20).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  fetch('/api/ai/chat/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      message,
      history: recentHistory,
      currentNote: currentNote || undefined,
    }),
    signal: controller.signal,
  })
    .then((response) => {
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('No reader available');
      }

      const decoder = new TextDecoder();
      let buffer = '';
      // SSE 事件名需跨 chunk 持久化：event: 行和 data: 行可能被网络分块切开
      let currentEvent = 'message';

      function processStream(): Promise<void> {
        return reader?.read().then(({ done, value }) => {
          if (done) {
            processBuffer();
            clearTimeout(timeoutId);
            completeOnce();
            return;
          }

          buffer += decoder.decode(value, { stream: true });
          processBuffer();

          return processStream();
        });
      }

      function processBuffer() {
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;

          if (trimmed.startsWith('event:')) {
            currentEvent = trimmed.slice(6).trim();
            continue;
          }

          if (trimmed.startsWith('data:')) {
            const data = trimmed.slice(5).trim();
            if (data === '[DONE]') {
              clearTimeout(timeoutId);
              completeOnce();
              return;
            }
            if (!data) continue;
            if (currentEvent === 'error') {
              onError(new Error(data));
            } else if (currentEvent === 'tool') {
              try {
                onTool(JSON.parse(data) as ToolEvent);
              } catch {
                // JSON 解析失败时忽略该事件
              }
            } else {
              onToken(data);
            }
            // 事件已分发，重置为默认（SSE 规范：事件以空行结束）
            currentEvent = 'message';
          }
        }
      }

      return processStream();
    })
    .catch((error) => {
      clearTimeout(timeoutId);
      if (error.name !== 'AbortError') {
        onError(error);
      }
      completeOnce();
    });

  return () => {
    clearTimeout(timeoutId);
    controller.abort();
    completeOnce();
  };
}
