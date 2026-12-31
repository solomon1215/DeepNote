import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Form, Input, Button, message } from 'antd';
import { LockOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useResetPasswordMutation } from '../store/api/authApi';
import './LoginPage.css';

const ResetPasswordPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [resetPassword, { isLoading }] = useResetPasswordMutation();

  const onFinish = async (values: { password: string }) => {
    try {
      await resetPassword({ token, newPassword: values.password }).unwrap();
      message.success(t('reset.success'));
      navigate('/login');
    } catch (err: any) {
      const msg = err?.data || err?.message || t('reset.error');
      message.error(typeof msg === 'string' ? msg : t('reset.error'));
    }
  };

  if (!token) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h1 className="login-title">{t('reset.title')}</h1>
          <p className="login-subtitle">{t('reset.invalidToken')}</p>
          <Button type="primary" block onClick={() => navigate('/forgot-password')}>
            {t('reset.requestAgain')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <h1 className="login-title">{t('reset.title')}</h1>
        <p className="login-subtitle">{t('reset.subtitle')}</p>

        <Form onFinish={onFinish} layout="vertical" size="large">
          <Form.Item
            name="password"
            rules={[
              { required: true, message: t('login.passwordRequired') },
              { min: 6, message: t('reset.passwordTooShort') },
            ]}
          >
            <Input.Password prefix={<LockOutlined />} placeholder={t('reset.newPasswordPlaceholder')} />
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
              {t('reset.submit')}
            </Button>
          </Form.Item>
        </Form>
      </div>
    </div>
  );
};

export default ResetPasswordPage;
