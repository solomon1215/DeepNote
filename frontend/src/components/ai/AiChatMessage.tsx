import React from 'react';
import { RobotOutlined, UserOutlined } from '@ant-design/icons';
import type { ChatMessage } from '../../store/api/aiApi';
import './AiChat.css';

interface AiChatMessageProps {
  message: ChatMessage;
}

const AiChatMessage: React.FC<AiChatMessageProps> = ({ message }) => {
  const isUser = message.role === 'user';

  return (
    <div className={`ai-message ${isUser ? 'ai-message-user' : 'ai-message-assistant'}`}>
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
              dangerouslySetInnerHTML={{ __html: message.content }}
            />
          )}
        </div>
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
