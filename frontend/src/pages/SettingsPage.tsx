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
      message.error('用户名和邮箱不能为空');
      return;
    }
    try {
      await updateProfile({ username, email, avatar: avatar || null }).unwrap();
      const updatedUser = { ...profile, username, email, avatar: avatar || null };
      localStorage.setItem('notebook-user', JSON.stringify(updatedUser));
      message.success('资料更新成功');
    } catch (err: any) {
      message.error(err?.data || '更新失败');
    }
  };

  const handleChangePassword = async () => {
    if (!oldPassword || !newPassword) {
      message.error('请填写完整密码信息');
      return;
    }
    if (newPassword !== confirmPassword) {
      message.error('两次输入的密码不一致');
      return;
    }
    if (newPassword.length < 6) {
      message.error('密码长度不能小于6位');
      return;
    }
    try {
      await changePassword({ oldPassword, newPassword }).unwrap();
      message.success('密码修改成功');
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      message.error(err?.data || '修改失败');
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
        <span><UserOutlined /> 个人资料</span>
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
              <label>头像 URL</label>
              <Input
                value={avatar}
                onChange={(e) => setAvatar(e.target.value)}
                placeholder="输入头像图片链接（可选）"
              />
            </div>
          </div>

          <Form layout="vertical">
            <Form.Item label="用户名">
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="输入用户名"
              />
            </Form.Item>
            <Form.Item label="邮箱">
              <Input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="输入邮箱"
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
                保存修改
              </Button>
            </Form.Item>
          </Form>
        </div>
      ),
    },
    {
      key: 'password',
      label: (
        <span><LockOutlined /> 修改密码</span>
      ),
      children: (
        <div className="settings-form">
          <Form layout="vertical">
            <Form.Item label="当前密码">
              <Input.Password
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                placeholder="输入当前密码"
              />
            </Form.Item>
            <Form.Item label="新密码">
              <Input.Password
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="输入新密码（至少6位）"
              />
            </Form.Item>
            <Form.Item label="确认新密码">
              <Input.Password
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="再次输入新密码"
              />
            </Form.Item>
            <Form.Item>
              <Button
                type="primary"
                icon={<LockOutlined />}
                onClick={handleChangePassword}
                loading={changingPassword}
              >
                修改密码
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
        <h1>设置</h1>
        <p>管理你的账号和个人资料</p>
      </div>
      <div className="settings-content">
        <Tabs items={tabItems} defaultActiveKey="profile" />
      </div>
    </div>
  );
};

export default SettingsPage;
