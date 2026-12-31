import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Form, Input, Button, message } from 'antd';
import { MailOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useForgotPasswordMutation } from '../store/api/authApi';
import './LoginPage.css';

const ForgotPasswordPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [forgotPassword, { isLoading }] = useForgotPasswordMutation();
  const [submitted, setSubmitted] = React.useState(false);

  const onFinish = async (values: { email: string }) => {
    try {
      await forgotPassword(values).unwrap();
      setSubmitted(true);
    } catch (err: any) {
      const msg = err?.data || err?.message || t('forgot.error');
      message.error(typeof msg === 'string' ? msg : t('forgot.error'));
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
        <h1 className="login-title">{t('forgot.title')}</h1>
        <p className="login-subtitle">{t('forgot.subtitle')}</p>

        {submitted ? (
          <>
            <p className="forgot-success">{t('forgot.sentTip')}</p>
            <Button type="primary" block onClick={() => navigate('/login')}>
              {t('forgot.backToLogin')}
            </Button>
          </>
        ) : (
          <>
            <Form onFinish={onFinish} layout="vertical" size="large">
              <Form.Item
                name="email"
                rules={[{ required: true, type: 'email', message: t('login.emailRequired') }]}
              >
                <Input prefix={<MailOutlined />} placeholder={t('login.emailPlaceholder')} />
              </Form.Item>
              <Form.Item>
                <Button type="primary" htmlType="submit" block loading={isLoading}>
                  {t('forgot.send')}
                </Button>
              </Form.Item>
            </Form>
            <p className="login-signup">
              {t('register.hasAccount')} <a onClick={() => navigate('/login')}>{t('login.signIn')}</a>
            </p>
          </>
        )}
      </div>
    </div>
  );
};

export default ForgotPasswordPage;
