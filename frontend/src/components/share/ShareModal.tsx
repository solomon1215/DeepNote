import React, { useState } from 'react';
import { Modal, Input, Button, Avatar, Spin, message, Select, Tag, Switch } from 'antd';
import { UserOutlined, DeleteOutlined, LinkOutlined, CopyOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import {
  useGetCollaboratorsQuery,
  useGetNoteQuery,
  useAddCollaboratorMutation,
  useUpdateCollaboratorPermissionMutation,
  useRemoveCollaboratorMutation,
  useUpdateShareSettingsMutation,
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
  VIEW: 'share.roleView',
  EDIT: 'share.roleEdit',
  ADMIN: 'share.roleAdmin',
};

export default function ShareModal({ open, onClose, noteId, noteAuthorId, myPermission }: ShareModalProps) {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [addRole, setAddRole] = useState<RoleValue>('EDIT');
  const { data: collaborators = [], isLoading } = useGetCollaboratorsQuery(noteId, { skip: !open || !noteId });
  const { data: sharedNote } = useGetNoteQuery(noteId, { skip: !open || !noteId });
  const [addCollaborator, { isLoading: adding }] = useAddCollaboratorMutation();
  const [updatePermission, { isLoading: updatingRole }] = useUpdateCollaboratorPermissionMutation();
  const [removeCollaborator] = useRemoveCollaboratorMutation();
  const [updateShareSettings, { isLoading: updatingShare }] = useUpdateShareSettingsMutation();

  const shareEnabled = sharedNote?.shareEnabled ?? false;
  const shareToken = sharedNote?.shareToken;
  const shareLink = shareEnabled && shareToken ? `${window.location.origin}/share/${shareToken}` : '';

  const handleShareToggle = async (enabled: boolean) => {
    try {
      await updateShareSettings({ id: noteId, enabled }).unwrap();
      message.success(enabled ? t('share.publicEnabled') : t('share.publicDisabled'));
    } catch {
      message.error(t('share.saveFailed'));
    }
  };

  const handleCopyShareLink = async () => {
    if (!shareLink) return;
    try {
      await navigator.clipboard.writeText(shareLink);
      message.success(t('share.linkCopied'));
    } catch {
      message.error(t('share.copyFailed'));
    }
  };

  const currentUser = JSON.parse(localStorage.getItem('notebook-user') || '{}');
  const isOwner = currentUser.id === noteAuthorId;
  const canManage = isOwner || myPermission === 'ADMIN';

  // 仅所有者可以授予 ADMIN；ADMIN 管理者只能授予 VIEW / EDIT
  const roleOptions = [
    { label: t('share.roleViewFull'), shortLabel: t('share.roleView'), value: 'VIEW' },
    { label: t('share.roleEditFull'), shortLabel: t('share.roleEdit'), value: 'EDIT' },
    { label: isOwner ? t('share.roleAdminOwner') : t('share.roleAdminNonOwner'), shortLabel: t('share.roleAdmin'), value: 'ADMIN', disabled: !isOwner },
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
      message.success(t('share.roleChanged', { role: t(ROLE_LABELS[role]) }));
    } catch (err: any) {
      const msg = err?.data;
      message.error(typeof msg === 'string' ? msg : t('share.permissionChangeFailed'));
    }
  };

  const handleRemove = async (userId: number) => {
    try {
      await removeCollaborator({ noteId, collaboratorId: userId }).unwrap();
      message.success(t('share.removeSuccess'));
    } catch (err: any) {
      const msg = err?.data;
      message.error(typeof msg === 'string' ? msg : t('share.removeFailed'));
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
            {t('share.myPermission')}<Tag color={myPermission === 'VIEW' ? 'default' : myPermission === 'ADMIN' ? 'gold' : 'blue'}>{t(myRoleLabel)}</Tag>
          </div>
        )}

        {canManage && (
          <div className="share-public-section">
            <div className="share-public-row">
              <div className="share-public-info">
                <span className="share-public-title"><LinkOutlined /> {t('share.publicLink')}</span>
                <span className="share-public-desc">{t('share.publicDesc')}</span>
              </div>
              <Switch checked={shareEnabled} loading={updatingShare} onChange={handleShareToggle} />
            </div>
            {shareEnabled && shareLink && (
              <div className="share-public-link-row">
                <Input readOnly value={shareLink} size="small" />
                <Button size="small" icon={<CopyOutlined />} onClick={handleCopyShareLink}>{t('share.copy')}</Button>
              </div>
            )}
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
          <div className="share-permission-hint">{t('share.ownerHint')}</div>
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
                      <Tag>{t(ROLE_LABELS[(user.permission || 'EDIT') as RoleValue])}</Tag>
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
