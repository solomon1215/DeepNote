import React, { useEffect, useState } from 'react';
import { Button, Input, Form, message, Tabs, Avatar, Spin } from 'antd';
import {
  UserOutlined,
  LockOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useGetProfileQuery, useUpdateProfileMutation, useChangePasswordMutation } from '../store/api/authApi';
import './SettingsPage.css';

const SettingsPage: React.FC = () => {
  const { t } = useTranslation();
  const { data: profile, isLoading: loadingProfile } = useGetProfileQuery();
  const [updateProfile, { isLoading: updatingProfile }] = useUpdateProfileMutation();
  const [changePassword, { isLoading: changingPassword }] = useChangePasswordMutation();

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [avatar, setAvatar] = useState('');

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    if (profile) {
      setUsername(profile.username || '');
      setEmail(profile.email || '');
      setAvatar(profile.avatar || '');
    }
  }, [profile]);

  const handleUpdateProfile = async () => {
    if (!username.trim() || !email.trim()) {
      message.error(t('settings.usernameEmailRequired'));
      return;
    }
    try {
      await updateProfile({ username, email, avatar: avatar || null }).unwrap();
      const updatedUser = { ...profile, username, email, avatar: avatar || null };
      localStorage.setItem('notebook-user', JSON.stringify(updatedUser));
      message.success(t('settings.profileUpdated'));
    } catch (err: any) {
      message.error(err?.data || t('settings.profileUpdateFailed'));
    }
  };

  const handleChangePassword = async () => {
    if (!oldPassword || !newPassword) {
      message.error(t('settings.fillPassword'));
      return;
    }
    if (newPassword !== confirmPassword) {
      message.error(t('settings.passwordMismatch'));
      return;
    }
    if (newPassword.length < 6) {
      message.error(t('settings.passwordTooShort'));
      return;
    }
    try {
      await changePassword({ oldPassword, newPassword }).unwrap();
      message.success(t('settings.passwordChanged'));
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      message.error(err?.data || t('settings.passwordChangeFailed'));
    }
  };

  if (loadingProfile) {
    return (
      <div className="settings-page">
        <div className="settings-loading"><Spin size="large" /></div>
      </div>
    );
  }

  const tabItems = [
    {
      key: 'profile',
      label: (
        <span><UserOutlined /> {t('settings.profile')}</span>
      ),
      children: (
        <div className="settings-form">
          <div className="settings-avatar-section">
            <Avatar
              size={80}
              src={avatar || undefined}
              icon={!avatar ? <UserOutlined /> : undefined}
              style={{ backgroundColor: '#1e3a5f' }}
            />
            <div className="settings-avatar-input">
              <label>{t('settings.avatarUrl')}</label>
              <Input
                value={avatar}
                onChange={(e) => setAvatar(e.target.value)}
                placeholder={t('settings.avatarPlaceholder')}
              />
            </div>
          </div>

          <Form layout="vertical">
            <Form.Item label={t('settings.username')}>
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t('settings.usernamePlaceholder')}
              />
            </Form.Item>
            <Form.Item label={t('settings.email')}>
              <Input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('settings.emailPlaceholder')}
                type="email"
              />
            </Form.Item>
            <Form.Item>
              <Button
                type="primary"
                icon={<SaveOutlined />}
                onClick={handleUpdateProfile}
                loading={updatingProfile}
              >
                {t('settings.save')}
              </Button>
            </Form.Item>
          </Form>
        </div>
      ),
    },
    {
      key: 'password',
      label: (
        <span><LockOutlined /> {t('settings.password')}</span>
      ),
      children: (
        <div className="settings-form">
          <Form layout="vertical">
            <Form.Item label={t('settings.currentPassword')}>
              <Input.Password
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                placeholder={t('settings.currentPasswordPlaceholder')}
              />
            </Form.Item>
            <Form.Item label={t('settings.newPassword')}>
              <Input.Password
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={t('settings.newPasswordPlaceholder')}
              />
            </Form.Item>
            <Form.Item label={t('settings.confirmPassword')}>
              <Input.Password
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t('settings.confirmPasswordPlaceholder')}
              />
            </Form.Item>
            <Form.Item>
              <Button
                type="primary"
                icon={<LockOutlined />}
                onClick={handleChangePassword}
                loading={changingPassword}
              >
                {t('settings.changePassword')}
              </Button>
            </Form.Item>
          </Form>
        </div>
      ),
    },
  ];

  return (
    <div className="settings-page">
      <div className="settings-header">
        <h1>{t('settings.title')}</h1>
        <p>{t('settings.subtitle')}</p>
      </div>
      <div className="settings-content">
        <Tabs items={tabItems} defaultActiveKey="profile" />
      </div>
    </div>
  );
};

export default SettingsPage;
