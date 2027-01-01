import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Button, Checkbox, Drawer, Input, Modal, Tag, Tooltip, message } from 'antd';
import {
  RobotOutlined,
  ThunderboltOutlined,
  ShrinkOutlined,
  ExpandOutlined,
  TranslationOutlined,
  EditOutlined,
  OrderedListOutlined,
  CheckCircleOutlined,
  FileSearchOutlined,
  LinkOutlined,
  CloseOutlined,
} from '@ant-design/icons';
import type { Editor } from '@tiptap/react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  useAiWritingMutation,
  type AiWritingAction,
  type AiWritingIssue,
  type AiWritingReference,
} from '../../store/api/aiApi';
import './AiWritingAssistant.css';

export interface AiWritingHandle {
  diagnose: () => void;
}

interface AiWritingAssistantProps {
  editor: Editor | null;
  noteId: number;
  getCurrentHtml: () => string;
  getCurrentTitle: () => string;
  readOnly: boolean;
}

interface SelectionToolbarState {
  from: number;
  to: number;
  text: string;
  left: number;
  top: number;
}

interface ResultCardState {
  action: AiWritingAction;
  text: string;
  from: number;
  to: number;
  references: AiWritingReference[];
}

const ACTION_ICONS: Partial<Record<AiWritingAction, React.ReactNode>> = {
  polish: <EditOutlined />,
  expand: <ExpandOutlined />,
  shorten: <ShrinkOutlined />,
  continue: <ThunderboltOutlined />,
  translate: <TranslationOutlined />,
  list: <OrderedListOutlined />,
  custom: <RobotOutlined />,
};

