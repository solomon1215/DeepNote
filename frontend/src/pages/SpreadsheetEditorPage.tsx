import { useEffect, useRef, useCallback, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { message } from 'antd';
import { useGetNoteQuery, useUpdateNoteMutation, useCreateNoteMutation } from '../store/api/notesApi';
import { useYjsCollaboration } from '../collab/useYjsCollaboration';
import { attachUniverYjsAdapter, createWorkbookDataFromYjs } from '../collab/yjsSheet';
import { attachUniverSheetCursors } from '../collab/yjsSheetCursors';
import EditorTopbar from '../components/editor/EditorTopbar';
import ShareModal from '../components/share/ShareModal';
import { exportAsMarkdown, exportAsHtml, exportAsPlainText } from '../utils/exportUtils';
import { createUniver, LocaleType, mergeLocales } from '@univerjs/presets';
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import UniverPresetSheetsCoreZhCN from '@univerjs/preset-sheets-core/locales/zh-CN';
import '@univerjs/presets/lib/styles/preset-sheets-core.css';
import './SpreadsheetEditorPage.css';

export default function SpreadsheetEditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isNew = id === 'new';
  const noteId = isNew ? undefined : Number(id);

  const { data: note, isLoading: loadingNote } = useGetNoteQuery(noteId!, { skip: isNew || !noteId });
  const [createNote] = useCreateNoteMutation();
  const [updateNote, { isLoading: saving }] = useUpdateNoteMutation();

  const [title, setTitle] = useState('');
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved'>('saved');

  const containerRef = useRef<HTMLDivElement>(null);
  const cursorOverlayRef = useRef<HTMLDivElement>(null);
  const univerAPIRef = useRef<any>(null);

  const currentUser = JSON.parse(localStorage.getItem('notebook-user') || '{}');
  const currentUserId = currentUser.id || 0;
  const currentUsername = currentUser.username || 'User';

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
    noteId: noteId || 0,
    userId: currentUserId,
    username: currentUsername,
  });

  const isReadOnly = !isNew && (isCollabAuthenticated ? isCollabReadOnly : note?.myPermission === 'VIEW');
  const isReadOnlyRef = useRef(isReadOnly);
  isReadOnlyRef.current = isReadOnly;

  // 标题通过 Yjs 与富文本笔记一致地同步
  useEffect(() => {
    if (!ydoc || !note) return;
    const meta = ydoc.getMap<string>('meta');
    if (!meta.has('title') && note.title && !isReadOnlyRef.current) {
      ydoc.transact(() => meta.set('title', note.title || ''));
    }
    const syncTitle = () => setTitle(meta.get('title') || '');
    syncTitle();
    meta.observe(syncTitle);
    return () => meta.unobserve(syncTitle);
  }, [ydoc, note?.id]);

  useEffect(() => {
    if (!ydoc || !isSynced || !containerRef.current) return;
    if (!isNew && note === undefined) return;

    const getFallbackWorkbookData = () => {
      if (!note?.content) return {};
      try {
        const raw = note.content.replace(/<[^>]+>/g, '').trim();
        return JSON.parse(raw) || {};
      } catch {
        return {};
      }
    };

    const initData = createWorkbookDataFromYjs(ydoc, getFallbackWorkbookData);
    const { univerAPI } = createUniver({
      locale: LocaleType.ZH_CN,
      locales: {
        [LocaleType.ZH_CN]: mergeLocales(UniverPresetSheetsCoreZhCN),
      },
      presets: [
        UniverSheetsCorePreset({
          container: containerRef.current,
        }),
      ],
    });

    univerAPIRef.current = univerAPI;
    univerAPI.createWorkbook(initData);
    const detach = attachUniverYjsAdapter({
      ydoc,
      univerAPI,
      isReadOnly: () => isReadOnlyRef.current,
    });
    const detachCursors = attachUniverSheetCursors({
      ydoc,
      provider,
      univerAPI,
      overlay: cursorOverlayRef.current!,
      user: { userId: currentUserId, name: currentUsername, color },
    });

    return () => {
      detachCursors();
      detach();
      const workbook = univerAPI.getActiveWorkbook?.();
      if (workbook) univerAPI.disposeUnit?.(workbook.getId());
      univerAPIRef.current = null;
    };
  }, [ydoc, provider, isSynced, isNew, note?.id, currentUserId, currentUsername, color]);

  useEffect(() => {
    if (note) {
      setTitle(note.title || '');
    }
  }, [note]);

  const save = useCallback(async () => {
    if (isReadOnlyRef.current || !univerAPIRef.current) return;
    setSaveStatus('saving');

    const workbook = univerAPIRef.current.getActiveWorkbook();
    if (!workbook) return;
    const snapshot = workbook.getSnapshot();
    const content = JSON.stringify(snapshot);

    try {
      if (isNew || !noteId) {
        const created = await createNote({
          title: title || '无标题表格',
          noteType: 'spreadsheet',
          content,
          tags: [],
        }).unwrap();
        window.history.replaceState(null, '', `/editor/${created.id}`);
      } else {
        await updateNote({
          id: noteId,
          data: { title, content, noteType: 'spreadsheet', tags: note?.tags || [] },
        }).unwrap();
      }
      setSaveStatus('saved');
    } catch {
      setSaveStatus('unsaved');
      message.error('保存失败');
    }
  }, [title, isNew, noteId, createNote, updateNote, note]);

  const saveRef = useRef(save);
  saveRef.current = save;

  // 协同变更（本地或远端）后自动把派生 JSON 快照同步到 notes.content，供列表、搜索与 AI 读取
  useEffect(() => {
    if (!ydoc || !noteId || isReadOnly) return;
    const root = ydoc.getMap('sheet');
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void saveRef.current();
      }, 3000);
    };
    root.observeDeep(schedule);
    return () => {
      if (timer) clearTimeout(timer);
      root.unobserveDeep(schedule);
    };
  }, [ydoc, noteId, isReadOnly]);

  return (
    <div className="spreadsheet-layout">
      <EditorTopbar
        title={title}
        readOnly={isReadOnly}
        onTitleChange={(v) => {
          if (isReadOnly) return;
          setTitle(v);
          setSaveStatus('unsaved');
          if (ydoc) ydoc.getMap<string>('meta').set('title', v);
        }}
        saveStatus={saveStatus}
        saving={saving}
        onSave={save}
        onBack={() => navigate('/')}
        onShare={() => setShareModalOpen(true)}
        onExportMarkdown={() => exportAsMarkdown(title || '无标题表格', '')}
        onExportHtml={() => exportAsHtml(title || '无标题表格', '')}
        onExportPlainText={() => exportAsPlainText(title || '无标题表格', '')}
        titlePlaceholder="无标题表格"
      />

      <div className="spreadsheet-body">
        <div className="spreadsheet-container" ref={containerRef} />
        <div className="sheet-cursors-overlay" ref={cursorOverlayRef} />
        {noteId && (
          <div className="spreadsheet-collab-badge">
            <span className={`collab-dot ${isConnected ? 'online' : ''}`} />
            {isConnected ? `${onlineUsers.length} 人协作中` : '未连接'}
          </div>
        )}
        {isReadOnly && (
          <div style={{
            position: 'absolute',
            top: 52,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 30,
            background: '#fffbe6',
            color: '#ad6800',
            border: '1px solid #ffe58f',
            borderRadius: 6,
            padding: '4px 12px',
            fontSize: 12,
            pointerEvents: 'none',
            boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
          }}>
            🔒 只读模式：你当前不能修改此表格
          </div>
        )}
      </div>

      {noteId && (
        <ShareModal
          open={shareModalOpen}
          onClose={() => setShareModalOpen(false)}
          noteId={noteId}
          noteAuthorId={note?.authorId || 0}
          myPermission={note?.myPermission}
        />
      )}
    </div>
  );
}
