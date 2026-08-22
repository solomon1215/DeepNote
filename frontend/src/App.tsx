import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import enUS from 'antd/locale/en_US';
import { useAppSelector } from './store';
import AppLayout from './components/layout/AppLayout';
import EditorLayout from './components/layout/EditorLayout';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import DashboardPage from './pages/DashboardPage';
import NoteEditorPage from './pages/NoteEditorPage';
import TemplateEditorPage from './pages/TemplateEditorPage';
import SettingsPage from './pages/SettingsPage';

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

const App: React.FC = () => {
  const language = useAppSelector((s) => s.app.language);

  return (
    <ConfigProvider theme={AntdTheme} locale={language === 'zh' ? zhCN : enUS}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="favorites" element={<DashboardPage />} />
            <Route path="collaborate" element={<DashboardPage />} />
            <Route path="archive" element={<DashboardPage />} />
            <Route path="trash" element={<DashboardPage />} />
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
            <Route index element={<NoteEditorPage />} />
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
      </BrowserRouter>
    </ConfigProvider>
  );
};

export default App;
