import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Spin, Empty } from 'antd';
import { PlusOutlined, FileTextOutlined, SearchOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useGetNotesQuery, useSearchNotesQuery, useCreateNoteMutation } from '../../store/api/notesApi';
import { useEditorSave } from '../layout/EditorSaveContext';
import HighlightText from '../common/HighlightText';
import './EditorSidebar.css';

const COLORS = ['#1E3A5F', '#FF6B35', '#4CAF50', '#2196F3', '#9C27B0', '#E53E3E', '#00BCD4', '#FF9800'];

const formatTime = (dateStr: string) => {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return '';
  if (diffMin < 60) return `${diffMin}m`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) return '';
  return `${diffDay}d`;
};

const EditorSidebar: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const currentId = Number(id);
  const { requestSave } = useEditorSave();

  const { data: notesPage, isLoading } = useGetNotesQuery({ page: 1, size: 100 });
  const notes = useMemo(() => notesPage?.items ?? [], [notesPage]);
  const [createNote] = useCreateNoteMutation();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const { data: searchPage, isFetching: searching } = useSearchNotesQuery(
    { keyword: debouncedSearch, page: 1, size: 100 },
    { skip: debouncedSearch.length < 1 }
  );
  const searchResults = useMemo(() => searchPage?.items ?? [], [searchPage]);

  const isSearchMode = debouncedSearch.length > 0;
  const filteredNotes = useMemo(
    () => (isSearchMode ? searchResults : notes),
    [isSearchMode, searchResults, notes]
  );

  const handleNewNote = async () => {
    try {
      await requestSave();
      const note =       await createNote({ title: t('home.noTitleNote'), content: '' }).unwrap();
      navigate(`/editor/${note.id}`);
    } catch {
      // handled by RTK
    }
  };

  return (
    <aside className="editor-sidebar">
      <div className="editor-sidebar-header">
        <div className="editor-sidebar-search">
          <SearchOutlined />
          <input
            placeholder={t('editor.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <button className="editor-add-btn" title={t('home.newNote')} onClick={handleNewNote}>
          <PlusOutlined />
        </button>
      </div>
      <div className="editor-notes-list">
        {isLoading || (isSearchMode && searching) ? (
          <div style={{ padding: '24px', textAlign: 'center' }}><Spin size="small" /></div>
        ) : filteredNotes.length === 0 ? (
          <Empty description={t('home.noNotes') || '暂无笔记'} style={{ padding: '24px' }} image={Empty.PRESENTED_IMAGE_SIMPLE} />
        ) : (
          filteredNotes.map((note, idx) => (
            <div
              key={note.id}
              className={`editor-note-row ${currentId === note.id ? 'active' : ''}`}
              onClick={async () => {
                if (note.id !== currentId) {
                  await requestSave();
                }
                navigate(`/editor/${note.id}`);
              }}
            >
              <div className="editor-note-icon" style={{ color: COLORS[idx % COLORS.length] }}>
                <FileTextOutlined />
              </div>
              <div className="editor-note-info">
                <span className="editor-note-title">
                  <HighlightText text={note.title || t('home.noTitle')} keyword={isSearchMode ? debouncedSearch : ''} />
                </span>
                {isSearchMode && note.snippet ? (
                  <span className="editor-note-snippet">
                    <HighlightText text={note.snippet} keyword={debouncedSearch} />
                  </span>
                ) : (
                  <span className="editor-note-time">{formatTime(note.updatedAt)}</span>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
};

export default EditorSidebar;