const AiWritingAssistant = forwardRef<AiWritingHandle, AiWritingAssistantProps>(
  function AiWritingAssistant({ editor, noteId, getCurrentHtml, getCurrentTitle, readOnly }, ref) {
    const { t, i18n } = useTranslation();
    const navigate = useNavigate();
    const [triggerWriting, { isLoading: busy }] = useAiWritingMutation();
    const [toolbar, setToolbar] = useState<SelectionToolbarState | null>(null);
    const [useReferences, setUseReferences] = useState(true);
    const [resultCard, setResultCard] = useState<ResultCardState | null>(null);
    const [diagnoseOpen, setDiagnoseOpen] = useState(false);
    const [diagnosis, setDiagnosis] = useState<{ summary: string; issues: AiWritingIssue[]; references: AiWritingReference[] } | null>(null);
    const [customOpen, setCustomOpen] = useState(false);
    const [customInstruction, setCustomInstruction] = useState('');
    const busyRef = useRef(busy);
    busyRef.current = busy;
    const overlayOpenRef = useRef(false);
    overlayOpenRef.current = Boolean(resultCard || diagnoseOpen || customOpen);

    const buildContext = useCallback(() => {
      const html = getCurrentHtml();
      const title = getCurrentTitle();
      const currentNote = noteId > 0 ? { id: noteId, title, content: html } : undefined;
      return { currentNote, lang: i18n.language.startsWith('en') ? 'en' : 'zh', useReferences };
    }, [getCurrentHtml, getCurrentTitle, noteId, i18n.language, useReferences]);

    const runAction = useCallback(async (action: AiWritingAction, options?: { selection?: string; instruction?: string }) => {
      if (!editor || readOnly || busyRef.current) return;
      const { from, to } = editor.state.selection;
      const selectionText = options?.selection ?? toolbar?.text ?? editor.state.doc.textBetween(from, to, ' ');
      const context = buildContext();
      setToolbar(null);
      setCustomOpen(false);
      try {
        const resp = await triggerWriting({
          ...context,
          action,
          selection: action === 'diagnose' ? (selectionText || undefined) : (selectionText || undefined),
          instruction: options?.instruction,
        }).unwrap();
        if (action === 'diagnose') {
          setDiagnosis({
            summary: resp.result || '',
            issues: resp.issues || [],
            references: resp.references || [],
          });
          setDiagnoseOpen(true);
        } else {
          setResultCard({
            action,
            text: resp.result || '',
            from,
            to,
            references: resp.references || [],
          });
        }
      } catch {
        message.error(t('ai.writing.failed'));
      }
    }, [editor, readOnly, toolbar, buildContext, triggerWriting, t]);

    const diagnose = useCallback(() => {
      if (!editor || readOnly || busyRef.current) return;
      setToolbar(null);
      void runAction('diagnose', { selection: '' });
    }, [editor, readOnly, runAction]);

    useImperativeHandle(ref, () => ({ diagnose }), [diagnose]);

    useEffect(() => {
      if (!editor || readOnly) {
        setToolbar(null);
        return;
      }
      const updateToolbar = () => {
        if (overlayOpenRef.current || busyRef.current || !editor.isFocused) {
          setToolbar(null);
          return;
        }
        const { from, to, empty } = editor.state.selection;
        if (empty) {
          setToolbar(null);
          return;
        }
        const text = editor.state.doc.textBetween(from, to, ' ').trim();
        if (text.length < 2) {
          setToolbar(null);
          return;
        }
        try {
          const start = editor.view.coordsAtPos(from);
          const left = Math.max(8, Math.min(start.left, window.innerWidth - 420));
          const top = Math.max(8, start.top - 48);
          setToolbar({ from, to, text, left, top });
        } catch {
          setToolbar(null);
        }
      };
      editor.on('selectionUpdate', updateToolbar);
      editor.on('focus', updateToolbar);
      editor.on('blur', updateToolbar);
      return () => {
        editor.off('selectionUpdate', updateToolbar);
        editor.off('focus', updateToolbar);
        editor.off('blur', updateToolbar);
      };
    }, [editor, readOnly]);

    const applyResult = (mode: 'replace' | 'insert') => {
      if (!editor || !resultCard) return;
      const text = resultCard.text.trim();
      if (!text) return;
      if (mode === 'replace') {
        editor.chain().focus().insertContentAt({ from: resultCard.from, to: resultCard.to }, text).run();
      } else {
        editor.chain().focus().insertContentAt(resultCard.to, '\n' + text).run();
      }
      setResultCard(null);
      setToolbar(null);
    };

    const insertSuggestion = (suggestion: string) => {
      if (!editor || !suggestion.trim()) return;
      const { from, to } = editor.state.selection;
      editor.chain().focus().insertContentAt(Math.max(from, to), '\n' + suggestion.trim()).run();
      message.success(t('ai.writing.inserted'));
    };

    const renderRefs = (refs: AiWritingReference[]) => {
      if (!refs.length) return null;
      return (
        <div className="ai-writing-refs">
          <div className="ai-writing-refs-title">
            <FileSearchOutlined /> {t('ai.writing.references', { n: refs.length })}
          </div>
          {refs.map((r) => (
            <button
              key={r.noteId}
              type="button"
              className="ai-writing-ref-item"
              onClick={() => {
                setDiagnoseOpen(false);
                setResultCard(null);
                navigate(`/editor/${r.noteId}`);
              }}
            >
              <LinkOutlined /> {r.title || `#${r.noteId}`}
            </button>
          ))}
        </div>
      );
    };

    const actions: { key: AiWritingAction; label: string }[] = [
      { key: 'polish', label: t('ai.writing.polish') },
      { key: 'expand', label: t('ai.writing.expand') },
      { key: 'shorten', label: t('ai.writing.shorten') },
      { key: 'continue', label: t('ai.writing.continue') },
      { key: 'translate', label: t('ai.writing.translate') },
      { key: 'list', label: t('ai.writing.toList') },
      { key: 'diagnose', label: t('ai.writing.diagnose') },
      { key: 'custom', label: t('ai.writing.custom') },
    ];

    return (
      <>
        {toolbar && !readOnly && (
          <div
            className="ai-writing-toolbar"
            style={{ left: toolbar.left, top: toolbar.top }}
            onMouseDown={(e) => e.preventDefault()}
            data-testid="ai-writing-toolbar"
          >
            <span className="ai-writing-toolbar-label"><RobotOutlined /> AI</span>
            {actions.map((a) => (
              <Tooltip key={a.key} title={a.label}>
                <button
                  type="button"
                  className="ai-writing-tool-btn"
                  disabled={busy}
                  aria-label={a.label}
                  onClick={() => {
                    if (a.key === 'custom') {
                      setCustomOpen(true);
                    } else {
                      void runAction(a.key);
                    }
                  }}
                >
                  {ACTION_ICONS[a.key] || <RobotOutlined />}
                  <span>{a.label}</span>
                </button>
              </Tooltip>
            ))}
            <span className="ai-writing-divider" />
            <Checkbox
              checked={useReferences}
              onChange={(e) => setUseReferences(e.target.checked)}
              className="ai-writing-ref-toggle"
            >
              {t('ai.writing.useReferences')}
            </Checkbox>
          </div>
        )}

        <Modal
          open={Boolean(resultCard)}
          onCancel={() => setResultCard(null)}
          footer={null}
          title={<span><RobotOutlined /> {t('ai.writing.resultTitle')}</span>}
          width={620}
          destroyOnClose
        >
          {resultCard && (
            <div className="ai-writing-result">
              {busy && <div className="ai-writing-loading">{t('ai.writing.loading')}</div>}
              <div className="ai-writing-result-body">{resultCard.text}</div>
              {renderRefs(resultCard.references)}
              <div className="ai-writing-result-actions">
                <Button type="primary" icon={<CheckCircleOutlined />} onClick={() => applyResult('replace')}>
                  {t('ai.writing.replace')}
                </Button>
                <Button onClick={() => applyResult('insert')}>{t('ai.writing.insert')}</Button>
                <Button type="text" onClick={() => setResultCard(null)}>{t('common.cancel')}</Button>
              </div>
            </div>
          )}
        </Modal>

        <Modal
          open={customOpen}
          onCancel={() => setCustomOpen(false)}
          title={<span><EditOutlined /> {t('ai.writing.custom')}</span>}
          onOk={() => {
            if (customInstruction.trim()) void runAction('custom', { instruction: customInstruction.trim() });
          }}
          okText={t('ai.writing.run')}
          cancelText={t('common.cancel')}
          confirmLoading={busy}
        >
          <Input.TextArea
            rows={3}
            value={customInstruction}
            onChange={(e) => setCustomInstruction(e.target.value)}
            placeholder={t('ai.writing.customPlaceholder')}
          />
          <div className="ai-writing-custom-ref">
            <Checkbox checked={useReferences} onChange={(e) => setUseReferences(e.target.checked)}>
              {t('ai.writing.useReferences')}
            </Checkbox>
          </div>
        </Modal>

        <Drawer
          open={diagnoseOpen}
          onClose={() => setDiagnoseOpen(false)}
          title={<span><FileSearchOutlined /> {t('ai.writing.diagnoseTitle')}</span>}
          width={460}
        >
          {busy ? (
            <div className="ai-writing-loading">{t('ai.writing.loading')}</div>
          ) : diagnosis ? (
            <div className="ai-writing-diagnosis">
              {diagnosis.summary && <div className="ai-writing-summary">{diagnosis.summary}</div>}
              {diagnosis.issues.length === 0 ? (
                <div className="ai-writing-empty">{t('ai.writing.noIssues')}</div>
              ) : (
                diagnosis.issues.map((issue, idx) => {
                  const severityColor = issue.severity === '高' || issue.severity === 'high' ? 'red'
                    : issue.severity === '中' || issue.severity === 'medium' ? 'orange' : 'blue';
                  return (
                    <div className="ai-writing-issue" key={`${issue.title}-${idx}`}>
                      <div className="ai-writing-issue-head">
                        <Tag color={severityColor}>{issue.severity || t('ai.writing.severityMid')}</Tag>
                        <strong>{issue.title}</strong>
                      </div>
                      {issue.detail && <p className="ai-writing-issue-detail">{issue.detail}</p>}
                      {issue.suggestion && (
                        <div className="ai-writing-issue-suggestion">
                          <span>{issue.suggestion}</span>
                          {!readOnly && (
                            <Button size="small" type="link" onClick={() => insertSuggestion(issue.suggestion)}>
                              {t('ai.writing.insertSuggestion')}
                            </Button>
                          )}
                        </div>
                      )}
                      {issue.noteIds && issue.noteIds.length > 0 && (
                        <div className="ai-writing-issue-refs">
                          {issue.noteIds.map((id) => {
                            const ref = diagnosis.references.find((r) => r.noteId === id);
                            return (
                              <button
                                key={id}
                                type="button"
                                className="ai-writing-ref-item"
                                onClick={() => { setDiagnoseOpen(false); navigate(`/editor/${id}`); }}
                              >
                                <LinkOutlined /> {ref?.title || `#${id}`}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              {renderRefs(diagnosis.references)}
            </div>
          ) : null}
        </Drawer>
      </>
    );
  }
);

export default AiWritingAssistant;
