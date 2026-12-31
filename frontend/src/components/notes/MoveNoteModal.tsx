import React, { useMemo, useState } from 'react';
import { Modal, Tree, message } from 'antd';
import { useTranslation } from 'react-i18next';
import { useMoveNoteToFolderMutation } from '../../store/api/notesApi';
import { useGetFoldersQuery, useCreateFolderMutation } from '../../store/api/foldersApi';
import type { Note } from '../../store/api/notesApi';
import type { Folder } from '../../store/api/foldersApi';

interface TreeNodeData {
  title: React.ReactNode;
  key: string;
  children?: TreeNodeData[];
}

/** 把扁平文件夹列表组装成 antd Tree 数据；parentKey 用于"新建子文件夹"快速入口 */
function toTreeData(folders: Folder[], t: (k: string) => string, onCreateAt: (parentId: number | null) => void): TreeNodeData[] {
  const map = new Map<number, TreeNodeData>();
  const roots: TreeNodeData[] = [];
  folders.forEach((f) => map.set(f.id, { title: f.name, key: String(f.id), children: [] }));
  folders.forEach((f) => {
    const node = map.get(f.id)!;
    const parent = f.parentId != null ? map.get(f.parentId) : null;
    if (parent) parent.children!.push(node);
    else roots.push(node);
  });
  const withAddBtn = (nodes: TreeNodeData[]): TreeNodeData[] =>
    nodes.map((n) => ({
      ...n,
      title: (
        <span className="mv-node-title">
          <span className="mv-node-name">{n.title}</span>
          {n.key !== '__root__' && (
            <span
              className="mv-node-add"
              onClick={(e) => {
                e.stopPropagation();
                onCreateAt(Number(n.key));
              }}
            >
              ＋
            </span>
          )}
        </span>
      ),
      children: n.children && n.children.length ? withAddBtn(n.children) : undefined,
    }));

  return [
    { title: t('folder.noFolder'), key: '__root__', children: withAddBtn(roots) },
  ];
}

const MoveNoteModal: React.FC<{
  open: boolean;
  note: Note | null;
  onClose: () => void;
}> = ({ open, note, onClose }) => {
  const { t } = useTranslation();
  const { data: folders = [] } = useGetFoldersQuery();
  const [createFolder] = useCreateFolderMutation();
  const [moveNote, { isLoading }] = useMoveNoteToFolderMutation();
  const [selectedKey, setSelectedKey] = useState<string>('__root__');
  const [inlineParent, setInlineParent] = useState<number | null>(null);
  const [inlineName, setInlineName] = useState('');

  const treeData = useMemo(() => toTreeData(folders, t, (parentId) => {
    setInlineParent(parentId);
    setInlineName('');
  }), [folders, t]);

  const handleCreateInline = async () => {
    const name = inlineName.trim();
    if (!name) return;
    try {
      await createFolder({ name, parentId: inlineParent }).unwrap();
      message.success(t('folder.createSuccess'));
      setInlineParent(null);
    } catch (err: any) {
      message.error(typeof err?.data === 'string' ? err.data : t('folder.error'));
    }
  };

  const handleOk = async () => {
    if (!note) return;
    const folderId = selectedKey === '__root__' ? null : Number(selectedKey);
    try {
      await moveNote({ id: note.id, folderId }).unwrap();
      message.success(t('folder.moveSuccess'));
      onClose();
    } catch (err: any) {
      message.error(typeof err?.data === 'string' ? err.data : t('folder.error'));
    }
  };

  return (
    <Modal
      title={t('folder.moveTitle')}
      open={open}
      onOk={handleOk}
      onCancel={onClose}
      okText={t('folder.moveConfirm')}
      cancelText={t('common.cancel')}
      confirmLoading={isLoading}
      width={380}
      destroyOnClose
    >
      <div className="mv-note-name">{note?.title || t('home.noTitle')}</div>
      <Tree
        treeData={treeData}
        defaultExpandAll
        selectable
        selectedKeys={[selectedKey]}
        onSelect={(keys) => keys[0] && setSelectedKey(String(keys[0]))}
        blockNode
      />
      {inlineParent !== null && (
        <div className="mv-inline-create">
          <input
            className="mv-inline-input"
            autoFocus
            value={inlineName}
            placeholder={t('folder.namePlaceholder')}
            onChange={(e) => setInlineName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleCreateInline()}
          />
          <button className="mv-inline-ok" onClick={handleCreateInline}>{t('common.save')}</button>
          <button className="mv-inline-cancel" onClick={() => setInlineParent(null)}>{t('common.cancel')}</button>
        </div>
      )}
    </Modal>
  );
};

export default MoveNoteModal;
