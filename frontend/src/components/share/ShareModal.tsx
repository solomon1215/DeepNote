import React, { useState } from 'react';
import { Modal, Input, Button, Avatar, Spin, message, Select, Tag } from 'antd';
import { UserOutlined, DeleteOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import {
  useGetCollaboratorsQuery,
  useAddCollaboratorMutation,
  useUpdateCollaboratorPermissionMutation,
  useRemoveCollaboratorMutation,
} from '../../store/api/notesApi';
import './ShareModal.css';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  noteId: number;
  noteAuthorId: number;
  myPermission?: string | null;
}

type RoleValue = 'VIEW' | 'EDIT' | 'ADMIN';

const ROLE_LABELS: Record<RoleValue, string> = {
  VIEW: '只读',
  EDIT: '可编辑',
  ADMIN: '管理员',
};

export default function ShareModal({ open, onClose, noteId, noteAuthorId, myPermission }: ShareModalProps) {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [addRole, setAddRole] = useState<RoleValue>('EDIT');
  const { data: collaborators = [], isLoading } = useGetCollaboratorsQuery(noteId, { skip: !open || !noteId });
  const [addCollaborator, { isLoading: adding }] = useAddCollaboratorMutation();
  const [updatePermission, { isLoading: updatingRole }] = useUpdateCollaboratorPermissionMutation();
  const [removeCollaborator] = useRemoveCollaboratorMutation();

  const currentUser = JSON.parse(localStorage.getItem('notebook-user') || '{}');
  const isOwner = currentUser.id === noteAuthorId;
  const canManage = isOwner || myPermission === 'ADMIN';

  // 仅所有者可以授予 ADMIN；ADMIN 管理者只能授予 VIEW / EDIT
  const roleOptions = [
    { label: '只读（仅查看）', shortLabel: '只读', value: 'VIEW' },
    { label: '可编辑', shortLabel: '可编辑', value: 'EDIT' },
    { label: isOwner ? '管理员（可管理协作者）' : '管理员（仅所有者可授予）', shortLabel: '管理员', value: 'ADMIN', disabled: !isOwner },
  ];

  const handleAdd = async () => {
    if (!email.trim() || !canManage) return;
    try {
      await addCollaborator({ noteId, email: email.trim(), permission: addRole }).unwrap();
      message.success(t('share.addSuccess'));
      setEmail('');
    } catch (err: any) {
      const msg = err?.data || t('share.addFailed');
      message.error(typeof msg === 'string' ? msg : t('share.addFailed'));
    }
  };

  const handleRoleChange = async (userId: number, role: RoleValue) => {
    try {
      await updatePermission({ noteId, collaboratorId: userId, permission: role }).unwrap();
      message.success(`已将对方权限改为「${ROLE_LABELS[role]}」，对方在线会话将自动重新鉴权`);
    } catch (err: any) {
      const msg = err?.data;
      message.error(typeof msg === 'string' ? msg : '权限修改失败');
    }
  };

  const handleRemove = async (userId: number) => {
    try {
      await removeCollaborator({ noteId, collaboratorId: userId }).unwrap();
      message.success(t('share.removeSuccess'));
    } catch (err: any) {
      const msg = err?.data;
      message.error(typeof msg === 'string' ? msg : '移除失败');
    }
  };

  const myRoleLabel = isOwner
    ? ROLE_LABELS.ADMIN
    : myPermission && ROLE_LABELS[myPermission as RoleValue]
      ? ROLE_LABELS[myPermission as RoleValue]
      : null;

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={520}
      centered
      destroyOnHidden
      title={t('share.title')}
    >
      <div className="share-modal-body">
        {myRoleLabel && !isOwner && (
          <div className="share-my-permission">
            你当前在该笔记中的权限：<Tag color={myPermission === 'VIEW' ? 'default' : myPermission === 'ADMIN' ? 'gold' : 'blue'}>{myRoleLabel}</Tag>
          </div>
        )}

        {canManage ? (
          <div className="share-add-section">
            <Input
              placeholder={t('share.emailPlaceholder')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onPressEnter={handleAdd}
            />
            <Select
              style={{ width: 124 }}
              value={addRole}
              onChange={(v) => setAddRole(v as RoleValue)}
              options={roleOptions}
              optionRender={(opt) => opt.data.label}
              labelRender={(p) => roleOptions.find(o => o.value === p.value)?.shortLabel ?? p.label}
              popupMatchSelectWidth={220}
            />
            <Button
              type="primary"
              onClick={handleAdd}
              loading={adding}
              disabled={!email.trim()}
            >
              {t('share.add')}
            </Button>
          </div>
        ) : (
          <div className="share-permission-hint">只有所有者或管理员可以添加、修改或移除协作者。</div>
        )}

        <div className="share-collaborators-list">
          {isLoading ? (
            <div className="share-loading"><Spin size="small" /></div>
          ) : collaborators.length === 0 ? (
            <div className="share-empty">{t('share.noCollaborators')}</div>
          ) : (
            collaborators.map((user) => (
              <div key={user.id} className="share-collaborator-item">
                <div className="share-collaborator-info">
                  <Avatar
                    size={32}
                    src={user.avatar || undefined}
                    icon={!user.avatar ? <UserOutlined /> : undefined}
                    style={{ backgroundColor: '#1e3a5f' }}
                  />
                  <div className="share-collaborator-text">
                    <span className="share-collaborator-name">{user.username}</span>
                    <span className="share-collaborator-email">{user.email}</span>
                  </div>
                </div>
                {user.id === noteAuthorId ? (
                  <span className="share-owner-badge">{t('share.owner')}</span>
                ) : (
                  <div className="share-collaborator-actions">
                    {canManage ? (
                      <Select
                        size="small"
                        style={{ width: 96 }}
                        value={(user.permission || 'EDIT') as RoleValue}
                        onChange={(v) => handleRoleChange(user.id, v as RoleValue)}
                        disabled={updatingRole || (!isOwner && user.permission === 'ADMIN')}
                        options={roleOptions}
                        optionRender={(opt) => opt.data.label}
                        labelRender={(p) => roleOptions.find(o => o.value === p.value)?.shortLabel ?? p.label}
                        popupMatchSelectWidth={200}
                      />
                    ) : (
                      <Tag>{ROLE_LABELS[(user.permission || 'EDIT') as RoleValue]}</Tag>
                    )}
                    {canManage && (isOwner || user.permission !== 'ADMIN') && (
                      <Button
                        type="text"
                        icon={<DeleteOutlined />}
                        danger
                        size="small"
                        onClick={() => handleRemove(user.id)}
                      />
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}
