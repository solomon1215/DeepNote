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

const AiChatDrawer: React.FC<AiChatDrawerProps> = ({ open, onClose }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const closeStreamRef = useRef<(() => void) | null>(null);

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

  const handleSend = () => {
    const text = inputValue.trim();
    if (!text || isLoading) return;

    const userMessage: ChatMessage = {
      id: generateId(),
      role: 'user',
      content: text,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputValue('');
    setIsLoading(true);

    const assistantMessageId = generateId();
    const assistantMessage: ChatMessage = {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, assistantMessage]);
    setStreamingMessageId(assistantMessageId);

    let accumulatedContent = '';

    closeStreamRef.current = createChatStream(
      text,
      messages,
      (token) => {
        accumulatedContent += token;
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMessageId
              ? { ...msg, content: accumulatedContent }
              : msg
          )
        );
      },
      () => {
        setIsLoading(false);
        setStreamingMessageId(null);
        closeStreamRef.current = null;
      },
      (error) => {
        console.error('Stream error:', error);
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMessageId
              ? {
                  ...msg,
                  content: accumulatedContent || '抱歉，发生了一些错误，请稍后重试。',
                }
              : msg
          )
        );
        setIsLoading(false);
        setStreamingMessageId(null);
        closeStreamRef.current = null;
      }
    );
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
    setMessages([]);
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
            <AiChatMessage key={msg.id} message={msg} />
          ))
        )}
        {isLoading && streamingMessageId && (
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
