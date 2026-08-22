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
import { useGetTemplateQuery, useUpdateTemplateMutation, useCreateTemplateMutation } from '../store/api/templatesApi';
import EditorToolbar from '../components/editor/EditorToolbar';
import '../pages/NoteEditorPage.css';

const TemplateEditorPage: React.FC = () => {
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
          name: titleRef.current || '未命名模板',
          content: html,
          category: '默认',
          icon: '📄',
        }).unwrap();
        setCreatedId(result.id);
        navigate(`/template-editor/${result.id}`, { replace: true });
        message.success('模板创建成功');
      } else {
        await updateTemplate({ id: currentId, data: { name: titleRef.current, content: html } }).unwrap();
        message.success('模板已发布');
      }
    } catch {
      message.error('操作失败');
    }
  }, [currentId, createTemplate, updateTemplate, navigate]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Placeholder.configure({
        placeholder: '输入正文或输入 / 唤起更多',
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Link.configure({ openOnClick: false }),
      Highlight,
      Typography,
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
          <span className="tpl-breadcrumb-name">{title || '未命名模板'}</span>
          <span className="tpl-badge">模板</span>
        </div>
        <div className="editor-topbar-right">
          <Button
            type="primary"
            onClick={save}
            loading={updating || creating}
          >
            发布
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
            placeholder="未命名模板"
          />
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
};

export default TemplateEditorPage;
