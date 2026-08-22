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
        <svg width="32" height="32" viewBox="0 0 80 80" fill="none">
          <rect width="80" height="80" rx="16" fill="#1E3A5F"/>
          <path d="M52 16 L28 52 L32 56 L56 20 Z" fill="#FFF"/>
          <path d="M28 52 L24 64 L32 56 Z" fill="#FF6B35"/>
          <line x1="36" y1="44" x2="48" y2="24" stroke="#1E3A5F" stroke-width="2"/>
        </svg>
        <span className="sidebar-brand-name">DeepNote</span>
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
