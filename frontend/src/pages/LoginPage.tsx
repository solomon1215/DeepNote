import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Form, Input, Button, Checkbox, Divider, Space, message } from 'antd';
import { LockOutlined, MailOutlined, GoogleOutlined, GithubOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useLoginMutation } from '../store/api/authApi';
import './LoginPage.css';

const LoginPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [login, { isLoading }] = useLoginMutation();

  const onFinish = async (values: { email: string; password: string }) => {
    try {
      const result = await login(values).unwrap();
      localStorage.setItem('notebook-token', result.token);
      localStorage.setItem('notebook-user', JSON.stringify(result.user));
      message.success(t('login.success'));
      navigate('/');
    } catch (err: any) {
      const msg = err?.data || err?.message || t('login.error');
      message.error(typeof msg === 'string' ? msg : t('login.error'));
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-logo">
          <svg width="48" height="48" viewBox="0 0 80 80" fill="none">
            <rect width="80" height="80" rx="16" fill="#1E3A5F"/>
            <path d="M52 16 L28 52 L32 56 L56 20 Z" fill="#FFF"/>
            <path d="M28 52 L24 64 L32 56 Z" fill="#FF6B35"/>
            <line x1="36" y1="44" x2="48" y2="24" stroke="#1E3A5F" stroke-width="2"/>
          </svg>
        </div>
        <h1 className="login-title">{t('login.title')}</h1>
        <p className="login-subtitle">{t('login.subtitle')}</p>

        <Form onFinish={onFinish} layout="vertical" size="large">
          <Form.Item name="email" rules={[{ required: true, type: 'email', message: t('login.emailRequired') }]}>
            <Input prefix={<MailOutlined />} placeholder={t('login.emailPlaceholder')} />
          </Form.Item>
          <Form.Item name="password" rules={[{ required: true, message: t('login.passwordRequired') }]}>
            <Input.Password prefix={<LockOutlined />} placeholder={t('login.passwordPlaceholder')} />
          </Form.Item>
          <div className="login-options">
            <Checkbox>{t('login.rememberMe')}</Checkbox>
            <a className="login-forgot" onClick={() => navigate('/forgot-password')}>{t('login.forgotPassword')}</a>
          </div>
          <Form.Item>
            <Button type="primary" htmlType="submit" block loading={isLoading}>
              {t('login.signIn')}
            </Button>
          </Form.Item>
        </Form>

        <Divider plain>{t('login.orContinueWith')}</Divider>

        <Space className="login-social" size="middle">
          <Button icon={<GoogleOutlined />} block />
          <Button icon={<GithubOutlined />} block />
        </Space>

        <p className="login-signup">
          {t('login.signUpPrompt')} <a onClick={() => navigate('/register')}>{t('login.signUp')}</a>
        </p>
      </div>
    </div>
  );
};

export default LoginPage;
