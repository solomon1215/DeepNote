import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button, Spin, message } from 'antd';
import {
  ShareAltOutlined,
  SaveOutlined,
  ArrowLeftOutlined,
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
import { useEditorSave } from '../components/layout/EditorSaveContext';
import EditorToolbar from '../components/editor/EditorToolbar';
import './NoteEditorPage.css';

const NoteEditorPage: React.FC = () => {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isNew = id === 'new';
  const noteId = isNew ? undefined : Number(id);

  const { data: note, isLoading: loadingNote, refetch: refetchNote } = useGetNoteQuery(noteId!, { skip: isNew || !noteId, refetchOnMountOrArgChange: true });
  const [createNote] = useCreateNoteMutation();
  const [updateNote, { isLoading: saving }] = useUpdateNoteMutation();

  const [title, setTitle] = useState('');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved'>('saved');
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editorRef = useRef<any>(null);
  const titleRef = useRef(title);
  titleRef.current = title;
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
    try {
      if (currentIsNew || !currentNoteId) {
        const created = await createNote({ title: currentTitle, content: html }).unwrap();
        window.history.replaceState(null, '', `/editor/${created.id}`);
      } else {
        await updateNote({ id: currentNoteId, data: { title: currentTitle, content: html } }).unwrap();
      }
      setSaveStatus('saved');
    } catch {
      setSaveStatus('unsaved');
      message.error(t('editor.saveError') || '保存失败');
    }
  }, [saving, isNew, noteId, createNote, updateNote, t]);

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

  const wordCount = editor ? editor.storage.characterCount?.words?.() ?? 0 : 0;
  const charCount = editor ? editor.storage.characterCount?.characters?.() ?? 0 : 0;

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
          onChange={(e) => { setTitle(e.target.value); setSaveStatus('unsaved'); }}
          placeholder={t('editor.titlePlaceholder') || 'Untitled'}
        />
        <div className="editor-topbar-right">
          <Button icon={<ShareAltOutlined />}>{t('editor.share')}</Button>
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
          <span className="save-status">
            <span className={`save-dot ${saveStatus}`} />
            {saveStatus === 'saved' ? t('editor.saved') : saveStatus === 'saving' ? t('editor.saving') : t('editor.unsaved') || '未保存'}
          </span>
        </div>
      </div>
    </div>
  );
};

export default NoteEditorPage;
