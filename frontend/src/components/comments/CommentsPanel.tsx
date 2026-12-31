import React, { useMemo, useRef, useState } from 'react';
import { Avatar, Button, Drawer, Empty, Input, Popover, Spin, message } from 'antd';
import { DeleteOutlined, MessageOutlined, SendOutlined, UserOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import {
  useAddCommentMutation,
  useDeleteCommentMutation,
  useGetCommentsQuery,
} from '../../store/api/socialApi';
import type { NoteComment } from '../../store/api/socialApi';
import { useGetCollaboratorsQuery } from '../../store/api/notesApi';
import './CommentsPanel.css';

interface CommentsPanelProps {
  noteId: number;
  open: boolean;
  onClose: () => void;
  /** 当前用户是否可评论（只读协作者为 false） */
  canComment?: boolean;
  /** 笔记作者用户名（与协作者一起组成 @ 提及候选） */
  authorName?: string | null;
}

const MENTION_INPUT_RE = /(^|\s)@([\w\u4e00-\u9fa5-]*)$/;
const MENTION_HIGHLIGHT_RE = /@([\w\u4e00-\u9fa5-]{1,50})/g;

/** 把评论内容里的 @用户名 高亮显示 */
function renderContent(content: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  const re = new RegExp(MENTION_HIGHLIGHT_RE);
  let key = 0;
  while ((match = re.exec(content)) !== null) {
    if (match.index > last) parts.push(content.slice(last, match.index));
    parts.push(
      <span key={key++} className="comment-mention">
        @{match[1]}
      </span>,
    );
    last = match.index + match[0].length;
  }
  if (last < content.length) parts.push(content.slice(last));
  return parts;
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export default function CommentsPanel({ noteId, open, onClose, canComment = true, authorName }: CommentsPanelProps) {
  const { t } = useTranslation();
  const { data: comments = [], isLoading } = useGetCommentsQuery(noteId, { skip: !open });
  const { data: collaborators = [] } = useGetCollaboratorsQuery(noteId, { skip: !open || !canComment });
  const [addComment, { isLoading: submitting }] = useAddCommentMutation();
  const [deleteComment] = useDeleteCommentMutation();

  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<NoteComment | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const mentionCandidates = useMemo(() => {
    const names = new Set<string>();
    for (const c of collaborators) {
      if (c.username) names.add(c.username);
    }
    if (authorName) names.add(authorName);
    return Array.from(names).sort();
  }, [collaborators, authorName]);

  // 光标前最近的 @ 触发的提及建议
  const mentionQuery = useMemo(() => {
    const input = inputRef.current;
    if (!input) return null;
    const upto = draft.slice(0, input.selectionStart ?? draft.length);
    const m = upto.match(MENTION_INPUT_RE);
    return m ? m[2] : null;
  }, [draft]);

  const mentionMatches = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return mentionCandidates.filter((n) => n.toLowerCase().startsWith(q)).slice(0, 8);
  }, [mentionQuery, mentionCandidates]);

  const applyMention = (name: string) => {
    const input = inputRef.current;
    const pos = input?.selectionStart ?? draft.length;
    const upto = draft.slice(0, pos);
    const m = upto.match(MENTION_INPUT_RE);
    if (!m) return;
    const start = pos - (m[2].length + 1); // @ + 已输入部分
    const next = draft.slice(0, start) + `@${name} ` + draft.slice(pos);
    setDraft(next);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el && typeof el.focus === 'function' && typeof el.setSelectionRange === 'function') {
        const caret = start + name.length + 2;
        el.focus();
        el.setSelectionRange(caret, caret);
      }
    });
  };

  const submit = async () => {
    const content = draft.trim();
    if (!content) return;
    try {
      await addComment({ noteId, content, replyToId: replyTo?.id ?? null }).unwrap();
      setDraft('');
      setReplyTo(null);
      message.success(t('comments.sent'));
    } catch {
      message.error(t('comments.sendFailed'));
    }
  };

  const remove = async (commentId: number) => {
    try {
      await deleteComment({ noteId, commentId }).unwrap();
      message.success(t('comments.deleted'));
    } catch {
      message.error(t('comments.deleteFailed'));
    }
  };

  return (
    <Drawer
      title={
        <span>
          <MessageOutlined style={{ marginRight: 8 }} />
          {t('comments.title')}
        </span>
      }
      placement="right"
      width={420}
      open={open}
      onClose={onClose}
      destroyOnClose={false}
      className="comments-drawer"
    >
      <div className="comments-list">
        {isLoading ? (
          <div style={{ padding: 32, textAlign: 'center' }}>
            <Spin />
          </div>
        ) : comments.length === 0 ? (
          <Empty description={t('comments.empty')} style={{ paddingTop: 48 }} />
        ) : (
          comments.map((c) => (
            <div key={c.id} className="comment-item">
              <Avatar size={30} icon={<UserOutlined />} src={c.avatar || undefined} />
              <div className="comment-body">
                <div className="comment-meta">
                  <span className="comment-author">{c.username}</span>
                  <span className="comment-time">{formatTime(c.createdAt)}</span>
                </div>
                {c.replyToUsername && (
                  <div className="comment-reply-ref">
                    {t('comments.replyTo', { name: c.replyToUsername })}
                  </div>
                )}
                <div className="comment-content">{renderContent(c.content)}</div>
                <div className="comment-actions">
                  {canComment && (
                    <Button
                      type="link"
                      size="small"
                      onClick={() => {
                        setReplyTo(c);
                        inputRef.current?.focus();
                      }}
                    >
                      {t('comments.reply')}
                    </Button>
                  )}
                  <Button type="link" size="small" danger onClick={() => remove(c.id)}>
                    {t('comments.delete')}
                  </Button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {canComment && (
        <div className="comments-composer">
          {replyTo && (
            <div className="comments-replying">
              {t('comments.replyingTo', { name: replyTo.username })}
              <Button type="link" size="small" onClick={() => setReplyTo(null)}>
                {t('comments.cancelReply')}
              </Button>
            </div>
          )}
          <div className="comments-input-wrap">
            <Input.TextArea
              ref={inputRef as never}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onPressEnter={(e) => {
                if (!e.shiftKey) {
                  e.preventDefault();
                  void submit();
                }
              }}
              placeholder={t('comments.placeholder')}
              autoSize={{ minRows: 2, maxRows: 5 }}
              maxLength={2000}
              disabled={submitting}
            />
            {mentionMatches.length > 0 && (
              <Popover
                open
                placement="topLeft"
                content={
                  <div className="mention-list">
                    {mentionMatches.map((name) => (
                      <div key={name} className="mention-item" onClick={() => applyMention(name)}>
                        <Avatar size={22} icon={<UserOutlined />} />
                        <span>{name}</span>
                      </div>
                    ))}
                  </div>
                }
              >
                <span className="mention-anchor" />
              </Popover>
            )}
          </div>
          <div className="comments-composer-footer">
            <span className="comments-hint">{t('comments.mentionHint')}</span>
            <Button
              type="primary"
              icon={<SendOutlined />}
              size="small"
              loading={submitting}
              disabled={!draft.trim()}
              onClick={() => void submit()}
            >
              {t('comments.send')}
            </Button>
          </div>
        </div>
      )}
    </Drawer>
  );
}
