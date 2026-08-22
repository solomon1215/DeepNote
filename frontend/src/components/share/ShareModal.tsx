import React, { useState } from 'react';
import { Modal, Input, Button, Avatar, Spin, message } from 'antd';
import { UserOutlined, DeleteOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useGetCollaboratorsQuery, useAddCollaboratorMutation, useRemoveCollaboratorMutation } from '../../store/api/notesApi';
import './ShareModal.css';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  noteId: number;
  noteAuthorId: number;
}

const ShareModal: React.FC<ShareModalProps> = ({ open, onClose, noteId, noteAuthorId }) => {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const { data: collaborators = [], isLoading } = useGetCollaboratorsQuery(noteId, { skip: !open || !noteId });
  const [addCollaborator, { isLoading: adding }] = useAddCollaboratorMutation();
  const [removeCollaborator] = useRemoveCollaboratorMutation();

  const currentUser = JSON.parse(localStorage.getItem('notebook-user') || '{}');
  const isOwner = currentUser.id === noteAuthorId;

  const handleAdd = async () => {
    if (!email.trim()) return;
    try {
      await addCollaborator({ noteId, email: email.trim() }).unwrap();
      message.success(t('share.addSuccess'));
      setEmail('');
    } catch (err: any) {
      const msg = err?.data || t('share.addFailed');
      message.error(typeof msg === 'string' ? msg : t('share.addFailed'));
    }
  };

  const handleRemove = async (userId: number) => {
    try {
      await removeCollaborator({ noteId, collaboratorId: userId }).unwrap();
      message.success(t('share.removeSuccess'));
    } catch (err: any) {
      const msg = err?.data || t('share.removeSuccess');
      message.error(typeof msg === 'string' ? msg : t('share.removeSuccess'));
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={480}
      centered
      destroyOnClose
      title={t('share.title')}
    >
      <div className="share-modal-body">
        {isOwner && (
          <div className="share-add-section">
            <Input
              placeholder={t('share.emailPlaceholder')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onPressEnter={handleAdd}
              suffix={
                <Button
                  type="primary"
                  size="small"
                  onClick={handleAdd}
                  loading={adding}
                  disabled={!email.trim()}
                >
                  {t('share.add')}
                </Button>
              }
            />
          </div>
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
                {isOwner && user.id !== noteAuthorId && (
                  <Button
                    type="text"
                    icon={<DeleteOutlined />}
                    danger
                    size="small"
                    onClick={() => handleRemove(user.id)}
                  />
                )}
                {user.id === noteAuthorId && (
                  <span className="share-owner-badge">{t('share.owner')}</span>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
};

export default ShareModal;
