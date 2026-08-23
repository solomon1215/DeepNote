import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button, Spin, message, Tag, Dropdown, Input } from 'antd';
import {
  ShareAltOutlined,
  SaveOutlined,
  ArrowLeftOutlined,
  PlusOutlined,
  CloseOutlined,
  ExportOutlined,
  ImportOutlined,
  FileMarkdownOutlined,
  Html5Outlined,
  FileTextOutlined,
} from '@ant-design/icons';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Link from '@tiptap/extension-link';
import Highlight from '@tiptap/extension-highlight';
import Typography from '@tiptap/extension-typography';
import CharacterCount from '@tiptap/extension-character-count';
import { useTranslation } from 'react-i18next';
import { useGetNoteQuery, useUpdateNoteMutation, useCreateNoteMutation } from '../store/api/notesApi';
import { useGetTagsQuery, useCreateTagMutation } from '../store/api/tagsApi';
import { useEditorSave } from '../components/layout/EditorSaveContext';
import EditorToolbar from '../components/editor/EditorToolbar';
import ShareModal from '../components/share/ShareModal';
import SpreadsheetEditorPage from './SpreadsheetEditorPage';
import { exportAsMarkdown, exportAsHtml, exportAsPlainText } from '../utils/exportUtils';
import { importFromMarkdown, importFromHtml } from '../utils/importUtils';
import { useNoteCollaboration } from '../hooks/useNoteCollaboration';
import './NoteEditorPage.css';

