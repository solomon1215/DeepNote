import { useEffect, useRef, useCallback, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { message } from 'antd';
import { useGetNoteQuery, useUpdateNoteMutation, useCreateNoteMutation } from '../store/api/notesApi';
import { useNoteCollaboration } from '../hooks/useNoteCollaboration';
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
  const univerAPIRef = useRef<any>(null);
  const dataLoadedRef = useRef(false);

  const currentUser = JSON.parse(localStorage.getItem('notebook-user') || '{}');
  const currentUserId = currentUser.id || 0;
  const currentUsername = currentUser.username || 'User';

  const handleRemoteContentChange = useCallback((_content: string) => {
    // Spreadsheet real-time sync not supported yet
  }, []);

  const handleRemoteTitleChange = useCallback((remoteTitle: string) => {
    setTitle(remoteTitle);
  }, []);

  useNoteCollaboration({
    noteId: noteId || 0,
    userId: currentUserId,
    username: currentUsername,
    onRemoteContentChange: handleRemoteContentChange,
    onRemoteTitleChange: handleRemoteTitleChange,
  });

  useEffect(() => {
    if (!containerRef.current) return;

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
    univerAPI.createWorkbook({});

    return () => {
      univerAPI.dispose();
      univerAPIRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (dataLoadedRef.current) return;
    if (!univerAPIRef.current) return;
    if (isNew) { dataLoadedRef.current = true; return; }
    if (!note?.content) return;

    try {
      const raw = note.content.replace(/<[^>]+>/g, '').trim();
      const data = JSON.parse(raw);
      univerAPIRef.current.dispose();
      const { univerAPI } = createUniver({
        locale: LocaleType.ZH_CN,
        locales: {
          [LocaleType.ZH_CN]: mergeLocales(UniverPresetSheetsCoreZhCN),
        },
        presets: [
          UniverSheetsCorePreset({
            container: containerRef.current!,
          }),
        ],
      });
      univerAPIRef.current = univerAPI;
      univerAPI.createWorkbook(data);
    } catch {
      // keep empty workbook from first effect
    }
    dataLoadedRef.current = true;
  }, [note?.content, isNew]);

  useEffect(() => {
    if (note) {
      setTitle(note.title || '');
    }
  }, [note]);

  const save = useCallback(async () => {
    if (!univerAPIRef.current) return;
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

  return (
    <div className="spreadsheet-layout">
      <EditorTopbar
        title={title}
        onTitleChange={(v) => { setTitle(v); setSaveStatus('unsaved'); }}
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

      <div className="spreadsheet-container" ref={containerRef} />

      {noteId && (
        <ShareModal
          open={shareModalOpen}
          onClose={() => setShareModalOpen(false)}
          noteId={noteId}
          noteAuthorId={currentUserId}
        />
      )}
    </div>
  );
}
