import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Button, Checkbox, Drawer, Dropdown, Input, Modal, Radio, Tag, Tooltip, message } from 'antd';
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
  FileTextOutlined,
  UnorderedListOutlined,
  CheckSquareOutlined,
  FontSizeOutlined,
  SmileOutlined,
  EllipsisOutlined,
  StopOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import type { Editor } from '@tiptap/react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import DOMPurify from 'dompurify';
import {
  createAiWritingStream,
  type AiWritingAction,
  type AiWritingIssue,
  type AiWritingReference,
  type AiWritingRequest,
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
  streaming: boolean;
}

interface ReferenceCandidate {
  id: number;
  title: string;
}

const MAX_REFERENCES = 3;

const TRANSLATE_LANGS = ['简体中文', 'English', '日本語', '繁體中文', 'Français', 'Deutsch', 'Español', '한국어'];

const TONE_KEYS = ['ai.writing.toneFormal', 'ai.writing.toneConcise', 'ai.writing.toneAcademic',
  'ai.writing.toneCasual', 'ai.writing.toneFriendly', 'ai.writing.tonePersuasive'];

const ACTION_ICONS: Partial<Record<AiWritingAction, React.ReactNode>> = {
  polish: <EditOutlined />,
  expand: <ExpandOutlined />,
  shorten: <ShrinkOutlined />,
  continue: <ThunderboltOutlined />,
  translate: <TranslationOutlined />,
  list: <OrderedListOutlined />,
  summarize: <FileTextOutlined />,
  outline: <UnorderedListOutlined />,
  proofread: <CheckSquareOutlined />,
  title: <FontSizeOutlined />,
  tone: <SmileOutlined />,
  custom: <RobotOutlined />,
};

