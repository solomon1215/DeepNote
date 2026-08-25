import React, { useState } from 'react';
import { Button, Tooltip } from 'antd';
import {
  RobotOutlined,
  UserOutlined,
  CopyOutlined,
  CheckOutlined,
  RedoOutlined,
} from '@ant-design/icons';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import type { ChatMessage } from '../../store/api/aiApi';
import './AiChat.css';

marked.setOptions({
  gfm: true,
  breaks: true,
});

interface AiChatMessageProps {
  message: ChatMessage;
  streaming?: boolean;
  onRetry?: () => void;
}

const renderMarkdown = (raw: string): string => {
  const html = marked.parse(raw) as string;
  return DOMPurify.sanitize(html);
};

const AiChatMessage: React.FC<AiChatMessageProps> = ({ message, streaming, onRetry }) => {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // 剪贴板不可用时静默失败
    }
  };

  return (
    <div
      className={`ai-message ${isUser ? 'ai-message-user' : 'ai-message-assistant'}${
        message.error ? ' ai-message-has-error' : ''
      }`}
    >
      <div className="ai-message-avatar">
        {isUser ? <UserOutlined /> : <RobotOutlined />}
      </div>
      <div className="ai-message-content">
        <div className="ai-message-bubble">
          {isUser ? (
            <span>{message.content}</span>
          ) : (
            <div
              className="ai-message-markdown"
              dangerouslySetInnerHTML={{ __html: renderMarkdown(message.content) }}
            />
          )}
        </div>
        {!isUser && !streaming && (message.content || message.error) && (
          <div className="ai-message-actions">
            {!message.error && (
              <Tooltip title={copied ? '已复制' : '复制'}>
                <Button
                  type="text"
                  size="small"
                  icon={copied ? <CheckOutlined /> : <CopyOutlined />}
                  onClick={handleCopy}
                  className={`ai-message-action-btn${copied ? ' ai-message-action-btn-copied' : ''}`}
                />
              </Tooltip>
            )}
            {onRetry && (
              <Tooltip title="重新生成">
                <Button
                  type="text"
                  size="small"
                  icon={<RedoOutlined />}
                  onClick={onRetry}
                  className="ai-message-action-btn"
                />
              </Tooltip>
            )}
          </div>
        )}
        <div className="ai-message-time">
          {new Date(message.timestamp).toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </div>
      </div>
    </div>
  );
};

export default AiChatMessage;
