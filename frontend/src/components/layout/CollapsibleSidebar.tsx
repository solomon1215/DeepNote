import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Input } from 'antd';
import {
  HomeOutlined,
  StarOutlined,
  TeamOutlined,
  InboxOutlined,
  SettingOutlined,
  SearchOutlined,
  PlusOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useAppDispatch, useAppSelector } from '../../store';
import { toggleSidebar } from '../../store/slices/appSlice';
import './CollapsibleSidebar.css';

const CollapsibleSidebar: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useAppDispatch();
  const expanded = useAppSelector((s) => s.app.sidebarExpanded);

  const navItems = [
    { key: '/', icon: <HomeOutlined />, label: '首页' },
    { key: '/favorites', icon: <StarOutlined />, label: '收藏' },
    { key: '/collaborate', icon: <TeamOutlined />, label: '协作' },
    { key: '/archive', icon: <InboxOutlined />, label: '归档' },
  ];

  const bottomItems = [
    { key: '/settings', icon: <SettingOutlined />, label: '设置' },
  ];

  return (
    <nav className={`sidebar-nav ${expanded ? 'expanded' : ''}`}>
      <div className="sidebar-brand">
        <svg width="32" height="32" viewBox="0 0 48 48" fill="none">
          <rect width="48" height="48" rx="12" fill="#1E3A5F" />
          <path d="M14 12h20v24H14V12z" fill="#FFF" />
          <path d="M18 18h12M18 24h12M18 30h8" stroke="#1E3A5F" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </div>

      <button className="sidebar-toggle" onClick={() => dispatch(toggleSidebar())}>
        {expanded ? <MenuFoldOutlined /> : <MenuUnfoldOutlined />}
      </button>

      {expanded && (
        <div className="sidebar-search">
          <SearchOutlined />
          <input placeholder="搜索笔记" />
        </div>
      )}

      <div className="sidebar-nav-items">
        {navItems.map((item) => (
          <button
            key={item.key}
            className={`sidebar-nav-item ${location.pathname === item.key ? 'active' : ''}`}
            onClick={() => navigate(item.key)}
            title={item.label}
          >
            {item.icon}
            <span className="sidebar-nav-label">{item.label}</span>
          </button>
        ))}
      </div>

      <div className="sidebar-bottom">
        {bottomItems.map((item) => (
          <button
            key={item.key}
            className={`sidebar-nav-item ${location.pathname === item.key ? 'active' : ''}`}
            onClick={() => navigate(item.key)}
            title={item.label}
          >
            {item.icon}
            <span className="sidebar-nav-label">{item.label}</span>
          </button>
        ))}
        <div className="sidebar-divider" />
        <button className="lang-toggle-btn" title="切换语言">
          {localStorage.getItem('notebook-lang') === 'zh' ? 'EN' : '中'}
        </button>
        <div className="sidebar-avatar">
          <img src="https://api.dicebear.com/7.x/avataaars/svg?seed=John" alt="User" />
        </div>
      </div>
    </nav>
  );
};

export default CollapsibleSidebar;
