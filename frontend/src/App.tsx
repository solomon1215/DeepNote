import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import enUS from 'antd/locale/en_US';
import { useAppSelector } from './store';
import AppLayout from './components/layout/AppLayout';
import EditorLayout from './components/layout/EditorLayout';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import PageLoading from './components/layout/PageLoading';

// 路由级懒加载：登录/注册保持静态首屏可用，其余页面按需加载
const DashboardPage = React.lazy(() => import('./pages/DashboardPage'));
const NoteEditorPage = React.lazy(() => import('./pages/NoteEditorPage'));
const TemplateEditorPage = React.lazy(() => import('./pages/TemplateEditorPage'));
const SettingsPage = React.lazy(() => import('./pages/SettingsPage'));
const PublicSharePage = React.lazy(() => import('./pages/PublicSharePage'));
const ForgotPasswordPage = React.lazy(() => import('./pages/ForgotPasswordPage'));
const VerifyEmailPage = React.lazy(() => import('./pages/VerifyEmailPage'));
const ResetPasswordPage = React.lazy(() => import('./pages/ResetPasswordPage'));
const WritingStatsPage = React.lazy(() => import('./pages/WritingStatsPage'));

const AntdTheme = {
  token: {
    colorPrimary: '#1E3A5F',
    borderRadius: 8,
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  },
};

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const token = localStorage.getItem('notebook-token');
  if (!token) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

// 首页多个路由共用 DashboardPage，React Router 会复用组件实例；
// 用 pathname 作为 key 强制重挂载，配合 refetchOnMountOrArgChange 保证每次切换都重新请求该路由列表，避免缓存导致的数据不一致。
const DashboardRoute: React.FC = () => {
  const { pathname } = useLocation();
  return <DashboardPage key={pathname} />;
};

// 同一路由仅参数 id 变化时 React Router 会复用组件实例，
// 这里用 key 强制重挂载编辑器，避免上一篇的标题/标签/协同文档残留到下一篇。
const NoteEditorRoute: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  return <NoteEditorPage key={id} />;
};

const App: React.FC = () => {
  const language = useAppSelector((s) => s.app.language);

  return (
    <ConfigProvider theme={AntdTheme} locale={language === 'zh' ? zhCN : enUS}>
      <BrowserRouter>
        <React.Suspense fallback={<PageLoading />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            {/* 免登录密码重置流程 */}
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            {/* 免登录邮箱验证落地页 */}
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            {/* 免登录公开分享只读页（在 Layout 与鉴权之外） */}
            <Route path="/share/:token" element={<PublicSharePage />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<DashboardRoute />} />
              <Route path="favorites" element={<DashboardRoute />} />
              <Route path="collaborate" element={<DashboardRoute />} />
              <Route path="archive" element={<DashboardRoute />} />
              <Route path="trash" element={<DashboardRoute />} />
              <Route path="stats" element={<WritingStatsPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
            <Route
              path="/editor/:id"
              element={
                <ProtectedRoute>
                  <EditorLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<NoteEditorRoute />} />
            </Route>
            <Route
              path="/template-editor/:id"
              element={
                <ProtectedRoute>
                  <TemplateEditorPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </React.Suspense>
      </BrowserRouter>
    </ConfigProvider>
  );
};

export default App;
