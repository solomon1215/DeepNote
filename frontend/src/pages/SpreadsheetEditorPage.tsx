import { useEffect, useRef, useCallback, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button, message, Dropdown } from 'antd';
import { SaveOutlined, ShareAltOutlined, ExportOutlined, ArrowLeftOutlined } from '@ant-design/icons';
import { useGetNoteQuery, useUpdateNoteMutation, useCreateNoteMutation } from '../store/api/notesApi';
import { useNoteCollaboration } from '../hooks/useNoteCollaboration';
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

    if (note?.content) {
      try {
        const data = JSON.parse(note.content);
        univerAPI.createWorkbook(data);
      } catch {
        univerAPI.createWorkbook({});
      }
    } else {
      univerAPI.createWorkbook({});
    }

    return () => {
      univerAPI.dispose();
      univerAPIRef.current = null;
    };
  }, [note]);

  useEffect(() => {
    if (note) {
      setTitle(note.title || '');
    }
  }, [note]);

  const save = useCallback(async () => {
    if (!univerAPIRef.current) return;
    setSaveStatus('saving');

    const data = univerAPIRef.current.getAllValues();
    const content = JSON.stringify(data);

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
      <div className="spreadsheet-topbar">
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          onClick={() => navigate('/')}
        />
        <input
          className="spreadsheet-title-input"
          value={title}
          onChange={(e) => { setTitle(e.target.value); setSaveStatus('unsaved'); }}
          placeholder="无标题表格"
        />
        <div className="spreadsheet-topbar-right">
          <span className={`save-dot ${saveStatus}`} />
          <span className="save-text">
            {saveStatus === 'saved' ? '已保存' : saveStatus === 'saving' ? '保存中...' : '未保存'}
          </span>
          <Button icon={<ShareAltOutlined />} onClick={() => setShareModalOpen(true)}>
            分享
          </Button>
          <Dropdown
            menu={{
              items: [
                { key: 'md', label: 'Markdown', onClick: () => exportAsMarkdown(title || '无标题表格', '') },
                { key: 'html', label: 'HTML', onClick: () => exportAsHtml(title || '无标题表格', '') },
                { key: 'txt', label: '纯文本', onClick: () => exportAsPlainText(title || '无标题表格', '') },
              ],
            }}
            trigger={['click']}
          >
            <Button icon={<ExportOutlined />}>导出</Button>
          </Dropdown>
          <Button type="primary" icon={<SaveOutlined />} onClick={save} loading={saving}>
            保存
          </Button>
        </div>
      </div>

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
