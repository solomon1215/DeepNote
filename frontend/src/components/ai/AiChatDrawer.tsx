import React, { useState, useRef, useEffect } from 'react';
import { Input, Button, Spin, Typography } from 'antd';
import { SendOutlined, LoadingOutlined, ClearOutlined, CloseOutlined } from '@ant-design/icons';
import { createChatStream } from '../../store/api/aiApi';
import type { ChatMessage } from '../../store/api/aiApi';
import AiChatMessage from './AiChatMessage';
import './AiChat.css';

const { Text } = Typography;
const { TextArea } = Input;

interface AiChatDrawerProps {
  open: boolean;
  onClose: () => void;
}

const MAX_STORED_MESSAGES = 100;

const getStorageKey = (): string => {
  let uid = 'anon';
  try {
    const user = JSON.parse(localStorage.getItem('notebook-user') || '{}');
    if (user && user.id != null) uid = String(user.id);
  } catch {
    // 解析失败使用默认 key
  }
  return `notebook-ai-chat-${uid}`;
};

const loadHistory = (): ChatMessage[] => {
  try {
    const raw = localStorage.getItem(getStorageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((m) => m && typeof m.id === 'string' && typeof m.content === 'string')
      .slice(-MAX_STORED_MESSAGES);
  } catch {
    return [];
  }
};

const AiChatDrawer: React.FC<AiChatDrawerProps> = ({ open, onClose }) => {
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadHistory());
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const closeStreamRef = useRef<(() => void) | null>(null);
  const messagesRef = useRef<ChatMessage[]>(messages);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // 对话轮次结束时持久化（流式期间 isLoading=true 跳过，避免频繁写入）
  useEffect(() => {
    if (isLoading || streamingMessageId) return;
    try {
      localStorage.setItem(
        getStorageKey(),
        JSON.stringify(messages.slice(-MAX_STORED_MESSAGES))
      );
    } catch {
      // 存储满时静默失败
    }
  }, [messages, isLoading, streamingMessageId]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    if (open && inputRef.current) {
      setTimeout(() => inputRef.current?.focus(), 300);
    }
    if (!open) {
      if (closeStreamRef.current) {
        closeStreamRef.current();
        closeStreamRef.current = null;
      }
      setIsLoading(false);
      setStreamingMessageId(null);
    }
  }, [open]);

  const generateId = () => `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

  const runStream = (
    text: string,
    history: ChatMessage[],
    assistantMessageId: string
  ) => {
    setStreamingMessageId(assistantMessageId);

    let accumulatedContent = '';

    const updateMessage = (patch: Partial<ChatMessage>) => {
      setMessages((prev) =>
        prev.map((msg) => (msg.id === assistantMessageId ? { ...msg, ...patch } : msg))
      );
    };

    closeStreamRef.current = createChatStream(
      text,
      history,
      (token) => {
        accumulatedContent += token;
        updateMessage({ content: accumulatedContent });
      },
      () => {
        setIsLoading(false);
        setStreamingMessageId(null);
        closeStreamRef.current = null;
        // 兜底：后端正常结束但零内容（如 AI 服务断网），标记为错误以便重试
        if (!accumulatedContent) {
          updateMessage({
            content: 'AI 没有返回内容，可能是网络异常或服务不可用，请重试。',
            error: true,
          });
        }
      },
      (error) => {
        console.error('Stream error:', error);
        updateMessage({
          content: accumulatedContent || error.message || '抱歉，发生了一些错误，请重试。',
          error: true,
        });
        setIsLoading(false);
        setStreamingMessageId(null);
        closeStreamRef.current = null;
      }
    );
  };

  const handleSend = () => {
    const text = inputValue.trim();
    if (!text || isLoading) return;

    const history = messagesRef.current;

    const userMessage: ChatMessage = {
      id: generateId(),
      role: 'user',
      content: text,
      timestamp: Date.now(),
    };

    const assistantMessageId = generateId();
    const assistantMessage: ChatMessage = {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
    };

    setMessages([...history, userMessage, assistantMessage]);
    setInputValue('');
    setIsLoading(true);

    runStream(text, history, assistantMessageId);
  };

  const handleRetry = (assistantMessageId: string) => {
    if (isLoading) return;
    const current = messagesRef.current;
    const idx = current.findIndex((m) => m.id === assistantMessageId);
    if (idx < 1 || current[idx - 1].role !== 'user') return;

    const history = current.slice(0, idx - 1);
    const userText = current[idx - 1].content;
    const newAssistantId = generateId();

    setMessages([
      ...history,
      current[idx - 1],
      { id: newAssistantId, role: 'assistant', content: '', timestamp: Date.now() },
    ]);
    setIsLoading(true);

    runStream(userText, history, newAssistantId);
  };

  const handleStop = () => {
    if (closeStreamRef.current) {
      closeStreamRef.current();
      closeStreamRef.current = null;
      setIsLoading(false);
      setStreamingMessageId(null);
    }
  };

  const handleClear = () => {
    if (closeStreamRef.current) {
      closeStreamRef.current();
      closeStreamRef.current = null;
    }
    setMessages([]);
    setIsLoading(false);
    setStreamingMessageId(null);
    try {
      localStorage.removeItem(getStorageKey());
    } catch {
      // 忽略清除失败
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <>
      <div
        className={`ai-chat-overlay ${open ? 'ai-chat-overlay-visible' : ''}`}
        onClick={onClose}
      />
      <div className={`ai-chat-drawer ${open ? 'ai-chat-drawer-open' : ''}`}>
        <div className="ai-chat-header">
          <div className="ai-chat-header-title">
            <span className="ai-chat-header-icon">🤖</span>
            <Text strong>AI 写作助手</Text>
          </div>
          <div className="ai-chat-header-actions">
            <Button
              type="text"
              size="small"
              icon={<ClearOutlined />}
              onClick={handleClear}
              disabled={messages.length === 0}
            />
            <Button
              type="text"
              size="small"
              icon={<CloseOutlined />}
              onClick={onClose}
            />
          </div>
        </div>

      <div className="ai-chat-messages">
        {messages.length === 0 ? (
          <div className="ai-chat-empty">
            <div className="ai-chat-empty-icon">✨</div>
            <Text type="secondary">有什么我可以帮你的吗？</Text>
            <Text type="secondary" className="ai-chat-empty-hint">
              例如：帮我创建一篇日记、写一篇文章...
            </Text>
          </div>
        ) : (
          messages.map((msg) => (
            <AiChatMessage
              key={msg.id}
              message={msg}
              streaming={msg.id === streamingMessageId}
              onRetry={
                msg.role === 'assistant' && msg.error && !isLoading
                  ? () => handleRetry(msg.id)
                  : undefined
              }
            />
          ))
        )}
        {isLoading && (
          <div className="ai-chat-loading">
            <Spin indicator={<LoadingOutlined style={{ fontSize: 16 }} spin />} />
            <Text type="secondary" style={{ marginLeft: 8 }}>
              AI 正在思考...
            </Text>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="ai-chat-input-area">
        <div className="ai-chat-input-wrapper">
          <TextArea
            ref={inputRef as any}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入消息... (Enter 发送, Shift+Enter 换行)"
            autoSize={{ minRows: 1, maxRows: 4 }}
            disabled={isLoading}
            className="ai-chat-input"
          />
          <div className="ai-chat-input-actions">
            {isLoading ? (
              <Button
                type="primary"
                danger
                size="small"
                onClick={handleStop}
                className="ai-chat-send-btn"
              >
                停止
              </Button>
            ) : (
              <Button
                type="primary"
                size="small"
                icon={<SendOutlined />}
                onClick={handleSend}
                disabled={!inputValue.trim()}
                className="ai-chat-send-btn"
              >
                发送
              </Button>
            )}
          </div>
        </div>
      </div>
      </div>
    </>
  );
};

export default AiChatDrawer;
