import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Form, Input, Button, message, Result } from 'antd';
import { LockOutlined, MailOutlined, UserOutlined, SendOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useRegisterMutation, useResendVerificationMutation } from '../store/api/authApi';
import './LoginPage.css';

const RegisterPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [register, { isLoading }] = useRegisterMutation();
  const [resendVerification, { isLoading: resending }] = useResendVerificationMutation();
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);

  const onFinish = async (values: { username: string; email: string; password: string }) => {
    try {
      const result = await register(values).unwrap();
      // 注册不再直接登录：引导用户查收验证邮件
      if (result.emailSent) {
        message.success(t('register.success'));
      } else {
        message.warning(t('register.emailSendFailed'));
      }
      setPendingEmail(result.email);
    } catch (err: any) {
      const msg = err?.data || err?.message || t('register.error');
      message.error(typeof msg === 'string' ? msg : t('register.error'));
    }
  };

  const handleResend = async () => {
    if (!pendingEmail) return;
    try {
      await resendVerification({ email: pendingEmail }).unwrap();
      message.success(t('verifyEmail.resendSent'));
    } catch (err: any) {
      const msg = err?.data || err?.message || t('verifyEmail.resendFailed');
      message.error(typeof msg === 'string' ? msg : t('verifyEmail.resendFailed'));
    }
  };

  if (pendingEmail) {
    return (
      <div className="login-page">
        <div className="login-card">
          <Result
            status="success"
            title={t('verifyEmail.sentTitle')}
            subTitle={t('verifyEmail.sentSubtitle', { email: pendingEmail })}
            extra={
              <>
                <Button type="primary" icon={<SendOutlined />} loading={resending} onClick={handleResend}>
                  {t('verifyEmail.resend')}
                </Button>
                <Button onClick={() => navigate('/login')}>{t('verifyEmail.goLogin')}</Button>
              </>
            }
          />
          <p className="login-signup">
            {t('verifyEmail.sentHint')}
          </p>
        </div>
      </div>
    );
  }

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
        <h1 className="login-title">{t('register.title')}</h1>
        <p className="login-subtitle">{t('register.subtitle')}</p>

        <Form onFinish={onFinish} layout="vertical" size="large">
          <Form.Item
            name="username"
            rules={[{ required: true, message: t('register.usernameRequired') }]}
          >
            <Input prefix={<UserOutlined />} placeholder={t('register.usernamePlaceholder')} />
          </Form.Item>
          <Form.Item
            name="email"
            rules={[{ required: true, type: 'email', message: t('register.emailRequired') }]}
          >
            <Input prefix={<MailOutlined />} placeholder={t('register.emailPlaceholder')} />
          </Form.Item>
          <Form.Item
            name="password"
            rules={[{ required: true, message: t('register.passwordRequired') }]}
          >
            <Input.Password prefix={<LockOutlined />} placeholder={t('register.passwordPlaceholder')} />
          </Form.Item>
          <Form.Item
            name="confirmPassword"
            dependencies={['password']}
            rules={[
              { required: true, message: t('register.confirmPasswordRequired') },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value || getFieldValue('password') === value) {
                    return Promise.resolve();
                  }
                  return Promise.reject(new Error(t('register.passwordMismatch')));
                },
              }),
            ]}
          >
            <Input.Password prefix={<LockOutlined />} placeholder={t('register.confirmPasswordPlaceholder')} />
          </Form.Item>
          <Form.Item>
            <Button type="primary" htmlType="submit" block loading={isLoading}>
              {t('register.signUp')}
            </Button>
          </Form.Item>
        </Form>

        <p className="login-signup">
          {t('register.hasAccount')} <a onClick={() => navigate('/login')}>{t('register.signIn')}</a>
        </p>
      </div>
    </div>
  );
};

export default RegisterPage;
