import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Result, Spin } from 'antd';
import { CheckCircleFilled, CloseCircleFilled } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useVerifyEmailMutation } from '../store/api/authApi';
import './LoginPage.css';

/**
 * 邮箱验证落地页：激活邮件链接跳转至此，携带一次性令牌完成验证。
 */
const VerifyEmailPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [verifyEmail, { isLoading }] = useVerifyEmailMutation();
  const [status, setStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const [errorMessage, setErrorMessage] = useState('');
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    const token = searchParams.get('token');
    if (!token) {
      setStatus('error');
      setErrorMessage(t('verifyEmail.missingToken'));
      return;
    }
    verifyEmail({ token })
      .unwrap()
      .then(() => setStatus('success'))
      .catch((err: any) => {
        const msg = err?.data || err?.message || t('verifyEmail.invalidLink');
        setErrorMessage(typeof msg === 'string' ? msg : t('verifyEmail.invalidLink'));
        setStatus('error');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (status === 'verifying' || isLoading) {
    return (
      <div className="login-page">
        <div className="login-card" style={{ textAlign: 'center', padding: '48px 24px' }}>
          <Spin size="large" />
          <p className="login-subtitle" style={{ marginTop: 16 }}>{t('verifyEmail.verifying')}</p>
        </div>
      </div>
    );
  }

  if (status === 'success') {
    return (
      <div className="login-page">
        <div className="login-card">
          <Result
            status="success"
            icon={<CheckCircleFilled style={{ color: '#52c41a' }} />}
            title={t('verifyEmail.successTitle')}
            subTitle={t('verifyEmail.successSubtitle')}
            extra={
              <Button type="primary" onClick={() => navigate('/login')}>
                {t('verifyEmail.goLogin')}
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div className="login-page">
      <div className="login-card">
        <Result
          status="error"
          icon={<CloseCircleFilled style={{ color: '#ff4d4f' }} />}
          title={t('verifyEmail.failedTitle')}
          subTitle={errorMessage}
          extra={
            <>
              <Button type="primary" onClick={() => navigate('/login')}>
                {t('verifyEmail.goLogin')}
              </Button>
              <Button onClick={() => navigate('/register')}>{t('verifyEmail.backRegister')}</Button>
            </>
          }
        />
      </div>
    </div>
  );
};

export default VerifyEmailPage;
