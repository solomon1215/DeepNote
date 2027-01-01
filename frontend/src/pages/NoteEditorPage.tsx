import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button, Spin, message, Tag, Input, Tooltip, Modal } from 'antd';
import {
  ShareAltOutlined,
  SaveOutlined,
  ArrowLeftOutlined,
  PlusOutlined,
  CloseOutlined,
  ImportOutlined,
  FileWordOutlined,
  LinkOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { useEditor, EditorContent } from '@tiptap/react';
import 'katex/dist/katex.min.css';
import * as Y from 'yjs';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import Placeholder from '@tiptap/extension-placeholder';
import CharacterCount from '@tiptap/extension-character-count';
import { useTranslation } from 'react-i18next';
import { useGetNoteQuery, useUpdateNoteMutation, useCreateNoteMutation, useSearchNotesQuery, useGetNotesQuery } from '../store/api/notesApi';
import { useGetTagsQuery, useCreateTagMutation } from '../store/api/tagsApi';
import { useEditorSave } from '../components/layout/EditorSaveContext';
import EditorToolbar from '../components/editor/EditorToolbar';
import EditorTopbar from '../components/editor/EditorTopbar';
import ShareModal from '../components/share/ShareModal';
import CommentButton from '../components/comments/CommentButton';
import { exportAsMarkdown, exportAsPdf } from '../utils/exportUtils';
import { uploadImageFile } from '../utils/imageUpload';
import { importFromMarkdown, importFromWord } from '../utils/importUtils';
import { useYjsCollaboration } from '../collab/useYjsCollaboration';
import { applyHtmlToYDoc, createBaseExtensions, migrateLegacyHtmlOnce, restoreHtmlToYDoc, type MathClickPayload } from '../collab/yjsHtml';
import { detectNoteLinkSuggestion, buildInsertNoteLinkContent } from '../collab/noteLink';
import NoteLinkSuggestion, { type NoteLinkCandidate } from '../components/editor/NoteLinkSuggestion';
import BacklinksPanel from '../components/editor/BacklinksPanel';
import AiWritingAssistant, { type AiWritingHandle } from '../components/ai/AiWritingAssistant';
import VersionHistoryModal from '../components/version/VersionHistoryModal';
import { useCreateVersionMutation } from '../store/api/versionsApi';
import './NoteEditorPage.css';

// Univer 表格编辑器体积较大，按路由/笔记类型懒加载，避免拖慢富文本编辑首屏
const SpreadsheetEditorPage = React.lazy(() => import('./SpreadsheetEditorPage'));

const TAG_COLORS = ['#1E3A5F', '#FF6B35', '#4CAF50', '#2196F3', '#9C27B0', '#E53E3E', '#00BCD4', '#FF9800'];
const EMPTY_YDOC = new Y.Doc();

const NoteEditorPage: React.FC = () => {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isNew = id === 'new';
  const noteId = isNew ? undefined : Number(id);

  const { data: note, isLoading: loadingNote, refetch: refetchNote } = useGetNoteQuery(noteId!, { skip: isNew || !noteId, refetchOnMountOrArgChange: true });

  const [createNote] = useCreateNoteMutation();
  const [updateNote, { isLoading: saving }] = useUpdateNoteMutation();
  const { data: userTags = [] } = useGetTagsQuery();
  const [createTag] = useCreateTagMutation();

  const [title, setTitle] = useState('');
  const [noteTags, setNoteTags] = useState<{ id: number; name: string; color: string }[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [showTagInput, setShowTagInput] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved'>('saved');
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [versionModalOpen, setVersionModalOpen] = useState(false);
  const [backlinksOpen, setBacklinksOpen] = useState(false);
  const [createVersionAuto] = useCreateVersionMutation();
  const lastAutoSnapshotHtmlRef = useRef<string>('');
  const lastAutoAttemptAtRef = useRef<number>(Date.now());
  const importFileRef = useRef<HTMLInputElement>(null);

  const currentUser = JSON.parse(localStorage.getItem('notebook-user') || '{}');
  const currentUserId = currentUser.id || 0;
  const currentUsername = currentUser.username || 'User';

  // 电子表格页会自行建立 Yjs 会话，避免同一页面出现两条连接导致在线人数重复
  const {
    ydoc,
    provider,
    color,
    isConnected,
    isSynced,
    onlineUsers,
    isAuthenticated: isCollabAuthenticated,
    isReadOnly: isCollabReadOnly,
  } = useYjsCollaboration({
    noteId: note?.noteType === 'spreadsheet' ? 0 : (noteId || 0),
    userId: currentUserId,
    username: currentUsername,
  });

  // 优先以协同服务握手返回的授权范围判定只读；握手前用 REST 返回的 myPermission 兜底
  const isReadOnly = !isNew && (isCollabAuthenticated ? isCollabReadOnly : note?.myPermission === 'VIEW');
  const isReadOnlyRef = useRef(isReadOnly);
  isReadOnlyRef.current = isReadOnly;
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editorRef = useRef<any>(null);
  const aiWritingRef = useRef<AiWritingHandle>(null);
  const titleRef = useRef(title);
  titleRef.current = title;
  // 标题同步到当前笔记之前禁止保存，避免空标题或上一篇残留标题落库
  const titleReadyRef = useRef(isNew);
  const savePromiseRef = useRef<Promise<void> | null>(null);
  const noteTagsRef = useRef(noteTags);
  noteTagsRef.current = noteTags;
  const noteIdRef = useRef(noteId);
  noteIdRef.current = noteId;
  // 新建笔记首次落库后 history.replaceState 不会触发路由重挂载，用 ref 记录真实 ID 供图片归属使用
  const createdNoteIdRef = useRef<number | null>(null);
  const isNewRef = useRef(isNew);
  isNewRef.current = isNew;
  const { registerSave } = useEditorSave();

  const save = useCallback(async () => {
    if (isReadOnlyRef.current || !titleReadyRef.current) return;
    // 已有保存在飞行中时串行等待，确保离开/切换笔记前的最后一次标题与正文一定落库
    if (savePromiseRef.current) {
      try {
        await savePromiseRef.current;
      } catch {
        // 上一次保存失败不阻断本次重试
      }
    }
    const currentTitle = titleRef.current;
    const currentNoteId = noteIdRef.current;
    const currentIsNew = isNewRef.current;
    if (!editorRef.current) return;
    setSaveStatus('saving');
    const html = editorRef.current.getHTML();
    const tagsData = noteTagsRef.current.map(t => ({ id: t.id, name: t.name, color: t.color }));
    const task = (async () => {
      try {
        if (currentIsNew || !currentNoteId) {
          const created = await createNote({ title: currentTitle, content: html, tags: tagsData }).unwrap();
          createdNoteIdRef.current = created.id;
          window.history.replaceState(null, '', `/editor/${created.id}`);
        } else {
          await updateNote({ id: currentNoteId, data: { title: currentTitle, content: html, tags: tagsData } }).unwrap();
        }
        setSaveStatus('saved');
      } catch (err: any) {
        setSaveStatus('unsaved');
        const msg = typeof err?.data === 'string' ? err.data : (t('editor.saveError'));
        message.error(msg);
      }
    })();
    savePromiseRef.current = task;
    try {
      await task;
    } finally {
      if (savePromiseRef.current === task) savePromiseRef.current = null;
    }
  }, [isNew, noteId, createNote, updateNote, t, noteTags]);

  const debouncedSave = useCallback(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => save(), 3000);
  }, [save]);

  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    registerSave(async () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      await saveRef.current();
    });
  }, [registerSave]);

  // 上传一批图片并一次性插入编辑器（顺序上传保持文件顺序，避免 Yjs 里残留占位节点）
  const imageFilesHandlerRef = useRef<(files: File[], insertPos?: number | null) => void>(() => {});
  imageFilesHandlerRef.current = (files: File[], insertPos?: number | null) => {
    if (isReadOnlyRef.current || files.length === 0) return;
    const batch = files.slice(0, 5);
    if (files.length > 5) {
      message.info(t('editor.maxImages'));
    }
    message.loading({ content: t('editor.uploadingImages'), key: 'note-image-upload', duration: 0 });
    (async () => {
      const targetNoteId = noteIdRef.current ?? createdNoteIdRef.current ?? undefined;
      const nodes: { type: 'image'; attrs: { src: string; alt: string } }[] = [];
      let firstError = '';
      for (const file of batch) {
        try {
          const url = await uploadImageFile(file, targetNoteId);
          nodes.push({ type: 'image', attrs: { src: url, alt: file.name } });
        } catch (err: any) {
          if (!firstError) firstError = err?.message || t('editor.imageUploadFailed');
        }
      }
      const ed = editorRef.current;
      if (ed && nodes.length > 0) {
        if (insertPos != null) {
          ed.chain().focus().insertContentAt(insertPos, nodes).run();
        } else {
          ed.chain().focus().insertContent(nodes).run();
        }
      }
      if (firstError) {
        message.error({ content: firstError, key: 'note-image-upload' });
      } else {
        message.success({ content: t('editor.imagesInserted'), key: 'note-image-upload' });
      }
    })();
  };

  const handleToolbarImageUpload = useCallback((file: File) => {
    return uploadImageFile(file, noteIdRef.current ?? createdNoteIdRef.current ?? undefined);
  }, []);

  // ===== [[ 笔记链接候选（state 必须先于 useEditor 声明：编辑器初始化事务即触发 onTransaction） =====
  const [linkSuggest, setLinkSuggest] = useState<{
    query: string;
    range: { from: number; to: number };
    coords: { left: number; top: number; bottom?: number };
    active: number;
  } | null>(null);
  const linkSuggestRef = useRef(linkSuggest);
  linkSuggestRef.current = linkSuggest;

  // ===== 数学公式编辑弹窗（点击公式节点时打开） =====
  const [mathEdit, setMathEdit] = useState<MathClickPayload | null>(null);

  const handleMathEditSave = () => {
    if (!mathEdit || !editor) return;
    const latex = mathEdit.latex.trim();
    if (mathEdit.kind === 'block') {
      editor.chain().focus().updateBlockMath({ latex, pos: mathEdit.pos }).run();
    } else {
      editor.chain().focus().updateInlineMath({ latex, pos: mathEdit.pos }).run();
    }
    setMathEdit(null);
  };

  const editor = useEditor({
    extensions: [
      ...createBaseExtensions(true, (payload) => setMathEdit(payload)),
      Placeholder.configure({
        placeholder: t('editor.placeholder'),
      }),
      CharacterCount,
      Collaboration.configure({ document: ydoc ?? EMPTY_YDOC }),
      ...(provider
        ? [CollaborationCaret.configure({ provider, user: { userId: currentUserId, name: currentUsername, color } })]
        : []),
    ],
    content: '',
    editorProps: {
      handlePaste: (view, event) => {
        if (isReadOnlyRef.current || !view.editable) return false;
        const dt = event.clipboardData;
        if (!dt) return false;
        let files = Array.from(dt.files || []).filter(f => f.type.startsWith('image/'));
        if (files.length === 0) {
          files = Array.from(dt.items || [])
            .filter(i => i.kind === 'file' && i.type.startsWith('image/'))
            .map(i => i.getAsFile())
            .filter((f): f is File => !!f);
        }
        if (files.length === 0) return false;
        event.preventDefault();
        imageFilesHandlerRef.current(files);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved || isReadOnlyRef.current || !view.editable) return false;
        const files = Array.from(event.dataTransfer?.files || []).filter(f => f.type.startsWith('image/'));
        if (files.length === 0) return false;
        event.preventDefault();
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? null;
        imageFilesHandlerRef.current(files, pos);
        return true;
      },
    },
    onUpdate: () => {
      if (isReadOnlyRef.current) return;
      setSaveStatus('unsaved');
      debouncedSave();
    },
    onTransaction: ({ editor }) => {
      // [[ 笔记链接建议检测：跟随每次事务（含光标移动）更新
      if (isReadOnlyRef.current || !editor.isEditable) {
        setLinkSuggest(null);
        return;
      }
      const suggestion = detectNoteLinkSuggestion(editor.state);
      if (!suggestion) {
        setLinkSuggest(null);
        return;
      }
      const coords = editor.view.coordsAtPos(suggestion.range.to);
      setLinkSuggest(prev => {
        if (prev && prev.range.from === suggestion.range.from && prev.range.to === suggestion.range.to && prev.query === suggestion.query) {
          return prev;
        }
        return { query: suggestion.query, range: suggestion.range, coords: { left: coords.left, top: coords.top, bottom: coords.bottom }, active: 0 };
      });
    },
  }, [ydoc, provider, color, currentUserId, currentUsername]);

  useEffect(() => {
    if (editor) {
      editorRef.current = editor;
      editor.setEditable(!isReadOnly);
    }
  }, [editor, isReadOnly]);

  // ===== [[ 笔记链接候选：查询与键盘交互 =====
  const [linkQueryDebounced, setLinkQueryDebounced] = useState('');
  useEffect(() => {
    const q = linkSuggest?.query ?? '';
    const id = window.setTimeout(() => setLinkQueryDebounced(q), 200);
    return () => window.clearTimeout(id);
  }, [linkSuggest?.query]);

  // 有关键词走全文搜索；空关键词给最近笔记
  const { data: linkSearchResult, isFetching: linkSearching } = useSearchNotesQuery(
    { keyword: linkQueryDebounced, page: 1, size: 6 },
    { skip: !linkSuggest || linkQueryDebounced.length === 0 }
  );
  const { data: linkRecentNotes } = useGetNotesQuery(
    { page: 1, size: 6 },
    { skip: !linkSuggest || linkQueryDebounced.length > 0 }
  );

  const linkCandidates: NoteLinkCandidate[] = useMemo(() => {
    if (!linkSuggest) return [];
    const source = linkQueryDebounced ? linkSearchResult?.items : linkRecentNotes?.items;
    return (source ?? []).map((n) => ({ id: n.id, title: n.title, noteType: n.noteType }));
  }, [linkSuggest, linkQueryDebounced, linkSearchResult, linkRecentNotes]);
  const linkCandidatesRef = useRef(linkCandidates);
  linkCandidatesRef.current = linkCandidates;

  const pickNoteLink = useCallback((note: { id: number; title: string }) => {
    const current = linkSuggestRef.current;
    if (!current || !editorRef.current) return;
    editorRef.current
      .chain()
      .focus()
      .deleteRange(current.range)
      .insertContent(buildInsertNoteLinkContent(note.id, note.title))
      .run();
    setLinkSuggest(null);
  }, []);

  const handleSuggestKeydown = useCallback((e: React.KeyboardEvent) => {
    const current = linkSuggestRef.current;
    if (!current) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setLinkSuggest(null);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      setLinkSuggest({ ...current, active: Math.min(current.active + 1, Math.max(linkCandidatesRef.current.length - 1, 0)) });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      setLinkSuggest({ ...current, active: Math.max(current.active - 1, 0) });
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      const candidate = linkCandidatesRef.current[current.active];
      if (candidate) {
        e.preventDefault();
        e.stopPropagation();
        pickNoteLink(candidate);
      }
    }
  }, [pickNoteLink]);

  // 标题存入 Y.Map('meta')，与正文一样由 CRDT 同步
  useEffect(() => {
    if (isNew) {
      titleReadyRef.current = true;
      return;
    }
    if (!ydoc || !note) {
      titleReadyRef.current = false;
      return;
    }
    const meta = ydoc.getMap<string>('meta');
    if (!meta.has('title') && note.title && !isReadOnlyRef.current) {
      ydoc.transact(() => meta.set('title', note.title || ''));
    }
    const syncTitle = () => {
      const next = meta.get('title') || '';
      titleRef.current = next;
      setTitle(next);
    };
    syncTitle();
    titleReadyRef.current = true;
    meta.observe(syncTitle);
    return () => {
      meta.unobserve(syncTitle);
      titleReadyRef.current = false;
    };
  }, [ydoc, note?.id, isNew]);

  useEffect(() => {
    if (note) setNoteTags(note.tags || []);
  }, [note]);

  // 存量笔记懒迁移：在 meta.htmlMigrated 事务保护下幂等写入；
  // 所有者立即执行，非所有者短暂错峰等待对方迁移结果同步过来，避免多人同时首次打开重复插入快照。
  useEffect(() => {
    if (!ydoc || !isSynced || !note || isNew || isReadOnly || !note.content) return;
    const isOwner = note.authorId === currentUserId;
    const delay = isOwner ? 0 : 800 + (currentUserId % 5) * 200;
    const timer = setTimeout(() => {
      migrateLegacyHtmlOnce(ydoc, note.content || '');
    }, delay);
    return () => clearTimeout(timer);
  }, [ydoc, isSynced, note?.id, note?.authorId, isReadOnly, currentUserId]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  // 初始化自动存档基准内容：刚打开的笔记以当前快照为基准，避免一打开就重复存档
  useEffect(() => {
    if (note?.id) {
      lastAutoSnapshotHtmlRef.current = note.content || '';
      lastAutoAttemptAtRef.current = Date.now();
    }
  }, [note?.id]);

  // 定时自动存档：每分钟检查一次，距离上次尝试满 5 分钟且内容有变化时静默提交（服务端二次去重/冷却）
  useEffect(() => {
    if (isNew || !noteId || isReadOnly) return;
    const timer = setInterval(() => {
      const ed = editorRef.current;
      if (!ed) return;
      const now = Date.now();
      if (now - lastAutoAttemptAtRef.current < 5 * 60 * 1000) return;
      const html = ed.getHTML();
      if (!html || html === lastAutoSnapshotHtmlRef.current) return;
      lastAutoAttemptAtRef.current = now;
      createVersionAuto({
        noteId,
        title: titleRef.current,
        content: html,
        source: 'AUTO',
      }).unwrap().then(res => {
        if (res.created) lastAutoSnapshotHtmlRef.current = html;
      }).catch(() => {});
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, [isNew, noteId, isReadOnly, createVersionAuto]);

  const handleRestoreVersionHtml = useCallback((restoredTitle: string, restoredHtml: string) => {
    if (isReadOnlyRef.current) {
      message.warning(t('editor.readonlyNoRestore'));
      return;
    }
    if (ydoc) {
      restoreHtmlToYDoc(ydoc, restoredTitle, restoredHtml);
      if (restoredTitle) {
        titleRef.current = restoredTitle;
        setTitle(restoredTitle);
      }
      message.success(t('editor.restored'));
      debouncedSave();
    } else if (editorRef.current) {
      editorRef.current.commands.setContent(restoredHtml);
      if (restoredTitle) {
        titleRef.current = restoredTitle;
        setTitle(restoredTitle);
      }
      message.success(t('editor.restoredQuiet'));
    }
  }, [ydoc, debouncedSave]);

  const getCurrentHtml = useCallback(() => editorRef.current?.getHTML() || '', []);
  const getCurrentTitle = useCallback(() => titleRef.current || '', []);

  const addTag = async (tagName: string) => {
    const existing = userTags.find(t => t.name.toLowerCase() === tagName.toLowerCase());
    if (existing) {
      if (!noteTags.find(t => t.id === existing.id)) {
        setNoteTags(prev => [...prev, existing]);
        setSaveStatus('unsaved');
      }
    } else {
      const color = TAG_COLORS[userTags.length % TAG_COLORS.length];
      try {
        const newTag = await createTag({ name: tagName, color }).unwrap();
        setNoteTags(prev => [...prev, newTag]);
        setSaveStatus('unsaved');
      } catch {
        message.error(t('tag.createFailed'));
      }
    }
    setTagInput('');
    setShowTagInput(false);
  };

  const removeTag = (tagId: number) => {
    setNoteTags(prev => prev.filter(t => t.id !== tagId));
    setSaveStatus('unsaved');
  };

  const filteredSuggestions = tagInput
    ? userTags.filter(t =>
        t.name.toLowerCase().includes(tagInput.toLowerCase()) &&
        !noteTags.find(nt => nt.id === t.id)
      )
    : userTags.filter(t => !noteTags.find(nt => nt.id === t.id));

  const wordCount = editor ? editor.storage.characterCount?.words?.() ?? 0 : 0;
  const charCount = editor ? editor.storage.characterCount?.characters?.() ?? 0 : 0;

  if (note?.noteType === 'spreadsheet' && !isNew) {
    return (
      <React.Suspense
        fallback={
          <div className="note-editor-page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Spin size="large" />
          </div>
        }
      >
        <SpreadsheetEditorPage />
      </React.Suspense>
    );
  }

  if (loadingNote && !isNew) {
    return (
      <div className="note-editor-page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div className="note-editor-page">
      <EditorTopbar
        title={title}
        readOnly={isReadOnly}
        onTitleChange={(v) => {
          if (isReadOnly) return;
          titleRef.current = v;
          setTitle(v);
          setSaveStatus('unsaved');
          if (ydoc) ydoc.getMap<string>('meta').set('title', v);
          debouncedSave();
        }}
        saveStatus={saveStatus}
        saving={saving}
        onSave={save}
        onBack={async () => { if (!isReadOnly) await save(); navigate('/'); }}
        onShare={() => setShareModalOpen(true)}
        onShowVersions={() => setVersionModalOpen(true)}
        onExportMarkdown={() => editor && exportAsMarkdown(title || t('home.noTitle'), editor.getHTML())}
        onExportPdf={() => {
          if (!editor) return;
          exportAsPdf(title || t('home.noTitle'), editor.getHTML()).catch(() => message.error(t('editor.exportPdfFailed')));
        }}
        hideSaveStatus
        importItems={isReadOnly ? [] : [
          {
            key: 'import-md',
            icon: <ImportOutlined />,
            label: t('import.markdown'),
            onClick: () => {
              if (importFileRef.current) {
                importFileRef.current.accept = '.md,.markdown';
                importFileRef.current.value = '';
                importFileRef.current.click();
              }
            },
          },
          {
            key: 'import-docx',
            icon: <FileWordOutlined />,
            label: t('import.word'),
            onClick: () => {
              if (importFileRef.current) {
                importFileRef.current.accept = '.docx';
                importFileRef.current.value = '';
                importFileRef.current.click();
              }
            },
          },
        ]}
        extra={
          <>
            {!isReadOnly && !isNew && noteId && (
              <Tooltip title={t('backlink.title')}>
                <Button
                  type="text"
                  icon={<LinkOutlined />}
                  className="backlink-toggle"
                  aria-label={t('backlink.title')}
                  onClick={() => setBacklinksOpen(true)}
                />
              </Tooltip>
            )}
            {!isReadOnly && (
              <Tooltip title={t('ai.writing.diagnoseButton')}>
                <Button
                  type="text"
                  icon={<ThunderboltOutlined />}
                  aria-label={t('ai.writing.diagnoseButton')}
                  onClick={() => aiWritingRef.current?.diagnose()}
                />
              </Tooltip>
            )}
            <CommentButton noteId={isNew ? 0 : Number(noteId)} canComment={!isReadOnly} authorName={note?.authorName} />
            <div className="collab-status">
              <span className={`collab-dot ${isConnected ? 'online' : ''}`} />
              <span className="collab-text">
                {isConnected ? t('editor.collabCount', { n: onlineUsers.length }) : t('editor.notConnected')}
              </span>
              <div className="collab-avatars">
                {onlineUsers.map((user, index) => (
                  <img
                    key={user.username}
                    src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${user.username}`}
                    alt={user.username}
                    className="collab-avatar-stacked"
                    title={user.username}
                    style={{ zIndex: onlineUsers.length - index }}
                  />
                ))}
              </div>
            </div>
          </>
        }
      >
        {noteTags.map(tag => (
          <Tag
            key={tag.id}
            color={tag.color}
            closable={!isReadOnly}
            onClose={() => { if (!isReadOnly) removeTag(tag.id); }}
            style={{ margin: '2px 4px' }}
          >
            {tag.name}
          </Tag>
        ))}
        {isReadOnly ? null : showTagInput ? (
          <div className="tag-input-wrapper">
            <Input
              size="small"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onPressEnter={(e) => {
                e.preventDefault();
                if (tagInput.trim()) addTag(tagInput.trim());
              }}
              onBlur={() => {
                if (tagInput.trim()) addTag(tagInput.trim());
                else setShowTagInput(false);
              }}
              autoFocus
              style={{ width: 100 }}
            />
            {filteredSuggestions.length > 0 && (
              <div className="tag-suggestions">
                {filteredSuggestions.slice(0, 5).map(t => (
                  <div
                    key={t.id}
                    className="tag-suggestion-item"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      if (!noteTags.find(nt => nt.id === t.id)) {
                        setNoteTags(prev => [...prev, t]);
                        setSaveStatus('unsaved');
                      }
                      setTagInput('');
                      setShowTagInput(false);
                    }}
                  >
                    <Tag color={t.color} style={{ margin: 0 }}>{t.name}</Tag>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <Tag
            className="add-tag-btn"
            onClick={() => setShowTagInput(true)}
            style={{ cursor: 'pointer', borderStyle: 'dashed' }}
          >
            <PlusOutlined /> {t('editor.addTag')}
          </Tag>
        )}
      </EditorTopbar>

      {isReadOnly && (
        <div className="readonly-banner" style={{
          padding: '8px 24px',
          background: 'rgba(255, 152, 0, 0.08)',
          color: '#ad6800',
          fontSize: 13,
          borderBottom: '1px solid rgba(255, 152, 0, 0.2)',
        }}>
          {t('editor.readonlyBanner')}
        </div>
      )}

      {editor && !isReadOnly && <EditorToolbar editor={editor} onUploadImage={handleToolbarImageUpload} />}

      <div
        className="editor-content-wrapper"
        onKeyDownCapture={handleSuggestKeydown}
        onScroll={() => setLinkSuggest(null)}
        onBlurCapture={(e) => {
          // 焦点移出编辑器且不是点向候选面板时关闭
          if (!(e.relatedTarget instanceof HTMLElement && e.relatedTarget.closest('.note-link-suggest'))) {
            setLinkSuggest(null);
          }
        }}
      >
        <EditorContent editor={editor} className="editor-content" />
      </div>

      {linkSuggest && (
        <NoteLinkSuggestion
          coords={linkSuggest.coords}
          query={linkQueryDebounced}
          candidates={linkCandidates}
          activeIndex={Math.min(linkSuggest.active, Math.max(linkCandidates.length - 1, 0))}
          searching={linkSearching}
          onPick={pickNoteLink}
          onHover={(idx) => setLinkSuggest((prev) => (prev ? { ...prev, active: idx } : prev))}
          onDismiss={() => setLinkSuggest(null)}
        />
      )}

      <div className="editor-footer">
        <div className="footer-left">
          <span>{t('editor.words')}: {wordCount}</span>
          <span className="footer-sep">|</span>
          <span>{t('editor.chars')}: {charCount.toLocaleString()}</span>
        </div>
        <div className="footer-right">
          <span style={{ marginRight: 12, fontSize: 12, color: isConnected ? '#52c41a' : '#ff4d4f' }}>
            {isConnected ? t('editor.syncConnected') : t('editor.syncDisconnected')}
          </span>
          <span className="save-status">
            <span className={`save-dot ${saveStatus}`} />
            {saveStatus === 'saved' ? t('editor.saved') : saveStatus === 'saving' ? t('editor.saving') : t('editor.unsaved')}
          </span>
        </div>
      </div>

      <input
        ref={importFileRef}
        type="file"
        style={{ display: 'none' }}
        onChange={async (e) => {
          if (isReadOnly) return;
          const file = e.target.files?.[0];
          if (!file || !editor) return;
          try {
            let result;
            if (file.name.endsWith('.md') || file.name.endsWith('.markdown')) {
              result = await importFromMarkdown(file);
            } else if (/\.docx$/i.test(file.name)) {
              result = await importFromWord(file);
            } else {
              message.error(t('import.invalidFile'));
              return;
            }
            setTitle(result.title);
            if (ydoc) {
              applyHtmlToYDoc(ydoc, result.content);
              ydoc.getMap<string>('meta').set('title', result.title);
            } else {
              editor.commands.setContent(result.content);
            }
            setSaveStatus('unsaved');
            debouncedSave();
            message.success(t('import.success'));
          } catch {
            message.error(t('import.error'));
          }
          e.target.value = '';
        }}
      />

      <ShareModal
        open={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        noteId={noteId || 0}
        noteAuthorId={note?.authorId || 0}
        myPermission={note?.myPermission}
      />

      <BacklinksPanel
        noteId={Number(noteId) || 0}
        open={backlinksOpen}
        onClose={() => setBacklinksOpen(false)}
      />

      <VersionHistoryModal
        open={versionModalOpen}
        onClose={() => setVersionModalOpen(false)}
        noteId={noteId || 0}
        myPermission={note?.myPermission}
        getCurrentContent={getCurrentHtml}
        getCurrentTitle={getCurrentTitle}
        onRestoreHtml={handleRestoreVersionHtml}
      />

      <Modal
        open={mathEdit !== null}
        title={t('editor.mathEditTitle')}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
        onOk={handleMathEditSave}
        onCancel={() => setMathEdit(null)}
        width={480}
        destroyOnHidden
      >
        <Input.TextArea
          rows={4}
          value={mathEdit?.latex ?? ''}
          placeholder={t('editor.mathLatexPlaceholder')}
          onChange={(e) => setMathEdit((prev) => (prev ? { ...prev, latex: e.target.value } : prev))}
        />
      </Modal>

      <AiWritingAssistant
        ref={aiWritingRef}
        editor={editor}
        noteId={isNew ? 0 : Number(noteId)}
        getCurrentHtml={getCurrentHtml}
        getCurrentTitle={getCurrentTitle}
        readOnly={isReadOnly}
      />
    </div>
  );
};

export default NoteEditorPage;