const TAG_COLORS = ['#1E3A5F', '#FF6B35', '#4CAF50', '#2196F3', '#9C27B0', '#E53E3E', '#00BCD4', '#FF9800'];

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
  const importFileRef = useRef<HTMLInputElement>(null);

  const currentUser = JSON.parse(localStorage.getItem('notebook-user') || '{}');
  const currentUserId = currentUser.id || 0;
  const currentUsername = currentUser.username || 'User';

  const handleRemoteContentChange = useCallback((content: string) => {
    if (editorRef.current) {
      editorRef.current.commands.setContent(content, false);
    }
  }, []);

  const handleRemoteTitleChange = useCallback((remoteTitle: string) => {
    setTitle(remoteTitle);
  }, []);

  const { broadcastContentChange, broadcastTitleChange, isConnected, onlineUsers } = useNoteCollaboration({
    noteId: noteId || 0,
    userId: currentUserId,
    username: currentUsername,
    onRemoteContentChange: handleRemoteContentChange,
    onRemoteTitleChange: handleRemoteTitleChange,
  });
  const broadcastRef = useRef(broadcastContentChange);
  broadcastRef.current = broadcastContentChange;
  const broadcastTitleRef = useRef(broadcastTitleChange);
  broadcastTitleRef.current = broadcastTitleChange;
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editorRef = useRef<any>(null);
  const titleRef = useRef(title);
  titleRef.current = title;
  const noteTagsRef = useRef(noteTags);
  noteTagsRef.current = noteTags;
  const noteIdRef = useRef(noteId);
  noteIdRef.current = noteId;
  const isNewRef = useRef(isNew);
  isNewRef.current = isNew;
  const { registerSave } = useEditorSave();

  const save = useCallback(async () => {
    const currentTitle = titleRef.current;
    const currentNoteId = noteIdRef.current;
    const currentIsNew = isNewRef.current;
    if (saving || !editorRef.current) return;
    setSaveStatus('saving');
    const html = editorRef.current.getHTML();
    const tagsData = noteTagsRef.current.map(t => ({ id: t.id, name: t.name, color: t.color }));
    try {
      if (currentIsNew || !currentNoteId) {
        const created = await createNote({ title: currentTitle, content: html, tags: tagsData }).unwrap();
        window.history.replaceState(null, '', `/editor/${created.id}`);
      } else {
        await updateNote({ id: currentNoteId, data: { title: currentTitle, content: html, tags: tagsData } }).unwrap();
      }
      setSaveStatus('saved');
    } catch {
      setSaveStatus('unsaved');
      message.error(t('editor.saveError') || '保存失败');
    }
  }, [saving, isNew, noteId, createNote, updateNote, t, noteTags]);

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

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Placeholder.configure({
        placeholder: t('editor.placeholder') || '开始输入...',
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Link.configure({ openOnClick: false }),
      Highlight,
      Typography,
      CharacterCount,
    ],
    content: '',
    onUpdate: () => {
      setSaveStatus('unsaved');
      debouncedSave();
      if (editorRef.current) {
        broadcastRef.current(editorRef.current.getHTML(), titleRef.current);
      }
    },
  });

  useEffect(() => {
    if (editor) {
      editorRef.current = editor;
    }
  }, [editor]);

  useEffect(() => {
    if (note && editor) {
      setTitle(note.title || '');
      setNoteTags(note.tags || []);
      const currentContent = editor.getHTML();
      if (currentContent !== note.content) {
        editor.commands.setContent(note.content || '');
      }
    }
  }, [note, editor]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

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
    return <SpreadsheetEditorPage />;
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
      <div className="editor-topbar">
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          onClick={async () => { await save(); navigate('/'); }}
          style={{ marginRight: 8 }}
        />
        <input
          className="editor-title-input"
          value={title}
          onChange={(e) => { setTitle(e.target.value); setSaveStatus('unsaved'); broadcastTitleRef.current(e.target.value); }}
          placeholder={t('editor.titlePlaceholder') || 'Untitled'}
        />
        <div className="editor-tags">
          {noteTags.map(tag => (
            <Tag
              key={tag.id}
              color={tag.color}
              closable
              onClose={() => removeTag(tag.id)}
              style={{ margin: '2px 4px' }}
            >
              {tag.name}
            </Tag>
          ))}
          {showTagInput ? (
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
        </div>
        <div className="editor-topbar-right">
          <div className="collab-status">
            <span className={`collab-dot ${isConnected ? 'online' : ''}`} />
            <span className="collab-text">
              {isConnected ? `${onlineUsers.length} 人协作中` : '未连接'}
            </span>
            <div className="collab-avatars">
              {onlineUsers.map((user, index) => (
                <img
                  key={user.userId}
                  src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${user.username}`}
                  alt={user.username}
                  className="collab-avatar-stacked"
                  title={user.username}
                  style={{ zIndex: onlineUsers.length - index }}
                />
              ))}
            </div>
          </div>
          <Dropdown
            menu={{
              items: [
                {
                  key: 'export-md',
                  icon: <FileMarkdownOutlined />,
                  label: t('export.markdown'),
                  onClick: () => editor && exportAsMarkdown(title || t('home.noTitle'), editor.getHTML()),
                },
                {
                  key: 'export-html',
                  icon: <Html5Outlined />,
                  label: t('export.html'),
                  onClick: () => editor && exportAsHtml(title || t('home.noTitle'), editor.getHTML()),
                },
                {
                  key: 'export-txt',
                  icon: <FileTextOutlined />,
                  label: t('export.plainText'),
                  onClick: () => editor && exportAsPlainText(title || t('home.noTitle'), editor.getHTML()),
                },
                { type: 'divider' },
                {
                  key: 'import-md',
                  icon: <ImportOutlined />,
                  label: t('import.markdown'),
                  onClick: () => {
                    const input = importFileRef.current;
                    if (input) {
                      input.accept = '.md,.markdown';
                      input.click();
                    }
                  },
                },
                {
                  key: 'import-html',
                  icon: <ImportOutlined />,
                  label: t('import.html'),
                  onClick: () => {
                    const input = importFileRef.current;
                    if (input) {
                      input.accept = '.html,.htm';
                      input.click();
                    }
                  },
                },
              ],
            }}
            trigger={['click']}
          >
            <Button icon={<ExportOutlined />}>{t('export.title')}</Button>
          </Dropdown>
          <Button icon={<ShareAltOutlined />} onClick={() => setShareModalOpen(true)}>{t('editor.share')}</Button>
          <Button
            type="primary"
            icon={<SaveOutlined />}
            onClick={save}
            loading={saving}
          >
            {t('editor.save')}
          </Button>
        </div>
      </div>

      {editor && <EditorToolbar editor={editor} />}

      <div className="editor-content-wrapper">
        <EditorContent editor={editor} className="editor-content" />
      </div>

      <div className="editor-footer">
        <div className="footer-left">
          <span>{t('editor.words')}: {wordCount}</span>
          <span className="footer-sep">|</span>
          <span>{t('editor.chars')}: {charCount.toLocaleString()}</span>
        </div>
        <div className="footer-right">
          <span style={{ marginRight: 12, fontSize: 12, color: isConnected ? '#52c41a' : '#ff4d4f' }}>
            {isConnected ? '🟢 实时同步已连接' : '🔴 实时同步未连接'}
          </span>
          <span className="save-status">
            <span className={`save-dot ${saveStatus}`} />
            {saveStatus === 'saved' ? t('editor.saved') : saveStatus === 'saving' ? t('editor.saving') : t('editor.unsaved') || '未保存'}
          </span>
        </div>
      </div>

      <input
        ref={importFileRef}
        type="file"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file || !editor) return;
          try {
            let result;
            if (file.name.endsWith('.md') || file.name.endsWith('.markdown')) {
              result = await importFromMarkdown(file);
            } else if (file.name.endsWith('.html') || file.name.endsWith('.htm')) {
              result = await importFromHtml(file);
            } else {
              message.error(t('import.invalidFile'));
              return;
            }
            setTitle(result.title);
            editor.commands.setContent(result.content);
            setSaveStatus('unsaved');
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
      />
    </div>
  );
};

export default NoteEditorPage;
