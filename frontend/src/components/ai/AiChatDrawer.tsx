import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Input, Button, Spin, Typography, message } from 'antd';
import { SendOutlined, LoadingOutlined, ClearOutlined, CloseOutlined } from '@ant-design/icons';
import { useParams } from 'react-router-dom';
import { createChatStream } from '../../store/api/aiApi';
import type { ChatMessage, ToolEvent, NoteRef, CurrentNoteContext } from '../../store/api/aiApi';
import { useGetNoteQuery, useUpdateNoteMutation } from '../../store/api/notesApi';
import { getActiveYjsSession } from '../../collab/activeYjsSession';
import { applyHtmlToYDoc } from '../../collab/yjsHtml';
import DOMPurify from 'dompurify';
import AiChatMessage from './AiChatMessage';
import './AiChat.css';

const { Text } = Typography;
const { TextArea } = Input;

interface AiChatDrawerProps {
  open: boolean;
  onClose: () => void;
}

const MAX_STORED_MESSAGES = 100;

const TOOL_LABELS: Record<string, string> = {
  createNote: 'ai.toolCreateNote',
  searchNotes: 'ai.toolSearchNotes',
  listNotes: 'ai.toolListNotes',
  getNoteDetail: 'ai.toolGetNoteDetail',
  proposeNoteUpdate: 'ai.toolProposeUpdate',
  deleteNote: 'ai.toolDeleteNote',
  toggleFavorite: 'ai.toolToggleFavorite',
};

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
  const { t } = useTranslation();
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadHistory());
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [toolActivity, setToolActivity] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const closeStreamRef = useRef<(() => void) | null>(null);
  const messagesRef = useRef<ChatMessage[]>(messages);

  const params = useParams<{ id?: string }>();
  const routeNoteId = params.id && params.id !== 'new' ? Number(params.id) : undefined;
  const { data: currentNoteData } = useGetNoteQuery(routeNoteId!, {
    skip: !routeNoteId,
  });
  const [updateNote] = useUpdateNoteMutation();

  const currentNote: CurrentNoteContext | null = useMemo(() => {
    if (!routeNoteId || !currentNoteData) return null;
    return {
      id: currentNoteData.id,
      title: currentNoteData.title || '',
      content: currentNoteData.content || '',
    };
  }, [routeNoteId, currentNoteData]);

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
  }, [messages, toolActivity]);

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

  const patchMessage = (id: string, patch: Partial<ChatMessage>) => {
    setMessages((prev) =>
      prev.map((msg) => (msg.id === id ? { ...msg, ...patch } : msg))
    );
  };

  const handleToolEvent = (event: ToolEvent, assistantMessageId: string) => {
    if (event.phase === 'start') {
      const label = t(TOOL_LABELS[event.tool] || 'ai.toolCalling');
      setToolActivity(event.detail ? `${label} · ${event.detail}` : label);
      return;
    }

    // 建议事件：挂载到当前流式消息
    if (event.phase === 'proposal' && event.noteId != null) {
      patchMessage(assistantMessageId, {
        pendingUpdate: {
          noteId: event.noteId,
          title: event.title || '',
          content: event.content || '',
          summary: event.summary || '',
          status: 'pending',
        },
      });
      setToolActivity(t('ai.proposalReady'));
      return;
    }

    // 结果事件：createNote 挂载笔记卡片
    if (event.phase === 'result') {
      if (event.tool === 'createNote' && event.noteId != null) {
        const ref: NoteRef = {
          noteId: event.noteId,
          title: event.title || t('version.untitledNote'),
          action: 'created',
        };
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMessageId
              ? { ...msg, noteRefs: [...(msg.noteRefs || []), ref] }
              : msg
          )
        );
      }
      setToolActivity(null);
    }
  };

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
      currentNote,
      (token) => {
        accumulatedContent += token;
        updateMessage({ content: accumulatedContent });
      },
      (event) => handleToolEvent(event, assistantMessageId),
      () => {
        setIsLoading(false);
        setStreamingMessageId(null);
        setToolActivity(null);
        closeStreamRef.current = null;
        // 兜底：后端正常结束但零内容（如 AI 服务断网），标记为错误以便重试
        if (!accumulatedContent) {
          updateMessage({
            content: t('ai.noReply'),
            error: true,
          });
        }
      },
      (error) => {
        console.error('Stream error:', error);
        updateMessage({
          content: accumulatedContent || error.message || t('ai.error'),
          error: true,
        });
        setIsLoading(false);
        setStreamingMessageId(null);
        setToolActivity(null);
        closeStreamRef.current = null;
      }
    );
  };

  const handleApplyProposal = async (msgId: string, proposal: NonNullable<ChatMessage['pendingUpdate']>) => {
    if (currentNoteData?.id === proposal.noteId && currentNoteData.myPermission === 'VIEW') {
      message.warning(t('ai.readonlyCannotApply'));
      return;
    }
    try {
      const ydoc = getActiveYjsSession(proposal.noteId);
      if (ydoc) {
        // 笔记正在协作编辑：以 Yjs 事务应用修改，实时同步给所有协作者
        const cleanHtml = DOMPurify.sanitize(proposal.content || '');
        applyHtmlToYDoc(ydoc, cleanHtml);
        if (proposal.title) ydoc.getMap<string>('meta').set('title', proposal.title);
      } else {
        await updateNote({
          id: proposal.noteId,
          data: {
            title: proposal.title,
            content: DOMPurify.sanitize(proposal.content || ''),
          },
        }).unwrap();
      }
      patchMessage(msgId, {
        pendingUpdate: { ...proposal, status: 'applied', appliedAt: Date.now() },
      });
      message.success(t('ai.applied'));
    } catch {
      message.error(t('ai.applyFailed'));
    }
  };

  const handleDismissProposal = (msgId: string, proposal: NonNullable<ChatMessage['pendingUpdate']>) => {
    patchMessage(msgId, {
      pendingUpdate: { ...proposal, status: 'dismissed' },
    });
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
      setToolActivity(null);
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
    setToolActivity(null);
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
  console.log('6666666666', isLoading, toolActivity)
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
            <Text strong>{t('ai.title')}</Text>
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
            <Text type="secondary">{t('ai.greeting')}</Text>
            <Text type="secondary" className="ai-chat-empty-hint">
              {t('ai.hint')}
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
              onApplyProposal={
                msg.pendingUpdate
                  ? (p) => handleApplyProposal(msg.id, p)
                  : undefined
              }
              onDismissProposal={
                msg.pendingUpdate
                  ? (p) => handleDismissProposal(msg.id, p)
                  : undefined
              }
            />
          ))
        )}
        {toolActivity && isLoading && (
          <div className="ai-tool-status">
            <span className="ai-tool-status-icon">🔧</span>
            <Text type="secondary" className="ai-tool-status-text">
              {toolActivity || t('ai.toolCreateNote')}
            </Text>
          </div>
        )}
        {isLoading && (
          <div className="ai-chat-loading">
            <Spin indicator={<LoadingOutlined style={{ fontSize: 16 }} spin />} />
            <Text type="secondary" style={{ marginLeft: 8 }}>
              {t('ai.thinking')}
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
            placeholder={t('ai.inputPlaceholder')}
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
                {t('ai.stop')}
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
                {t('ai.send')}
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