const AiWritingAssistant = forwardRef<AiWritingHandle, AiWritingAssistantProps>(
  function AiWritingAssistant({ editor, noteId, getCurrentHtml, getCurrentTitle, readOnly }, ref) {
    const { t, i18n } = useTranslation();
    const navigate = useNavigate();
    const [toolbar, setToolbar] = useState<SelectionToolbarState | null>(null);
    const [useReferences, setUseReferences] = useState(true);
    const [selectedRefIds, setSelectedRefIds] = useState<number[]>([]);
    const [refPickerOpen, setRefPickerOpen] = useState(false);
    const [refCandidates, setRefCandidates] = useState<ReferenceCandidate[]>([]);
    const [refLoading, setRefLoading] = useState(false);
    const [resultCard, setResultCard] = useState<ResultCardState | null>(null);
    const [diagnoseOpen, setDiagnoseOpen] = useState(false);
    const [diagnoseBusy, setDiagnoseBusy] = useState(false);
    const [diagnosis, setDiagnosis] = useState<{ summary: string; issues: AiWritingIssue[]; references: AiWritingReference[] } | null>(null);
    const [customOpen, setCustomOpen] = useState(false);
    const [customInstruction, setCustomInstruction] = useState('');
    const [translateOpen, setTranslateOpen] = useState(false);
    const [targetLang, setTargetLang] = useState('English');
    const [toneOpen, setToneOpen] = useState(false);
    const [tone, setTone] = useState('更正式');
    const busyRef = useRef(false);
    const abortRef = useRef<(() => void) | null>(null);
    const overlayOpenRef = useRef(false);
    overlayOpenRef.current = Boolean(resultCard || diagnoseOpen || customOpen || refPickerOpen || translateOpen || toneOpen);

    const streaming = Boolean(resultCard?.streaming || diagnoseBusy);

    const buildContext = useCallback(() => {
      const html = getCurrentHtml();
      const title = getCurrentTitle();
      const currentNote = noteId > 0 ? { id: noteId, title, content: html } : undefined;
      return { currentNote, lang: i18n.language.startsWith('en') ? 'en' : 'zh', useReferences };
    }, [getCurrentHtml, getCurrentTitle, noteId, i18n.language, useReferences]);

    const cancelStream = useCallback(() => {
      abortRef.current?.();
      abortRef.current = null;
      busyRef.current = false;
      setResultCard((prev) => (prev ? { ...prev, streaming: false } : null));
      setDiagnoseBusy(false);
    }, []);

    const runAction = useCallback((action: AiWritingAction, options?: {
      selection?: string;
      instruction?: string;
      targetLang?: string;
      tone?: string;
    }) => {
      if (!editor || readOnly || busyRef.current) return;
      const { from, to } = editor.state.selection;
      const selectionText = options?.selection ?? toolbar?.text ?? editor.state.doc.textBetween(from, to, ' ');
      const context = buildContext();
      const referenceNoteIds = selectedRefIds.length > 0 ? selectedRefIds : undefined;
      const request: AiWritingRequest = {
        ...context,
        action,
        selection: selectionText || undefined,
        instruction: options?.instruction,
        targetLang: options?.targetLang,
        tone: options?.tone,
        referenceNoteIds,
        useReferences: referenceNoteIds ? false : context.useReferences,
      };
      setToolbar(null);
      setCustomOpen(false);
      setTranslateOpen(false);
      setToneOpen(false);
      busyRef.current = true;
      let streamed = '';
      let refs: AiWritingReference[] = [];

      if (action === 'diagnose') {
        setDiagnosis(null);
        setDiagnoseBusy(true);
        setDiagnoseOpen(true);
      } else {
        setResultCard({ action, text: '', from, to, references: [], streaming: true });
      }

      abortRef.current = createAiWritingStream(request, {
        onReferences: (received) => { refs = received; },
        onDelta: (token) => {
          streamed += token;
          if (action !== 'diagnose') {
            setResultCard((prev) => (prev ? { ...prev, text: streamed } : prev));
          }
        },
        onDone: (resp) => {
          busyRef.current = false;
          abortRef.current = null;
          const usedRefs = resp.references || refs;
          if (action === 'diagnose') {
            setDiagnosis({ summary: resp.result || '', issues: resp.issues || [], references: usedRefs });
            setDiagnoseBusy(false);
          } else {
            setResultCard({
              action,
              text: resp.result || streamed,
              from,
              to,
              references: usedRefs,
              streaming: false,
            });
          }
        },
        onError: (err) => {
          busyRef.current = false;
          abortRef.current = null;
          setDiagnoseBusy(false);
          setResultCard(null);
          setDiagnoseOpen(false);
          message.error(err.message || t('ai.writing.failed'));
        },
      });
    }, [editor, readOnly, toolbar, selectedRefIds, buildContext, t]);

    const diagnose = useCallback(() => {
      if (!editor || readOnly || busyRef.current) return;
      setToolbar(null);
      runAction('diagnose', { selection: '' });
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

    useEffect(() => cancelStream, [cancelStream]);

    const openReferencePicker = async () => {
      setRefPickerOpen(true);
      setRefLoading(true);
      try {
        const token = localStorage.getItem('notebook-token');
        const res = await fetch('/api/notes?pageSize=50', {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const body = await res.json();
        const list = Array.isArray(body?.data)
          ? body.data
          : (body?.data?.records || body?.data?.list || body?.data?.items || []);
        setRefCandidates(list
          .filter((n: any) => n?.id && Number(n.id) !== noteId)
          .map((n: any) => ({ id: Number(n.id), title: n.title || `#${n.id}` })));
      } catch {
        setRefCandidates([]);
      } finally {
        setRefLoading(false);
      }
    };

    const applyResult = (mode: 'replace' | 'insert') => {
      if (!editor || !resultCard || resultCard.streaming) return;
      const html = DOMPurify.sanitize(resultCard.text.trim());
      if (!html) return;
      if (mode === 'replace') {
        editor.chain().focus().insertContentAt({ from: resultCard.from, to: resultCard.to }, html).run();
      } else {
        editor.chain().focus().insertContentAt(resultCard.to, html).run();
      }
      setResultCard(null);
      setToolbar(null);
    };

    const insertSuggestion = (suggestion: string) => {
      if (!editor || !suggestion.trim()) return;
      const html = DOMPurify.sanitize(suggestion.trim());
      const { from, to } = editor.state.selection;
      editor.chain().focus().insertContentAt(Math.max(from, to), html).run();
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
                cancelStream();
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

    const primaryActions: { key: AiWritingAction; label: string }[] = [
      { key: 'polish', label: t('ai.writing.polish') },
      { key: 'expand', label: t('ai.writing.expand') },
      { key: 'shorten', label: t('ai.writing.shorten') },
      { key: 'continue', label: t('ai.writing.continue') },
      { key: 'list', label: t('ai.writing.toList') },
      { key: 'translate', label: t('ai.writing.translate') },
      { key: 'diagnose', label: t('ai.writing.diagnose') },
      { key: 'custom', label: t('ai.writing.custom') },
    ];

    const moreItems = [
      { key: 'summarize', icon: ACTION_ICONS.summarize, label: t('ai.writing.summarize') },
      { key: 'outline', icon: ACTION_ICONS.outline, label: t('ai.writing.outline') },
      { key: 'proofread', icon: ACTION_ICONS.proofread, label: t('ai.writing.proofread') },
      { key: 'title', icon: ACTION_ICONS.title, label: t('ai.writing.title') },
      { key: 'tone', icon: ACTION_ICONS.tone, label: t('ai.writing.tone') },
      { type: 'divider' as const },
      { key: 'references', icon: <SettingOutlined />, label: t('ai.writing.selectReferences') },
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
            {primaryActions.map((a) => (
              <Tooltip key={a.key} title={a.label}>
                <button
                  type="button"
                  className="ai-writing-tool-btn"
                  aria-label={a.label}
                  onClick={() => {
                    if (a.key === 'custom') setCustomOpen(true);
                    else if (a.key === 'translate') setTranslateOpen(true);
                    else runAction(a.key);
                  }}
                >
                  {ACTION_ICONS[a.key] || <RobotOutlined />}
                  <span>{a.label}</span>
                </button>
              </Tooltip>
            ))}
            <Dropdown
              menu={{
                items: moreItems,
                onClick: ({ key }) => {
                  if (key === 'references') void openReferencePicker();
                  else if (key === 'tone') setToneOpen(true);
                  else runAction(key as AiWritingAction);
                },
              }}
              trigger={['click']}
            >
              <button type="button" className="ai-writing-tool-btn" aria-label={t('ai.writing.more')}>
                <EllipsisOutlined />
                <span>{t('ai.writing.more')}</span>
              </button>
            </Dropdown>
            <span className="ai-writing-divider" />
            <Checkbox
              checked={useReferences}
              onChange={(e) => setUseReferences(e.target.checked)}
              className="ai-writing-ref-toggle"
            >
              {t('ai.writing.useReferences')}
            </Checkbox>
            {selectedRefIds.length > 0 && (
              <button type="button" className="ai-writing-ref-badge" onClick={() => void openReferencePicker()}>
                {t('ai.writing.selectedReferences', { n: selectedRefIds.length })}
              </button>
            )}
          </div>
        )}

        <Modal
          open={Boolean(resultCard)}
          onCancel={() => { cancelStream(); setResultCard(null); }}
          footer={null}
          title={<span><RobotOutlined /> {t('ai.writing.resultTitle')}</span>}
          width={620}
          destroyOnClose
        >
          {resultCard && (
            <div className="ai-writing-result">
              <div
                className="ai-writing-result-body"
                dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(resultCard.text) }}
              />
              {resultCard.streaming && (
                <div className="ai-writing-loading">
                  {t('ai.writing.loading')}
                  <Button size="small" type="text" icon={<StopOutlined />} onClick={() => { cancelStream(); setResultCard(null); }}>
                    {t('ai.writing.stop')}
                  </Button>
                </div>
              )}
              {renderRefs(resultCard.references)}
              <div className="ai-writing-result-actions">
                <Button
                  type="primary"
                  icon={<CheckCircleOutlined />}
                  disabled={resultCard.streaming || !resultCard.text.trim()}
                  onClick={() => applyResult('replace')}
                >
                  {t('ai.writing.replace')}
                </Button>
                <Button
                  disabled={resultCard.streaming || !resultCard.text.trim()}
                  onClick={() => applyResult('insert')}
                >
                  {t('ai.writing.insert')}
                </Button>
                <Button type="text" onClick={() => { cancelStream(); setResultCard(null); }}>
                  {t('common.cancel')}
                </Button>
              </div>
            </div>
          )}
        </Modal>

        <Modal
          open={customOpen}
          onCancel={() => setCustomOpen(false)}
          title={<span><EditOutlined /> {t('ai.writing.custom')}</span>}
          onOk={() => {
            if (customInstruction.trim()) runAction('custom', { instruction: customInstruction.trim() });
          }}
          okText={t('ai.writing.run')}
          cancelText={t('common.cancel')}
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

        <Modal
          open={translateOpen}
          onCancel={() => setTranslateOpen(false)}
          title={<span><TranslationOutlined /> {t('ai.writing.translate')}</span>}
          onOk={() => runAction('translate', { targetLang })}
          okText={t('ai.writing.run')}
          cancelText={t('common.cancel')}
        >
          <div className="ai-writing-choices">{t('ai.writing.translateTo')}</div>
          <Radio.Group value={targetLang} onChange={(e) => setTargetLang(e.target.value)}>
            {TRANSLATE_LANGS.map((lang) => (
              <Radio key={lang} value={lang} className="ai-writing-radio">{lang}</Radio>
            ))}
          </Radio.Group>
        </Modal>

        <Modal
          open={toneOpen}
          onCancel={() => setToneOpen(false)}
          title={<span><SmileOutlined /> {t('ai.writing.tone')}</span>}
          onOk={() => runAction('tone', { tone })}
          okText={t('ai.writing.run')}
          cancelText={t('common.cancel')}
        >
          <div className="ai-writing-choices">{t('ai.writing.toneSelect')}</div>
          <Radio.Group value={tone} onChange={(e) => setTone(e.target.value)}>
            {TONE_KEYS.map((key) => {
              const label = t(key);
              return <Radio key={label} value={label} className="ai-writing-radio">{label}</Radio>;
            })}
          </Radio.Group>
        </Modal>

        <Modal
          open={refPickerOpen}
          onCancel={() => setRefPickerOpen(false)}
          title={<span><FileSearchOutlined /> {t('ai.writing.selectReferences')}</span>}
          onOk={() => setRefPickerOpen(false)}
          okText={t('common.ok')}
          cancelText={t('common.cancel')}
        >
          <div className="ai-writing-choices">{t('ai.writing.referencesHint', { n: MAX_REFERENCES })}</div>
          {refLoading ? (
            <div className="ai-writing-loading">{t('ai.writing.loading')}</div>
          ) : refCandidates.length === 0 ? (
            <div className="ai-writing-empty">{t('ai.writing.noCandidates')}</div>
          ) : (
            <Checkbox.Group
              className="ai-writing-ref-group"
              value={selectedRefIds}
              onChange={(vals) => setSelectedRefIds(vals.map(Number).slice(0, MAX_REFERENCES))}
              options={refCandidates.map((n) => ({ label: n.title, value: n.id }))}
            />
          )}
        </Modal>

        <Drawer
          open={diagnoseOpen}
          onClose={() => { cancelStream(); setDiagnoseOpen(false); }}
          title={<span><FileSearchOutlined /> {t('ai.writing.diagnoseTitle')}</span>}
          width={460}
        >
          {diagnoseBusy ? (
            <div className="ai-writing-loading">
              {t('ai.writing.loading')}
              <Button size="small" type="text" icon={<StopOutlined />} onClick={() => { cancelStream(); setDiagnoseOpen(false); }}>
                {t('ai.writing.stop')}
              </Button>
            </div>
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
