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
      message.success(t('login.success') || '登录成功');
      navigate('/');
    } catch (err: any) {
      const msg = err?.data || err?.message || t('login.error') || '登录失败';
      message.error(typeof msg === 'string' ? msg : '登录失败');
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-logo">
          <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
            <rect width="48" height="48" rx="12" fill="#1E3A5F" />
            <path d="M14 12h20v24H14V12z" fill="#FFF" />
            <path d="M18 18h12M18 24h12M18 30h8" stroke="#1E3A5F" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>
        <h1 className="login-title">{t('login.title')}</h1>
        <p className="login-subtitle">{t('login.subtitle')}</p>

        <Form onFinish={onFinish} layout="vertical" size="large">
          <Form.Item name="email" rules={[{ required: true, type: 'email', message: t('login.emailRequired') || '请输入邮箱' }]}>
            <Input prefix={<MailOutlined />} placeholder={t('login.emailPlaceholder')} />
          </Form.Item>
          <Form.Item name="password" rules={[{ required: true, message: t('login.passwordRequired') || '请输入密码' }]}>
            <Input.Password prefix={<LockOutlined />} placeholder={t('login.passwordPlaceholder')} />
          </Form.Item>
          <div className="login-options">
            <Checkbox>{t('login.rememberMe')}</Checkbox>
            <a className="login-forgot">{t('login.forgotPassword')}</a>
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
          {t('login.signUpPrompt')} <a>{t('login.signUp')}</a>
        </p>
      </div>
    </div>
  );
};

export default LoginPage;
