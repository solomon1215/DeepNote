import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Button, Tag, Spin, Empty, Dropdown, Modal, message, Pagination } from 'antd';
import {
  FileAddOutlined,
  AppstoreOutlined,
  RobotOutlined,
  FileTextOutlined,
  PlusOutlined,
  MoreOutlined,
  StarOutlined,
  StarFilled,
  PushpinOutlined,
  PushpinFilled,
  DeleteOutlined,
  ExclamationCircleOutlined,
  InboxOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useGetNotesQuery, useGetFavoriteNotesQuery, useGetCollaboratedNotesQuery, useGetArchivedNotesQuery, useGetTrashNotesQuery, useCreateNoteMutation, useDeleteNoteMutation, useToggleFavoriteMutation, useTogglePinnedMutation, useToggleArchiveMutation, useRestoreNoteMutation, usePermanentDeleteNoteMutation } from '../store/api/notesApi';
import TemplateDrawer from '../components/templates/TemplateDrawer';
import { onIdle, prefetchNoteEditor, prefetchSpreadsheetEditor } from '../utils/prefetchModules';
import './DashboardPage.css';

const TAG_COLORS = ['#1E3A5F', '#FF6B35', '#4CAF50', '#2196F3', '#9C27B0', '#E53E3E', '#00BCD4', '#FF9800'];
const PAGE_SIZE = 20;

const DashboardPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [filter, setFilter] = React.useState('edited');
  const [templateDrawerOpen, setTemplateDrawerOpen] = React.useState(false);
  const currentUserId = JSON.parse(localStorage.getItem('notebook-user') || '{}').id;

  const isFavoritesPage = location.pathname === '/favorites';
  const isCollaboratePage = location.pathname === '/collaborate';
  const isArchivePage = location.pathname === '/archive';
  const isTrashPage = location.pathname === '/trash';

  const skipAll = isFavoritesPage || isCollaboratePage || isArchivePage || isTrashPage;
  const [page, setPage] = React.useState(1);
  // 每次切换路由重新挂载，强制重新请求当前列表，避免 RTK Query 缓存导致数据不一致
  const queryOptions = { refetchOnMountOrArgChange: true };
  const activeSort: 'updated' | 'created' = filter === 'all' ? 'created' : 'updated';
  const { data: allNotesPage, isLoading: loadingAll } = useGetNotesQuery(
    { page, size: PAGE_SIZE, sort: activeSort },
    { ...queryOptions, skip: skipAll }
  );
  const { data: favoritePage, isLoading: loadingFav } = useGetFavoriteNotesQuery(
    { page, size: PAGE_SIZE },
    { ...queryOptions, skip: !isFavoritesPage && filter !== 'favorites' }
  );
  const { data: collabPage, isLoading: loadingCollab } = useGetCollaboratedNotesQuery({ page, size: PAGE_SIZE }, { ...queryOptions, skip: !isCollaboratePage });
  const { data: archivePage, isLoading: loadingArchive } = useGetArchivedNotesQuery({ page, size: PAGE_SIZE }, { ...queryOptions, skip: !isArchivePage });
  const { data: trashPage, isLoading: loadingTrash } = useGetTrashNotesQuery({ page, size: PAGE_SIZE }, { ...queryOptions, skip: !isTrashPage });

  const activePageData = isFavoritesPage ? favoritePage
    : isCollaboratePage ? collabPage
    : isArchivePage ? archivePage
    : isTrashPage ? trashPage
    : filter === 'favorites' ? favoritePage
    : allNotesPage;
  const notes = activePageData?.items ?? [];
  const notesTotal = activePageData?.total ?? 0;
  const isLoading = isFavoritesPage ? loadingFav
    : isCollaboratePage ? loadingCollab
    : isArchivePage ? loadingArchive
    : isTrashPage ? loadingTrash
    : filter === 'favorites' ? loadingFav
    : loadingAll;

  React.useEffect(() => {
    if (activePageData && activePageData.items.length === 0 && page > 1) {
      setPage(page - 1);
    }
  }, [activePageData, page]);

  // 首屏渲染后空闲预热编辑器 chunk（表格编辑器约 1.5MB gzip，提前加载可让打开表格秒开）
  React.useEffect(() => {
    const cancel = onIdle(() => {
      prefetchSpreadsheetEditor();
      prefetchNoteEditor();
    }, 4000);
    return cancel;
  }, []);

  const [createNote] = useCreateNoteMutation();
  const [deleteNote] = useDeleteNoteMutation();
  const [toggleFavorite] = useToggleFavoriteMutation();
  const [togglePinned] = useTogglePinnedMutation();
  const [toggleArchive] = useToggleArchiveMutation();
  const [restoreNote] = useRestoreNoteMutation();
  const [permanentDeleteNote] = usePermanentDeleteNoteMutation();

  const quickActions = [
    {
      icon: <FileAddOutlined />,
      title: t('home.newNote'),
      desc: t('home.newNoteDesc'),
      bg: 'rgba(30,58,95,0.1)',
      color: '#1E3A5F',
      onClick: async () => {
        try {
          const note = await createNote({ title: t('home.noTitleNote'), content: '', noteType: 'richtext' }).unwrap();
          navigate(`/editor/${note.id}`);
        } catch {
          // error handled by RTK
        }
      },
    },
    {
      icon: <AppstoreOutlined />,
      title: '电子表格',
      desc: '新建电子表格',
      bg: 'rgba(76,175,80,0.1)',
      color: '#4CAF50',
      onClick: async () => {
        try {
          const note = await createNote({ title: '无标题表格', content: '', noteType: 'spreadsheet' }).unwrap();
          navigate(`/editor/${note.id}`);
        } catch {
          // error handled by RTK
        }
      },
    },
    { icon: <RobotOutlined />, title: t('home.templates'), desc: t('home.templatesDesc'), bg: 'rgba(255,107,53,0.1)', color: '#FF6B35', onClick: () => setTemplateDrawerOpen(true) },
  ];

  const filters = [
    { key: 'edited', label: t('home.filterEdited') },
    { key: 'favorites', label: t('home.filterFavorites') },
    { key: 'all', label: t('home.filterAll') },
  ];

  const formatTime = (dateStr: string) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return t('time.justNow') || '刚刚';
    if (diffMin < 60) return `${diffMin} ${t('time.minutesAgo').replace('{{n}}', '').trim()}`;
    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return `${diffHour} ${t('time.hoursAgo').replace('{{n}}', '').trim()}`;
    const diffDay = Math.floor(diffHour / 24);
    if (diffDay === 1) return t('time.yesterday');
    return `${diffDay} ${t('time.daysAgo').replace('{{n}}', '').trim()}`;
  };

  const getPageTitle = () => {
    if (isFavoritesPage) return t('nav.favorites');
    if (isCollaboratePage) return t('nav.collaborate');
    if (isArchivePage) return t('nav.archive');
    if (isTrashPage)     return t('trash.title');
    return filter === 'favorites' ? t('home.filterFavorites')
      : filter === 'all' ? t('home.filterAll')
      : t('home.filterEdited');
  };

  return (
    <div className="dashboard">
      {!isTrashPage && (
        <div className="welcome-section">
          <h1 className="welcome-title">{t('home.greeting')}</h1>
          <p className="welcome-sub">{t('home.subtitle')}</p>
        </div>
      )}

      {!isTrashPage && (
        <div className="quick-actions">
          {quickActions.map((action, i) => (
            <div key={i} className="quick-action-card" onClick={action.onClick}>
              <div className="qa-icon" style={{ background: action.bg, color: action.color }}>
                {action.icon}
              </div>
              <div className="qa-text">
                <h3>{action.title}</h3>
                <p>{action.desc}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="notes-section">
        <div className="notes-section-header">
          <h2>{getPageTitle()}</h2>
          {!isFavoritesPage && !isCollaboratePage && !isArchivePage && !isTrashPage && (
            <div className="notes-filter-tabs">
              {filters.map((f) => (
                <button
                  key={f.key}
                  className={`filter-tab ${filter === f.key ? 'active' : ''}`}
                  onClick={() => {
                setFilter(f.key);
                setPage(1);
              }}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="notes-table">
          {isLoading ? (
            <div style={{ padding: '40px', textAlign: 'center' }}><Spin /></div>
          ) : notes.length === 0 ? (
            <Empty description={isTrashPage ? t('trash.empty') : t('home.noNotes')} style={{ padding: '40px' }} />
          ) : (
            notes.map((note, idx) => (
              <div
                key={note.id}
                className="note-row"
                onClick={() => isTrashPage ? undefined : navigate(`/editor/${note.id}`)}
                onMouseEnter={() => {
                  if (isTrashPage) return;
                  if (note.noteType === 'spreadsheet') prefetchSpreadsheetEditor();
                  else prefetchNoteEditor();
                }}
              >
                <div className="note-row-icon" style={{ color: TAG_COLORS[idx % TAG_COLORS.length] }}>
                  <FileTextOutlined />
                </div>
                <span className="note-row-title">
                  {!isTrashPage && note.isPinned && <PushpinFilled className="note-row-pin" />}
                  {note.title || t('home.noTitle')}
                </span>
                {!isTrashPage && (
                  <div className="note-row-tags">
                    {(note.tags || []).map((tag, i) => (
                      <Tag key={i} color={tag.color} style={{ margin: 0 }}>
                        {tag.name}
                      </Tag>
                    ))}
                  </div>
                )}
                <span className="note-row-time">{formatTime(isTrashPage ? (note as any).deletedAt || note.updatedAt : note.updatedAt)}</span>
                {isTrashPage ? (
                  <div className="note-row-actions" style={{ display: 'flex', gap: 4 }}>
                    <Button
                      type="text"
                      icon={<UndoOutlined />}
                      size="small"
                      onClick={async (e) => {
                        e.stopPropagation();
                        try {
                          await restoreNote(note.id).unwrap();
                          message.success(t('trash.restoreSuccess'));
                        } catch {
                          message.error(t('home.operationFailed'));
                        }
                      }}
                    >
                      {t('trash.restore')}
                    </Button>
                    <Button
                      type="text"
                      icon={<DeleteOutlined />}
                      size="small"
                      danger
                      onClick={(e) => {
                        e.stopPropagation();
                        Modal.confirm({
                          title: t('trash.confirmDelete'),
                          icon: <ExclamationCircleOutlined />,
                          okText: '确定',
                          cancelText: '取消',
                          okButtonProps: { danger: true },
                          onOk: async () => {
                            try {
                              await permanentDeleteNote(note.id).unwrap();
                              message.success(t('trash.deleteSuccess'));
                            } catch {
                              message.error(t('home.operationFailed'));
                            }
                          },
                        });
                      }}
                    >
                      {t('trash.permanentDelete')}
                    </Button>
                  </div>
                ) : (
                  <Dropdown
                    menu={{
                      items: currentUserId === note.authorId ? [
                        {
                          key: 'pin',
                          icon: note.isPinned ? <PushpinFilled style={{ color: '#1E3A5F' }} /> : <PushpinOutlined />,
                          label: note.isPinned ? t('home.unpin') : t('home.pin'),
                          onClick: async (e) => {
                            e.domEvent.stopPropagation();
                            try {
                              await togglePinned(note.id).unwrap();
                            } catch {
                              message.error(t('home.operationFailed'));
                            }
                          },
                        },
                        {
                          key: 'favorite',
                          icon: note.isFavorite ? <StarFilled style={{ color: '#faad14' }} /> : <StarOutlined />,
                          label: note.isFavorite ? t('home.unfavorite') : t('nav.favorites'),
                          onClick: async (e) => {
                            e.domEvent.stopPropagation();
                            try {
                              await toggleFavorite(note.id).unwrap();
                            } catch {
                              message.error(t('home.operationFailed'));
                            }
                          },
                        },
                        {
                          key: 'archive',
                          icon: <InboxOutlined />,
                          label: note.isArchived ? '取消归档' : t('nav.archive'),
                          onClick: async (e) => {
                            e.domEvent.stopPropagation();
                            try {
                              await toggleArchive(note.id).unwrap();
                            } catch {
                              message.error(t('home.operationFailed'));
                            }
                          },
                        },
                        { type: 'divider' },
                        {
                          key: 'delete',
                          icon: <DeleteOutlined style={{ color: '#E53E3E' }} />,
                          label: t('home.deleteSuccess'),
                          danger: true,
                          onClick: (e) => {
                            e.domEvent.stopPropagation();
                            Modal.confirm({
                              title: t('home.confirmDelete'),
                              icon: <ExclamationCircleOutlined />,
                              okText: '确定',
                              cancelText: '取消',
                              okButtonProps: { danger: true },
                              onOk: async () => {
                                try {
                                  await deleteNote(note.id).unwrap();
                                  message.success(t('home.deleteSuccess'));
                                } catch {
                                  message.error(t('home.deleteFailed'));
                                }
                              },
                            });
                          },
                        },
                      ] : [],
                    }}
                    trigger={['click']}
                    placement="bottomRight"
                  >
                    <Button
                      type="text"
                      icon={<MoreOutlined />}
                      className="note-row-more"
                      onClick={(e) => e.stopPropagation()}
                    />
                  </Dropdown>
                )}
              </div>
            ))
          )}
        </div>
        {notesTotal > PAGE_SIZE && (
          <div className="dashboard-pagination" style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
            <Pagination
              current={page}
              pageSize={PAGE_SIZE}
              total={notesTotal}
              showSizeChanger={false}
              showTotal={(total) => `共 ${total} 篇`}
              onChange={(nextPage) => setPage(nextPage)}
            />
          </div>
        )}
      </div>

      <TemplateDrawer
        open={templateDrawerOpen}
        onClose={() => setTemplateDrawerOpen(false)}
      />
    </div>
  );
};

export default DashboardPage;
