import React, { useMemo, useState } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { Modal, Input, Dropdown, message } from 'antd';
import {
  FolderOutlined,
  FolderOpenOutlined,
  PlusOutlined,
  MoreOutlined,
  EditOutlined,
  DeleteOutlined,
  FolderAddOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useGetFoldersQuery, useCreateFolderMutation, useRenameFolderMutation, useDeleteFolderMutation } from '../../store/api/foldersApi';
import type { Folder } from '../../store/api/foldersApi';
import './FolderTree.css';

interface TreeNode extends Folder {
  children: TreeNode[];
}

function buildTree(folders: Folder[]): TreeNode[] {
  const map = new Map<number, TreeNode>();
  folders.forEach((f) => map.set(f.id, { ...f, children: [] }));
  const roots: TreeNode[] = [];
  map.forEach((node) => {
    if (node.parentId != null && map.has(node.parentId)) {
      map.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  });
  const sortRec = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => a.name.localeCompare(b.name, 'zh'));
    nodes.forEach((n) => sortRec(n.children));
  };
  sortRec(roots);
  return roots;
}

const FolderTree: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeFolderId = Number(searchParams.get('folder')) || null;

  const { data: folders = [] } = useGetFoldersQuery();
  const [createFolder] = useCreateFolderMutation();
  const [renameFolder] = useRenameFolderMutation();
  const [deleteFolder, { isLoading: deleting }] = useDeleteFolderMutation();

  const tree = useMemo(() => buildTree(folders), [folders]);
  const folderNameById = useMemo(() => {
    const m = new Map<number, string>();
    folders.forEach((f) => m.set(f.id, f.name));
    return m;
  }, [folders]);

  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'rename'>('create');
  const [modalParentId, setModalParentId] = useState<number | null>(null);
  const [renameTarget, setRenameTarget] = useState<TreeNode | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const onDashboard = location.pathname === '/';
  const isFolderActive = (id: number) => onDashboard && activeFolderId === id;

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openCreate = (parentId: number | null) => {
    setModalMode('create');
    setModalParentId(parentId);
    setRenameTarget(null);
    setNameInput('');
    setModalOpen(true);
  };

  const openRename = (node: TreeNode) => {
    setModalMode('rename');
    setRenameTarget(node);
    setNameInput(node.name);
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    const name = nameInput.trim();
    if (!name) {
      message.warning(t('folder.nameRequired'));
      return;
    }
    setSubmitting(true);
    try {
      if (modalMode === 'create') {
        await createFolder({ name, parentId: modalParentId }).unwrap();
        if (modalParentId != null) {
          setExpandedIds((prev) => new Set(prev).add(modalParentId));
        }
        message.success(t('folder.createSuccess'));
      } else if (renameTarget) {
        await renameFolder({ id: renameTarget.id, name }).unwrap();
        message.success(t('folder.renameSuccess'));
      }
      setModalOpen(false);
    } catch (err: any) {
      message.error(typeof err?.data === 'string' ? err.data : t('folder.error'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = (node: TreeNode) => {
    Modal.confirm({
      title: t('folder.deleteTitle'),
      content: t('folder.deleteContent', { name: node.name }),
      okText: t('common.delete'),
      okButtonProps: { danger: true },
      cancelText: t('common.cancel'),
      onOk: async () => {
        try {
          await deleteFolder(node.id).unwrap();
          message.success(t('folder.deleteSuccess'));
          // 若删除的是当前选中的文件夹（或其祖先），回到全部笔记视图
          if (activeFolderId != null) {
            let cursor: number | null = activeFolderId;
            let inside = false;
            while (cursor != null) {
              if (cursor === node.id) { inside = true; break; }
              cursor = folderNameById.has(cursor) ? (folders.find((f) => f.id === cursor)?.parentId ?? null) : null;
            }
            if (inside || activeFolderId === node.id) {
              setSearchParams({}, { replace: true });
            }
          }
        } catch (err: any) {
          message.error(typeof err?.data === 'string' ? err.data : t('folder.error'));
        }
      },
    });
  };

  const renderNodes = (nodes: TreeNode[], depth: number) =>
    nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const expanded = expandedIds.has(node.id);
      return (
        <div key={node.id} className="folder-tree-node">
          <div
            className={`folder-tree-row ${isFolderActive(node.id) ? 'active' : ''}`}
            style={{ paddingLeft: 6 + depth * 14 }}
            onClick={() => navigate(`/?folder=${node.id}`)}
            title={node.name}
          >
            <span
              className={`folder-caret ${expanded ? 'open' : ''} ${hasChildren ? '' : 'hidden'}`}
              onClick={(e) => { e.stopPropagation(); toggleExpand(node.id); }}
            />
            {expanded && hasChildren ? <FolderOpenOutlined className="folder-icon" /> : <FolderOutlined className="folder-icon" />}
            <span className="folder-name">{node.name}</span>
            <Dropdown
              trigger={['click']}
              menu={{
                items: [
                  { key: 'sub', icon: <FolderAddOutlined />, label: t('folder.newSub'), onClick: () => openCreate(node.id) },
                  { key: 'rename', icon: <EditOutlined />, label: t('folder.rename'), onClick: () => openRename(node) },
                  { type: 'divider' },
                  { key: 'delete', icon: <DeleteOutlined />, danger: true, label: t('common.delete'), onClick: () => handleDelete(node) },
                ],
              }}
            >
              <span className="folder-more" onClick={(e) => e.stopPropagation()}>
                <MoreOutlined />
              </span>
            </Dropdown>
          </div>
          {expanded && hasChildren && renderNodes(node.children, depth + 1)}
        </div>
      );
    });

  return (
    <div className="folder-tree-section">
      <div className="folder-tree-header">
        <span className="folder-tree-title">{t('folder.title')}</span>
        <span className="folder-tree-add" title={t('folder.new')} onClick={() => openCreate(null)}>
          <PlusOutlined />
        </span>
      </div>
      {folders.length === 0 ? (
        <div className="folder-tree-empty" onClick={() => openCreate(null)}>
          {t('folder.empty')}
        </div>
      ) : (
        <div className="folder-tree-body">{renderNodes(tree, 0)}</div>
      )}

      <Modal
        title={modalMode === 'create' ? (modalParentId ? t('folder.newSub') : t('folder.new')) : t('folder.rename')}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => setModalOpen(false)}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
        confirmLoading={submitting || deleting}
        okButtonProps={{ disabled: !nameInput.trim() }}
        destroyOnClose
      >
        <Input
          value={nameInput}
          onChange={(e) => setNameInput(e.target.value)}
          placeholder={t('folder.namePlaceholder')}
          maxLength={100}
          onPressEnter={handleSubmit}
          autoFocus
        />
      </Modal>
    </div>
  );
};

export default FolderTree;
