import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  SearchOutlined,
  FileTextOutlined,
  TableOutlined,
  HomeOutlined,
  StarOutlined,
  TeamOutlined,
  InboxOutlined,
  DeleteOutlined,
  BarChartOutlined,
  SettingOutlined,
  FileAddOutlined,
  PlusSquareOutlined,
  BgColorsOutlined,
  GlobalOutlined,
} from '@ant-design/icons';
import { useAppDispatch, useAppSelector } from '../../store';
import { setLanguage, setTheme } from '../../store/slices/appSlice';
import { useCreateNoteMutation, useSearchNotesQuery } from '../../store/api/notesApi';
import { matchCommand, stripHtml } from './commandUtils';
import './CommandPalette.css';

interface PaletteItem {
  key: string;
  kind: 'note' | 'command';
  icon: React.ReactNode;
  label: string;
  desc?: string;
  run: () => void;
}

const CommandPalette: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const theme = useAppSelector((s) => s.app.theme);
  const language = useAppSelector((s) => s.app.language);
  const [createNote] = useCreateNoteMutation();

  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [debounced, setDebounced] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // 全局快捷键 Ctrl+K / Cmd+K
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 打开时重置并聚焦
  useEffect(() => {
    if (open) {
      setKeyword('');
      setDebounced('');
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  // 关键词防抖
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(keyword.trim()), 250);
    return () => window.clearTimeout(id);
  }, [keyword]);

  const trimmed = keyword.trim();

  // 笔记检索（输入非空才请求）
  const { data: searchResult } = useSearchNotesQuery(
    { keyword: debounced, page: 1, size: 8 },
    { skip: !open || debounced.length === 0 }
  );

  const createAndOpen = useCallback(
    async (noteType: 'richtext' | 'spreadsheet', title: string) => {
      setOpen(false);
      try {
        const note = await createNote({ title, content: '', noteType }).unwrap();
        navigate(`/editor/${note.id}`);
      } catch {
        // 错误由 RTK Query 统一处理
      }
    },
    [createNote, navigate]
  );

  const commands: PaletteItem[] = useMemo(
    () => [
      { key: 'cmd-home', kind: 'command', icon: <HomeOutlined />, label: t('command.goHome'), run: () => navigate('/') },
      { key: 'cmd-favorites', kind: 'command', icon: <StarOutlined />, label: t('command.goFavorites'), run: () => navigate('/favorites') },
      { key: 'cmd-collaborate', kind: 'command', icon: <TeamOutlined />, label: t('command.goCollaborate'), run: () => navigate('/collaborate') },
      { key: 'cmd-archive', kind: 'command', icon: <InboxOutlined />, label: t('command.goArchive'), run: () => navigate('/archive') },
      { key: 'cmd-trash', kind: 'command', icon: <DeleteOutlined />, label: t('command.goTrash'), run: () => navigate('/trash') },
      { key: 'cmd-stats', kind: 'command', icon: <BarChartOutlined />, label: t('command.goStats'), run: () => navigate('/stats') },
      { key: 'cmd-settings', kind: 'command', icon: <SettingOutlined />, label: t('command.goSettings'), run: () => navigate('/settings') },
      { key: 'cmd-new-rich', kind: 'command', icon: <FileAddOutlined />, label: t('command.newRichNote'), run: () => createAndOpen('richtext', t('home.noTitleNote')) },
      { key: 'cmd-new-sheet', kind: 'command', icon: <PlusSquareOutlined />, label: t('command.newSheetNote'), run: () => createAndOpen('spreadsheet', t('editor.untitledSheet')) },
      {
        key: 'cmd-theme',
        kind: 'command',
        icon: <BgColorsOutlined />,
        label: t('command.toggleTheme'),
        desc: theme === 'dark' ? t('command.themeLight') : t('command.themeDark'),
        run: () => dispatch(setTheme(theme === 'dark' ? 'light' : 'dark')),
      },
      {
        key: 'cmd-lang',
        kind: 'command',
        icon: <GlobalOutlined />,
        label: language === 'zh' ? t('command.switchToEn') : t('command.switchToZh'),
        run: () => dispatch(setLanguage(language === 'zh' ? 'en' : 'zh')),
      },
    ],
    [t, navigate, createAndOpen, theme, dispatch, language]
  );

  const noteItems: PaletteItem[] = useMemo(() => {
    if (!trimmed || !searchResult?.items?.length) return [];
    return searchResult.items.map((n) => ({
      key: `note-${n.id}`,
      kind: 'note' as const,
      icon: n.noteType === 'spreadsheet' ? <TableOutlined /> : <FileTextOutlined />,
      label: n.title?.trim() || t('command.untitled'),
      desc: stripHtml(n.snippet),
      run: () => navigate(`/editor/${n.id}`),
    }));
  }, [trimmed, searchResult, navigate, t]);

  const filteredCommands = useMemo(() => {
    if (!trimmed) return commands;
    return commands.filter((c) => matchCommand(c.label, trimmed) || matchCommand(c.desc || '', trimmed));
  }, [commands, trimmed]);

  const items = useMemo(() => [...noteItems, ...filteredCommands], [noteItems, filteredCommands]);

  // 结果变化时重置选中项
  useEffect(() => {
    setActiveIndex(0);
  }, [keyword, items.length]);

  // 键盘导航
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, Math.max(items.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      const item = items[activeIndex];
      if (item) {
        setOpen(false);
        item.run();
      }
    }
  };

  // 选中项滚动到可视区
  useEffect(() => {
    const el = listRef.current?.querySelector('.command-item.active');
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex]);

  if (!open) return null;

  let renderedNotes = 0;
  let renderedCommands = 0;

  return (
    <div
      className="command-palette-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="command-palette" role="dialog" aria-modal="true" aria-label={t('command.title')}>
        <div className="command-input-wrap">
          <SearchOutlined className="command-input-icon" />
          <input
            ref={inputRef}
            className="command-input"
            type="text"
            placeholder={t('command.placeholder')}
            aria-label={t('command.title')}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onKeyDown={onKeyDown}
            autoComplete="off"
            spellCheck={false}
          />
          <kbd className="command-esc" onClick={() => setOpen(false)}>
            esc
          </kbd>
        </div>
        <div className="command-list" ref={listRef}>
          {items.map((item, idx) => {
            const showNoteHeader = item.kind === 'note' && renderedNotes === 0;
            const showCmdHeader = item.kind === 'command' && renderedCommands === 0 && (noteItems.length > 0 || trimmed);
            if (item.kind === 'note') renderedNotes += 1;
            else renderedCommands += 1;
            return (
              <React.Fragment key={item.key}>
                {showNoteHeader && <div className="command-group">{t('command.notesSection')}</div>}
                {showCmdHeader && <div className="command-group">{t('command.commandsSection')}</div>}
                <div
                  className={`command-item${idx === activeIndex ? ' active' : ''}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setOpen(false);
                    item.run();
                  }}
                >
                  <span className="command-item-icon">{item.icon}</span>
                  <span className="command-item-body">
                    <span className="command-item-label">{item.label}</span>
                    {item.desc && <span className="command-item-desc">{item.desc}</span>}
                  </span>
                </div>
              </React.Fragment>
            );
          })}
          {items.length === 0 && <div className="command-empty">{t('command.noResults')}</div>}
        </div>
        <div className="command-footer">
          <span>↑↓ {t('command.footerNavigate')}</span>
          <span>↵ {t('command.footerRun')}</span>
          <span>esc {t('command.footerClose')}</span>
        </div>
      </div>
    </div>
  );
};

export default CommandPalette;
