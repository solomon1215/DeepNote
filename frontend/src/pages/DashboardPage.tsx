import React from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { Button, Tag, Spin, Empty, Dropdown, Modal, message, Pagination, Input } from 'antd';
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
  FolderOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useGetNotesQuery, useGetFavoriteNotesQuery, useGetCollaboratedNotesQuery, useGetArchivedNotesQuery, useGetTrashNotesQuery, useCreateNoteMutation, useDeleteNoteMutation, useToggleFavoriteMutation, useTogglePinnedMutation, useToggleArchiveMutation, useRestoreNoteMutation, usePermanentDeleteNoteMutation, useMoveNoteToFolderMutation } from '../store/api/notesApi';
import { useGetFoldersQuery, useCreateFolderMutation } from '../store/api/foldersApi';
import type { Note } from '../store/api/notesApi';
import type { Folder } from '../store/api/foldersApi';
import TemplateDrawer from '../components/templates/TemplateDrawer';
import MoveNoteModal from '../components/notes/MoveNoteModal';
import '../components/notes/MoveNoteModal.css';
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
  const [searchParams, setSearchParams] = useSearchParams();
  const [moveNoteTarget, setMoveNoteTarget] = React.useState<Note | null>(null);
  const [breadcrumbCreateOpen, setBreadcrumbCreateOpen] = React.useState(false);
  const [breadcrumbName, setBreadcrumbName] = React.useState('');
  const currentUserId = JSON.parse(localStorage.getItem('notebook-user') || '{}').id;

  const isFavoritesPage = location.pathname === '/favorites';
  const isCollaboratePage = location.pathname === '/collaborate';
  const isArchivePage = location.pathname === '/archive';
  const isTrashPage = location.pathname === '/trash';

  // 文件夹视图：/?folder=<id>；仅首页支持
  const activeFolderId = Number(searchParams.get('folder')) || null;
  const isFolderView = !isFavoritesPage && !isCollaboratePage && !isArchivePage && !isTrashPage && activeFolderId != null;

  const { data: folders = [] } = useGetFoldersQuery();
  const folderById = React.useMemo(() => new Map(folders.map((f: Folder) => [f.id, f])), [folders]);
  // 面包屑路径：从当前文件夹向上回溯
  const folderPath = React.useMemo(() => {
    const path: Folder[] = [];
    let cursor = activeFolderId;
    let guard = 0;
    while (cursor != null && guard++ < 15) {
      const f = folderById.get(cursor);
      if (!f) break;
      path.unshift(f);
      cursor = f.parentId;
    }
    return path;
  }, [activeFolderId, folderById]);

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
  // 文件夹视图独立查询（仅本人笔记，按文件夹过滤；排序固定按最近编辑）
  const { data: folderPage, isLoading: loadingFolder } = useGetNotesQuery(
    { page, size: PAGE_SIZE, sort: 'updated', folderId: activeFolderId! },
    { ...queryOptions, skip: !isFolderView }
  );

  const activePageData = isFavoritesPage ? favoritePage
    : isCollaboratePage ? collabPage
    : isArchivePage ? archivePage
    : isTrashPage ? trashPage
    : isFolderView ? folderPage
    : filter === 'favorites' ? favoritePage
    : allNotesPage;
  const notes = activePageData?.items ?? [];
  const notesTotal = activePageData?.total ?? 0;
  const isLoading = isFavoritesPage ? loadingFav
    : isCollaboratePage ? loadingCollab
    : isArchivePage ? loadingArchive
    : isTrashPage ? loadingTrash
    : isFolderView ? loadingFolder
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
  const [moveNoteToFolder] = useMoveNoteToFolderMutation();
  const [createFolderInBreadcrumb] = useCreateFolderMutation();

  const quickActions = [
    {
      icon: <FileAddOutlined />,
      title: t('home.newNote'),
      desc: t('home.newNoteDesc'),
      bg: 'rgba(30,58,95,0.1)',
      color: '#1E3A5F',
      onClick: async () => {
        try {
          const note = await createNote({ title: t('home.noTitleNote'), content: '', noteType: 'richtext', folderId: activeFolderId ?? undefined }).unwrap();
          navigate(`/editor/${note.id}`);
        } catch {
          // error handled by RTK
        }
      },
    },
    {
      icon: <AppstoreOutlined />,
      title: t('home.sheetType'),
      desc: t('home.sheetTypeDesc'),
      bg: 'rgba(76,175,80,0.1)',
      color: '#4CAF50',
      onClick: async () => {
        try {
          const note = await createNote({ title: t('editor.untitledSheet'), content: '', noteType: 'spreadsheet', folderId: activeFolderId ?? undefined }).unwrap();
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

  // 回收站剩余保留天数（30 天自动清除）
  const remainDays = (deletedAt: string) => {
    const diff = 30 - Math.floor((Date.now() - new Date(deletedAt).getTime()) / 86400000);
    return Math.max(0, Math.min(30, diff));
  };

  const formatTime = (dateStr: string) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return t('time.justNow');
    if (diffMin < 60) return `${diffMin} ${t('time.minutesAgo').replace('{{n}}', '').trim()}`;
    const diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return `${diffHour} ${t('time.hoursAgo').replace('{{n}}', '').trim()}`;
    const diffDay = Math.floor(diffHour / 24);
    if (diffDay === 1) return t('time.yesterday');
    return `${diffDay} ${t('time.daysAgo').replace('{{n}}', '').trim()}`;
  };

  const getPageTitle = () => {
    if (isFolderView) {
      const current = activeFolderId != null ? folderById.get(activeFolderId) : null;
      return `${t('folder.title')}：${current?.name ?? ''}`;
    }
    if (isFavoritesPage) return t('nav.favorites');
    if (isCollaboratePage) return t('nav.collaborate');
    if (isArchivePage) return t('nav.archive');
    if (isTrashPage)     return t('trash.title');
    return filter === 'favorites' ? t('home.filterFavorites')
      : filter === 'all' ? t('home.filterAll')
      : t('home.filterEdited');
  };

  const navigateToFolder = (folderId: number | null) => {
    setPage(1);
    if (folderId == null) setSearchParams({}, { replace: false });
    else setSearchParams({ folder: String(folderId) }, { replace: false });
  };

  const handleBreadcrumbCreate = async () => {
    const name = breadcrumbName.trim();
    if (!name || activeFolderId == null) return;
    try {
      await createFolderInBreadcrumb({ name, parentId: activeFolderId }).unwrap();
      message.success(t('folder.createSuccess'));
      setBreadcrumbCreateOpen(false);
      setBreadcrumbName('');
    } catch (err: any) {
      message.error(typeof err?.data === 'string' ? err.data : t('folder.error'));
    }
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
          {isTrashPage && (
            <div className="trash-retention-hint">{t('trash.retentionHint')}</div>
          )}
          {isFolderView && (
            <div className="folder-breadcrumb">
              <a className="crumb-root" onClick={() => navigateToFolder(null)}>{t('folder.allNotes')}</a>
              {folderPath.map((f) => (
                <React.Fragment key={f.id}>
                  <span className="crumb-sep">›</span>
                  {f.id === activeFolderId ? (
                    <span className="crumb-cur">{f.name}</span>
                  ) : (
                    <a className="crumb-item" onClick={() => navigateToFolder(f.id)}>{f.name}</a>
                  )}
                </React.Fragment>
              ))}
              <a className="crumb-new" onClick={() => { setBreadcrumbCreateOpen(true); setBreadcrumbName(''); }}>
                ＋ {t('folder.newSub')}
              </a>
            </div>
          )}
          {!isFavoritesPage && !isCollaboratePage && !isArchivePage && !isTrashPage && !isFolderView && (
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
                    {!isFolderView && note.folderId != null && folderById.has(note.folderId) && (
                      <span className="note-row-path">📁 {folderById.get(note.folderId)!.name}</span>
                    )}
                    {(note.tags || []).map((tag, i) => (
                      <Tag key={i} color={tag.color} style={{ margin: 0 }}>
                        {tag.name}
                      </Tag>
                    ))}
                  </div>
                )}
                <span className="note-row-time">{formatTime(isTrashPage && note.deletedAt ? note.deletedAt : note.updatedAt)}</span>
                {isTrashPage && note.deletedAt && (
                  <span className="note-row-expire">{t('trash.willBeDeleted', { days: remainDays(note.deletedAt) })}</span>
                )}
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
                          okText: t('common.ok'),
                          cancelText: t('common.cancel'),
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
                          label: note.isArchived ? t('home.unarchive') : t('nav.archive'),
                          onClick: async (e) => {
                            e.domEvent.stopPropagation();
                            try {
                              await toggleArchive(note.id).unwrap();
                            } catch {
                              message.error(t('home.operationFailed'));
                            }
                          },
                        },
                        {
                          key: 'move',
                          icon: <FolderOutlined />,
                          label: t('folder.moveMenu'),
                          onClick: (e) => {
                            e.domEvent.stopPropagation();
                            setMoveNoteTarget(note);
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
                              okText: t('common.ok'),
                              cancelText: t('common.cancel'),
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
              showTotal={(total) => t('home.totalNotes', { n: total })}
              onChange={(nextPage) => setPage(nextPage)}
            />
          </div>
        )}
      </div>

      <TemplateDrawer
        open={templateDrawerOpen}
        onClose={() => setTemplateDrawerOpen(false)}
      />

      <MoveNoteModal
        open={moveNoteTarget != null}
        note={moveNoteTarget}
        onClose={() => setMoveNoteTarget(null)}
      />

      <Modal
        title={t('folder.newSub')}
        open={breadcrumbCreateOpen}
        onOk={handleBreadcrumbCreate}
        onCancel={() => setBreadcrumbCreateOpen(false)}
        okText={t('common.save')}
        cancelText={t('common.cancel')}
        okButtonProps={{ disabled: !breadcrumbName.trim() }}
        destroyOnClose
      >
        <Input
          value={breadcrumbName}
          onChange={(e) => setBreadcrumbName(e.target.value)}
          placeholder={t('folder.namePlaceholder')}
          maxLength={100}
          onPressEnter={handleBreadcrumbCreate}
          autoFocus
        />
      </Modal>
    </div>
  );
};

export default DashboardPage;
