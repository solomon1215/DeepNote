import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Tooltip } from 'antd';
import { useTranslation } from 'react-i18next';
import {
  RobotOutlined,
  UserOutlined,
  CopyOutlined,
  CheckOutlined,
  RedoOutlined,
  FileTextOutlined,
  EditOutlined,
} from '@ant-design/icons';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import type { ChatMessage, PendingUpdate } from '../../store/api/aiApi';
import './AiChat.css';

marked.setOptions({
  gfm: true,
  breaks: true,
});

interface AiChatMessageProps {
  message: ChatMessage;
  streaming?: boolean;
  onRetry?: () => void;
  onApplyProposal?: (proposal: PendingUpdate) => void;
  onDismissProposal?: (proposal: PendingUpdate) => void;
}

const renderMarkdown = (raw: string): string => {
  const html = marked.parse(raw) as string;
  return DOMPurify.sanitize(html);
};

const AiChatMessage: React.FC<AiChatMessageProps> = ({
  message,
  streaming,
  onRetry,
  onApplyProposal,
  onDismissProposal,
}) => {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [applying, setApplying] = useState(false);
  const navigate = useNavigate();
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

  const handleApply = async (proposal: PendingUpdate) => {
    if (!onApplyProposal) return;
    setApplying(true);
    try {
      await onApplyProposal(proposal);
    } finally {
      setApplying(false);
    }
  };

  const openNote = (noteId: number) => {
    navigate(`/editor/${noteId}`);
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

        {!isUser && message.noteRefs && message.noteRefs.length > 0 && (
          <div className="ai-note-cards">
            {message.noteRefs.map((ref, index) => (
              <div key={`${ref.noteId}-${index}`} className="ai-note-card">
                <FileTextOutlined className="ai-note-card-icon" />
                <div className="ai-note-card-body">
                  <div className="ai-note-card-title">{ref.title}</div>
                  <div className="ai-note-card-action">
                    {ref.action === 'created' ? t('ai.noteCreated') : t('ai.noteUpdated')}
                  </div>
                </div>
                <Button
                  type="primary"
                  size="small"
                  onClick={() => openNote(ref.noteId)}
                >
                  {t('ai.open')}
                </Button>
              </div>
            ))}
          </div>
        )}

        {!isUser && message.pendingUpdate && (
          <ProposalCard
            proposal={message.pendingUpdate}
            applying={applying}
            onApply={handleApply}
            onDismiss={onDismissProposal}
            onOpen={openNote}
          />
        )}

        {!isUser && !streaming && (message.content || message.error) && (
          <div className="ai-message-actions">
            {!message.error && (
              <Tooltip title={copied ? t('ai.copied') : t('ai.copy')}>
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
              <Tooltip title={t('ai.regenerate')}>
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

interface ProposalCardProps {
  proposal: PendingUpdate;
  applying: boolean;
  onApply: (proposal: PendingUpdate) => void;
  onDismiss?: (proposal: PendingUpdate) => void;
  onOpen: (noteId: number) => void;
}

const ProposalCard: React.FC<ProposalCardProps> = ({
  proposal,
  applying,
  onApply,
  onDismiss,
  onOpen,
}) => {
  const { t } = useTranslation();
  if (proposal.status === 'applied') {
    return (
      <div className="ai-proposal-card ai-proposal-card-applied">
        <div className="ai-proposal-card-header">
          <CheckOutlined className="ai-proposal-card-status-icon applied" />
          <span className="ai-proposal-card-title">{t('ai.proposalApplied')}</span>
        </div>
        <div className="ai-proposal-card-summary">{proposal.summary || proposal.title}</div>
        <Button size="small" type="link" onClick={() => onOpen(proposal.noteId)}>
          {t('ai.viewNote')}
        </Button>
      </div>
    );
  }

  if (proposal.status === 'dismissed') {
    return (
      <div className="ai-proposal-card ai-proposal-card-dismissed">
        <div className="ai-proposal-card-header">
          <span className="ai-proposal-card-title">{t('ai.proposalDiscarded')}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="ai-proposal-card">
      <div className="ai-proposal-card-header">
        <EditOutlined className="ai-proposal-card-status-icon" />
        <span className="ai-proposal-card-title">{t('ai.proposalTitle')}</span>
      </div>
      <div className="ai-proposal-card-summary">
        {proposal.summary || t('ai.proposalSummary', { title: proposal.title })}
      </div>
      {proposal.summary && proposal.title && (
        <div className="ai-proposal-card-new-title">{t('ai.newTitle', { title: proposal.title })}</div>
      )}
      <div className="ai-proposal-card-actions">
        <Button
          type="primary"
          size="small"
          loading={applying}
          onClick={() => onApply(proposal)}
        >
          {t('ai.applyChanges')}
        </Button>
        {onDismiss && (
          <Button size="small" onClick={() => onDismiss(proposal)} disabled={applying}>
            {t('ai.discard')}
          </Button>
        )}
      </div>
    </div>
  );
};

export default AiChatMessage;
