import i18n from '../../i18n';
import React, { useRef, useState } from 'react';
import { Tooltip, Space, message } from 'antd';
import {
  BoldOutlined,
  ItalicOutlined,
  UnderlineOutlined,
  StrikethroughOutlined,
  OrderedListOutlined,
  UnorderedListOutlined,
  CheckSquareOutlined,
  LinkOutlined,
  CodeOutlined,
  UndoOutlined,
  RedoOutlined,
  HighlightOutlined,
  PictureOutlined,
  LoadingOutlined,
  FunctionOutlined,
} from '@ant-design/icons';
import type { Editor } from '@tiptap/react';
import './EditorToolbar.css';

interface Props {
  editor: Editor;
  onUploadImage?: (file: File) => Promise<string>;
}

const ToolbarBtn = ({
  onClick,
  active,
  disabled,
  icon,
  title,
}: {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  icon: React.ReactNode;
  title: string;
}) => (
  <Tooltip title={title}>
    <button
      className={`toolbar-btn ${active ? 'active' : ''}`}
      onClick={onClick}
      disabled={disabled}
      type="button"
    >
      {icon}
    </button>
  </Tooltip>
);

const EditorToolbar: React.FC<Props> = ({ editor, onUploadImage }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const addLink = () => {
    const url = window.prompt('URL');
    if (url) {
      editor.chain().focus().setLink({ href: url }).run();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUploadImage || uploading) return;
    setUploading(true);
    try {
      const url = await onUploadImage(file);
      editor.chain().focus().setImage({ src: url, alt: file.name }).run();
    } catch (err: any) {
      message.error(err?.message || i18n.t('editor.imageUploadFailed'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="editor-toolbar">
      <Space size={2} wrap>
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleBold().run()}
          active={editor.isActive('bold')}
          icon={<BoldOutlined />}
          title="Bold"
        />
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleItalic().run()}
          active={editor.isActive('italic')}
          icon={<ItalicOutlined />}
          title="Italic"
        />
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleStrike().run()}
          active={editor.isActive('strike')}
          icon={<StrikethroughOutlined />}
          title="Strikethrough"
        />
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleHighlight().run()}
          active={editor.isActive('highlight')}
          icon={<HighlightOutlined />}
          title="Highlight"
        />

        <div className="toolbar-divider" />

        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          active={editor.isActive('heading', { level: 1 })}
          icon={<span style={{ fontWeight: 700, fontSize: 16 }}>H1</span>}
          title="Heading 1"
        />
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          active={editor.isActive('heading', { level: 2 })}
          icon={<span style={{ fontWeight: 700, fontSize: 14 }}>H2</span>}
          title="Heading 2"
        />
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          active={editor.isActive('heading', { level: 3 })}
          icon={<span style={{ fontWeight: 700, fontSize: 13 }}>H3</span>}
          title="Heading 3"
        />

        <div className="toolbar-divider" />

        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          active={editor.isActive('bulletList')}
          icon={<UnorderedListOutlined />}
          title="Bullet List"
        />
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          active={editor.isActive('orderedList')}
          icon={<OrderedListOutlined />}
          title="Ordered List"
        />
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleTaskList().run()}
          active={editor.isActive('taskList')}
          icon={<CheckSquareOutlined />}
          title="Task List"
        />

        <div className="toolbar-divider" />

        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          active={editor.isActive('codeBlock')}
          icon={<CodeOutlined />}
          title="Code Block"
        />
        <ToolbarBtn
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          active={editor.isActive('blockquote')}
          icon={<span style={{ fontWeight: 700, fontSize: 16 }}>{'"'}</span>}
          title="Quote"
        />
        <ToolbarBtn
          onClick={addLink}
          active={editor.isActive('link')}
          icon={<LinkOutlined />}
          title="Link"
        />
        <ToolbarBtn
          onClick={() =>
            editor
              .chain()
              .focus()
              .insertBlockMath({ latex: 'E=mc^2' })
              .run()
          }
          icon={<FunctionOutlined />}
          title={i18n.t('editor.insertMath')}
        />
        {onUploadImage && (
          <>
            <ToolbarBtn
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              icon={uploading ? <LoadingOutlined /> : <PictureOutlined />}
              title={i18n.t('editor.insertImageTip')}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
          </>
        )}

        <div className="toolbar-divider" />

        <ToolbarBtn
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!editor.can().undo()}
          icon={<UndoOutlined />}
          title="Undo"
        />
        <ToolbarBtn
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!editor.can().redo()}
          icon={<RedoOutlined />}
          title="Redo"
        />
      </Space>
    </div>
  );
};

export default EditorToolbar;
