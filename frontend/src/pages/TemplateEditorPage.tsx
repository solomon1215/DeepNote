import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button, Spin, message } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Link from '@tiptap/extension-link';
import Highlight from '@tiptap/extension-highlight';
import Typography from '@tiptap/extension-typography';
import Image from '@tiptap/extension-image';
import { useTranslation } from 'react-i18next';
import { useGetTemplateQuery, useUpdateTemplateMutation, useCreateTemplateMutation } from '../store/api/templatesApi';
import EditorToolbar from '../components/editor/EditorToolbar';
import '../pages/NoteEditorPage.css';

const TemplateEditorPage: React.FC = () => {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isNew = id === 'new';

  const [title, setTitle] = useState('');
  const [createdId, setCreatedId] = useState<number | null>(null);
  const currentId = createdId || (isNew ? null : Number(id));

  const { data: template, isLoading: loadingTemplate } = useGetTemplateQuery(currentId!, { skip: !currentId });
  const [updateTemplate, { isLoading: updating }] = useUpdateTemplateMutation();
  const [createTemplate, { isLoading: creating }] = useCreateTemplateMutation();

  const editorRef = useRef<any>(null);
  const titleRef = useRef(title);
  titleRef.current = title;
  const loading = loadingTemplate && !isNew && !createdId;

  const save = useCallback(async () => {
    if (!editorRef.current) return;
    const html = editorRef.current.getHTML();
    try {
      if (!currentId) {
        const result = await createTemplate({
          name: titleRef.current || t('template.titlePlaceholder'),
          content: html,
          category: t('template.default'),
          icon: '📄',
        }).unwrap();
        setCreatedId(result.id);
        navigate(`/template-editor/${result.id}`, { replace: true });
        message.success(t('template.createSuccess'));
      } else {
        await updateTemplate({ id: currentId, data: { name: titleRef.current, content: html } }).unwrap();
        message.success(t('template.published'));
      }
    } catch {
      message.error(t('home.operationFailed'));
    }
  }, [currentId, createTemplate, updateTemplate, navigate]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Placeholder.configure({
        placeholder: t('template.contentPlaceholder'),
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Link.configure({ openOnClick: false }),
      Highlight,
      Typography,
      Image.configure({ inline: false, allowBase64: false }),
    ],
    content: '',
  });

  useEffect(() => {
    if (editor) {
      editorRef.current = editor;
    }
  }, [editor]);

  useEffect(() => {
    if (template && editor) {
      setTitle(template.name || '');
      const currentContent = editor.getHTML();
      if (currentContent !== template.content) {
        editor.commands.setContent(template.content || '');
      }
    }
  }, [template, editor]);

  const handleBack = async () => {
    await save();
    window.close();
  };

  if (loading) {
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
          onClick={handleBack}
          style={{ marginRight: 8 }}
        />
        <div className="tpl-breadcrumb">
          <span>John</span>
          <span>/</span>
          <span className="tpl-breadcrumb-name">{title || t('template.titlePlaceholder')}</span>
          <span className="tpl-badge">{t('template.editorTitle')}</span>
        </div>
        <div className="editor-topbar-right">
          <Button
            type="primary"
            onClick={save}
            loading={updating || creating}
          >
            {t('template.publish')}
          </Button>
        </div>
      </div>

      {editor && <EditorToolbar editor={editor} />}

      <div className="editor-content-wrapper">
        <div className="editor-content">
          <input
            className="editor-title-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('template.titlePlaceholder')}
          />
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
};

export default TemplateEditorPage;
