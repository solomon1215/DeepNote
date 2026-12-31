import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Input, Spin, Popover, Button, message } from 'antd';
import {
  HomeOutlined,
  StarOutlined,
  BarChartOutlined,
  TeamOutlined,
  InboxOutlined,
  DeleteOutlined,
  SettingOutlined,
  SearchOutlined,
  PlusOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  FileTextOutlined,
  LogoutOutlined,
  UserOutlined,
  MailOutlined,
  BulbOutlined,
  BulbFilled,
  CameraOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useAppDispatch, useAppSelector } from '../../store';
import { toggleSidebar, setLanguage, setTheme } from '../../store/slices/appSlice';
import { useSearchNotesQuery } from '../../store/api/notesApi';
import { useUploadAvatarMutation, useRemoveAvatarMutation } from '../../store/api/authApi';
import HighlightText from '../common/HighlightText';
import NotificationBell from './NotificationBell';
import FolderTree from './FolderTree';
import './CollapsibleSidebar.css';

const CollapsibleSidebar: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useAppDispatch();
  const expanded = useAppSelector((s) => s.app.sidebarExpanded);
  const theme = useAppSelector((s) => s.app.theme);
  const user = JSON.parse(localStorage.getItem('notebook-user') || '{}');

  const [searchKeyword, setSearchKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [activeSearchIndex, setActiveSearchIndex] = useState(-1);
  const [avatar, setAvatar] = useState<string | null>(user.avatar ?? null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  const [uploadAvatar, { isLoading: uploadingAvatar }] = useUploadAvatarMutation();
  const [removeAvatarMutation, { isLoading: removingAvatar }] = useRemoveAvatarMutation();

  const persistUserAvatar = (url: string | null) => {
    try {
      const stored = JSON.parse(localStorage.getItem('notebook-user') || '{}');
      stored.avatar = url;
      localStorage.setItem('notebook-user', JSON.stringify(stored));
    } catch { /* 忽略解析失败 */ }
    setAvatar(url);
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpe?g|gif|webp)$/.test(file.type)) {
      message.error(t('avatar.badType'));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      message.error(t('avatar.tooLarge'));
      return;
    }
    try {
      const res = await uploadAvatar(file).unwrap();
      persistUserAvatar(res.avatar ?? null);
      message.success(t('avatar.changeSuccess'));
    } catch (err: any) {
      message.error(typeof err?.data === 'string' ? err.data : t('avatar.error'));
    }
  };

  const handleRemoveAvatar = async () => {
    try {
      await removeAvatarMutation().unwrap();
      persistUserAvatar(null);
      message.success(t('avatar.removeSuccess'));
    } catch (err: any) {
      message.error(typeof err?.data === 'string' ? err.data : t('avatar.error'));
    }
  };


  const { data: searchPage, isFetching: searching } = useSearchNotesQuery(
    { keyword: debouncedKeyword, page: 1, size: 8 },
    { skip: debouncedKeyword.length < 1 }
  );
  const visibleResults = useMemo(() => searchPage?.items.slice(0, 8) ?? [], [searchPage]);

  useEffect(() => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      const trimmed = searchKeyword.trim();
      setDebouncedKeyword(trimmed);
      setShowSearchResults(trimmed.length > 0);
      setActiveSearchIndex(-1);
    }, 300);
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, [searchKeyword]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setShowSearchResults(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearchSelect = (noteId: number) => {
    setShowSearchResults(false);
    setSearchKeyword('');
    setDebouncedKeyword('');
    setActiveSearchIndex(-1);
    navigate(`/editor/${noteId}`);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showSearchResults) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveSearchIndex((prev) => (visibleResults.length === 0 ? -1 : (prev + 1) % visibleResults.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveSearchIndex((prev) => (visibleResults.length === 0 ? -1 : (prev <= 0 ? visibleResults.length - 1 : prev - 1)));
    } else if (e.key === 'Enter') {
      const target = visibleResults[activeSearchIndex >= 0 ? activeSearchIndex : 0];
      if (target) {
        e.preventDefault();
        handleSearchSelect(target.id);
      }
    } else if (e.key === 'Escape') {
      setShowSearchResults(false);
    }
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const toggleLanguage = () => {
    const newLang = i18n.language === 'zh' ? 'en' : 'zh';
    i18n.changeLanguage(newLang);
    localStorage.setItem('notebook-lang', newLang);
    dispatch(setLanguage(newLang));
  };

  const toggleTheme = () => {
    const newTheme = theme === 'light' ? 'dark' : 'light';
    dispatch(setTheme(newTheme));
  };

  const handleLogout = () => {
    fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', keepalive: true }).catch(() => {});
    localStorage.removeItem('notebook-token');
    localStorage.removeItem('notebook-user');
    navigate('/login');
  };

  const avatarContent = (
    <div className="user-profile-popup">
      <div className="popup-user-name">
        <UserOutlined /> {user.username || 'User'}
      </div>
      <div className="popup-user-email">
        <MailOutlined /> {user.email || ''}
      </div>
      <div className="popup-divider" />
      <button className="popup-logout-btn" onClick={() => avatarInputRef.current?.click()} disabled={uploadingAvatar}>
        <CameraOutlined /> {t('avatar.change')}
      </button>
      {avatar && (
        <button className="popup-logout-btn" onClick={handleRemoveAvatar} disabled={removingAvatar}>
          <DeleteOutlined /> {t('avatar.remove')}
        </button>
      )}
      <button className="popup-logout-btn" onClick={handleLogout}>
        <LogoutOutlined /> {t('sidebar.logout')}
      </button>
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        style={{ display: 'none' }}
        onChange={handleAvatarFileChange}
      />
    </div>
  );

  const navItems = [
    { key: '/', icon: <HomeOutlined />, label: t('nav.home') },
    { key: '/favorites', icon: <StarOutlined />, label: t('nav.favorites') },
    { key: '/collaborate', icon: <TeamOutlined />, label: t('nav.collaborate') },
    { key: '/archive', icon: <InboxOutlined />, label: t('nav.archive') },
    { key: '/stats', icon: <BarChartOutlined />, label: t('nav.stats') },
    { key: '/trash', icon: <DeleteOutlined />, label: t('trash.title') },
  ];

  const bottomItems = [
    { key: '/settings', icon: <SettingOutlined />, label: t('nav.settings') },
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
        <div className="sidebar-search" ref={searchContainerRef}>
          <SearchOutlined />
          <input
            placeholder={t('sidebar.search')}
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            onFocus={() => searchKeyword.trim() && setShowSearchResults(true)}
            onKeyDown={handleSearchKeyDown}
          />
          {showSearchResults && (
            <div className="search-results-dropdown">
              {searching ? (
                <div className="search-results-loading"><Spin size="small" /></div>
              ) : visibleResults.length === 0 ? (
                <div className="search-results-empty">{t('sidebar.noResults')}</div>
              ) : (
                visibleResults.map((note, idx) => (
                  <div
                    key={note.id}
                    className={`search-result-item ${idx === activeSearchIndex ? 'active' : ''}`}
                    onClick={() => handleSearchSelect(note.id)}
                    onMouseEnter={() => setActiveSearchIndex(idx)}
                  >
                    <div className="search-result-main">
                      <FileTextOutlined style={{ color: '#718096', marginRight: 8, flexShrink: 0 }} />
                      <span className="search-result-title">
                        <HighlightText text={note.title || t('home.noTitle')} keyword={debouncedKeyword} />
                      </span>
                    </div>
                    {note.snippet && (
                      <div className="search-result-snippet">
                        <HighlightText text={note.snippet} keyword={debouncedKeyword} />
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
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

      {expanded && <FolderTree />}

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
        <div className="sidebar-actions-row">
          <button className="lang-toggle-btn" title={t('sidebar.switchLang')} onClick={toggleLanguage}>
            {i18n.language === 'zh' ? 'EN' : '中'}
          </button>
          <button className={`theme-toggle-btn ${theme}`} title={t('sidebar.switchTheme')} onClick={toggleTheme}>
            {theme === 'light' ? <BulbOutlined /> : <BulbFilled />}
          </button>
          <NotificationBell />
          <Popover content={avatarContent} trigger="hover" placement="topRight" overlayClassName="user-profile-overlay">
            <div className="sidebar-avatar">
              {avatar ? (
                <img src={avatar} alt={user.username || 'User'} />
              ) : (
                <div className="sidebar-avatar-placeholder">
                  {(user.username || 'U').charAt(0).toUpperCase()}
                </div>
              )}
            </div>
          </Popover>
        </div>
      </div>
    </nav>
  );
};

export default CollapsibleSidebar;
