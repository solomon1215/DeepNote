import { useEffect, useRef, useCallback, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { message } from 'antd';
import { FileExcelOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { useGetNoteQuery, useCreateNoteMutation } from '../store/api/notesApi';
import { useYjsCollaboration } from '../collab/useYjsCollaboration';
import {
  attachUniverYjsAdapter,
  createWorkbookDataFromYjs,
  getSheetSnapshotJson,
  restoreSheetSnapshotToYDoc,
} from '../collab/yjsSheet';
import { attachUniverSheetCursors } from '../collab/yjsSheetCursors';
import EditorTopbar from '../components/editor/EditorTopbar';
import CommentButton from '../components/comments/CommentButton';
import ShareModal from '../components/share/ShareModal';
import VersionHistoryModal from '../components/version/VersionHistoryModal';
import { useCreateVersionMutation } from '../store/api/versionsApi';
import {
  exportSpreadsheetAsPdf,
  exportSpreadsheetAsXlsx,
} from '../utils/exportUtils';
import { importFromExcel } from '../utils/importUtils';
import useIsMobile from '../hooks/useIsMobile';
import MobileSheetPreview from '../components/spreadsheet/MobileSheetPreview';
import { createUniver, LocaleType, mergeLocales } from '@univerjs/presets';
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import UniverPresetSheetsCoreZhCN from '@univerjs/preset-sheets-core/locales/zh-CN';
import '@univerjs/presets/lib/styles/preset-sheets-core.css';
import './SpreadsheetEditorPage.css';

export default function SpreadsheetEditorPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isNew = id === 'new';
  const noteId = isNew ? undefined : Number(id);

  const { data: note, isLoading: loadingNote } = useGetNoteQuery(noteId!, { skip: isNew || !noteId });
  const [createNote] = useCreateNoteMutation();

  const [title, setTitle] = useState('');
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [versionModalOpen, setVersionModalOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved'>('saved');
  const [createVersionAuto] = useCreateVersionMutation();
  const lastAutoAttemptAtRef = useRef(Date.now());
  const lastAutoSnapshotRef = useRef('');

  const containerRef = useRef<HTMLDivElement>(null);
  const cursorOverlayRef = useRef<HTMLDivElement>(null);
  const univerAPIRef = useRef<any>(null);
  const importFileRef = useRef<HTMLInputElement>(null);

  const currentUser = JSON.parse(localStorage.getItem('notebook-user') || '{}');
  const currentUserId = currentUser.id || 0;
  const currentUsername = currentUser.username || 'User';

  const {
    ydoc,
    provider,
    color,
    isConnected,
    isSynced,
    onlineUsers,
    isAuthenticated: isCollabAuthenticated,
    isReadOnly: isCollabReadOnly,
  } = useYjsCollaboration({
    noteId: noteId || 0,
    userId: currentUserId,
    username: currentUsername,
  });

  const isReadOnly = !isNew && (isCollabAuthenticated ? isCollabReadOnly : note?.myPermission === 'VIEW');
  const isReadOnlyRef = useRef(isReadOnly);
  isReadOnlyRef.current = isReadOnly;

  // 移动端：不加载 Univer（约 5.5MB 且无触控适配），只渲染轻量只读预览
  const isMobile = useIsMobile();
  const [mobileSheetData, setMobileSheetData] = useState<any>(null);

  // 标题通过 Yjs 与富文本笔记一致地同步
  useEffect(() => {
    if (!ydoc || !note) return;
    const meta = ydoc.getMap<string>('meta');
    if (!meta.has('title') && note.title && !isReadOnlyRef.current) {
      ydoc.transact(() => meta.set('title', note.title || ''));
    }
    const syncTitle = () => setTitle(meta.get('title') || '');
    syncTitle();
    meta.observe(syncTitle);
    return () => meta.unobserve(syncTitle);
  }, [ydoc, note?.id]);

  useEffect(() => {
    if (!ydoc || !isSynced || !containerRef.current) return;
    if (isMobile) return; // 移动端不挂 Univer，只渲染预览
    if (!isNew && note === undefined) return;

    const getFallbackWorkbookData = () => {
      if (!note?.content) return {};
      try {
        const raw = note.content.replace(/<[^>]+>/g, '').trim();
        return JSON.parse(raw) || {};
      } catch {
        return {};
      }
    };

    const initData = createWorkbookDataFromYjs(ydoc, getFallbackWorkbookData);
    const { univerAPI } = createUniver({
      locale: LocaleType.ZH_CN,
      locales: {
        [LocaleType.ZH_CN]: mergeLocales(UniverPresetSheetsCoreZhCN),
      },
      presets: [
        UniverSheetsCorePreset({
          container: containerRef.current,
        }),
      ],
    });

    univerAPIRef.current = univerAPI;
    univerAPI.createWorkbook(initData);
    const detach = attachUniverYjsAdapter({
      ydoc,
      univerAPI,
      isReadOnly: () => isReadOnlyRef.current,
    });
    const detachCursors = attachUniverSheetCursors({
      ydoc,
      provider,
      univerAPI,
      overlay: cursorOverlayRef.current!,
      user: { userId: currentUserId, name: currentUsername, color },
    });

    return () => {
      detachCursors();
      detach();
      const workbook = univerAPI.getActiveWorkbook?.();
      if (workbook) univerAPI.disposeUnit?.(workbook.getId());
      univerAPIRef.current = null;
    };
  }, [ydoc, provider, isSynced, isNew, note?.id, currentUserId, currentUsername, color, isMobile]);

  // 移动端：从 ydoc（协同实时）+ 快照兜底构建预览数据，ydoc 变化自动刷新
  useEffect(() => {
    if (!isMobile || !ydoc) return;
    const getFallbackWorkbookData = () => {
      if (!note?.content) return {};
      try {
        const raw = note.content.replace(/<[^>]+>/g, '').trim();
        return JSON.parse(raw) || {};
      } catch {
        return {};
      }
    };
    const build = () => {
      try {
        setMobileSheetData(createWorkbookDataFromYjs(ydoc, getFallbackWorkbookData));
      } catch {
        setMobileSheetData(null);
      }
    };
    build();
    const root = ydoc.getMap('sheet');
    root.observeDeep(build);
    return () => root.unobserveDeep(build);
  }, [isMobile, ydoc, note?.content]);

  useEffect(() => {
    if (note) {
      setTitle(note.title || '');
    }
  }, [note]);

  // 已有笔记的 Y.Doc、note_yjs_states 与 notes.content 由协同服务同事务落盘；
  // 前端不再周期性用 REST PUT 覆盖 content，避免旧快照覆盖新快照。
  const save = useCallback(async () => {
    if (isReadOnlyRef.current) return;
    setSaveStatus('saving');
    const content = ydoc ? getSheetSnapshotJson(ydoc) : '';

    try {
      if (isNew || !noteId) {
        const created = await createNote({
          title: title || t('editor.untitledSheet'),
          noteType: 'spreadsheet',
          content,
          tags: [],
        }).unwrap();
        window.history.replaceState(null, '', `/editor/${created.id}`);
      }
      setTimeout(() => setSaveStatus('saved'), 1200);
    } catch {
      setSaveStatus('unsaved');
      message.error(t('editor.saveFailed'));
    }
  }, [title, isNew, noteId, createNote, ydoc]);

  useEffect(() => {
    if (!ydoc || !noteId || isReadOnly) return;
    const root = ydoc.getMap('sheet');
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      setSaveStatus('saving');
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setSaveStatus('saved'), 2500);
    };
    root.observeDeep(schedule);
    return () => {
      if (timer) clearTimeout(timer);
      root.unobserveDeep(schedule);
    };
  }, [ydoc, noteId, isReadOnly]);

  // 定时自动存档：满 5 分钟且内容变化时提交，服务端做 SHA-256 去重与冷却
  useEffect(() => {
    if (isNew || !noteId || isReadOnly || !ydoc) return;
    lastAutoAttemptAtRef.current = Date.now();
    lastAutoSnapshotRef.current = getSheetSnapshotJson(ydoc);
    const timer = setInterval(() => {
      const now = Date.now();
      if (now - lastAutoAttemptAtRef.current < 5 * 60 * 1000) return;
      const snapshot = getSheetSnapshotJson(ydoc);
      if (!snapshot || snapshot === lastAutoSnapshotRef.current) return;
      lastAutoAttemptAtRef.current = now;
      createVersionAuto({
        noteId,
        title: (ydoc.getMap('meta').get('title') as string) || title || t('editor.untitledSheet'),
        content: snapshot,
        source: 'AUTO',
      }).unwrap().then((res) => {
        if (res.created) lastAutoSnapshotRef.current = snapshot;
      }).catch(() => {});
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, [isNew, noteId, isReadOnly, ydoc, createVersionAuto, title]);

  const getCurrentSheetJson = useCallback(() => (ydoc ? getSheetSnapshotJson(ydoc) : ''), [ydoc]);
  const getCurrentSheetTitle = useCallback(
    () => (ydoc ? ((ydoc.getMap('meta').get('title') as string) || title || '') : (title || '')),
    [ydoc, title],
  );
  const getExportSnapshot = useCallback(() => {
    const live = getCurrentSheetJson();
    if (live) return live;
    const raw = (note?.content || '').replace(/<[^>]+>/g, '').trim();
    return raw.startsWith('{') ? raw : '';
  }, [getCurrentSheetJson, note?.content]);
  const getExportTitle = () => getCurrentSheetTitle() || t('editor.untitledSheet');

  // 导出时从 Univer 回读公式计算值，公式单元格直接显示数据而不是公式
  const getExportValueResolver = useCallback(() => {
    const univerAPI = univerAPIRef.current;
    const workbook = univerAPI?.getActiveWorkbook?.();
    const sheet = workbook?.getActiveSheet?.();
    if (!workbook || !sheet || typeof sheet.getRange !== 'function') return undefined;
    return (r: number, c: number) => {
      try {
        const value = sheet.getRange(r, c)?.getValue?.();
        return value === undefined || typeof value === 'object' ? null : value;
      } catch {
        return null;
      }
    };
  }, []);

  const handleImportExcel = useCallback(async (file: File) => {
    if (isReadOnlyRef.current) return;
    if (!ydoc || !isSynced) {
      message.warning(t('editor.notSynced'));
      return;
    }
    try {
      const result = await importFromExcel(file);
      restoreSheetSnapshotToYDoc(ydoc, result.snapshot, result.title);
      setTitle(result.title);
      setSaveStatus('unsaved');
      message.success(t('import.success'));
    } catch {
      message.error(t('import.error'));
    }
  }, [ydoc, isSynced, t]);

  const handleRestoreVersion = useCallback((restoredTitle: string, contentJson: string) => {
    if (isReadOnlyRef.current) {
      message.warning(t('editor.readonlyNoRestore'));
      return;
    }
    if (!ydoc) return;
    try {
      restoreSheetSnapshotToYDoc(ydoc, contentJson, restoredTitle);
      if (restoredTitle) setTitle(restoredTitle);
      setSaveStatus('saving');
      message.success(t('editor.restored'));
    } catch {
      message.error(t('editor.restoreUnparseable'));
    }
  }, [ydoc]);

  return (
    <div className="spreadsheet-layout">
      <EditorTopbar
        title={title}
        readOnly={isReadOnly || isMobile}
        onTitleChange={(v) => {
          if (isReadOnly || isMobile) return;
          setTitle(v);
          setSaveStatus('unsaved');
          if (ydoc) ydoc.getMap<string>('meta').set('title', v);
        }}
        saveStatus={saveStatus}
        saving={false}
        onSave={save}
        onBack={() => navigate('/')}
        onShare={() => setShareModalOpen(true)}
        onShowVersions={noteId ? () => setVersionModalOpen(true) : undefined}
        exportMode="spreadsheet"
        importItems={isReadOnly ? [] : [
          {
            key: 'import-xlsx',
            icon: <FileExcelOutlined />,
            label: t('import.excel'),
            onClick: () => {
              if (importFileRef.current) {
                importFileRef.current.accept = '.xlsx,.xls';
                importFileRef.current.value = '';
                importFileRef.current.click();
              }
            },
          },
        ]}
        onExportXlsx={() => {
          exportSpreadsheetAsXlsx(getExportTitle(), getExportSnapshot(), getExportValueResolver()).catch(() => message.error(t('editor.exportExcelFailed')));
        }}
        onExportPdf={() => {
          exportSpreadsheetAsPdf(getExportTitle(), getExportSnapshot(), getExportValueResolver()).catch(() => message.error(t('editor.exportPdfFailed')));
        }}
        titlePlaceholder={t('editor.untitledSheet')}
        extra={<CommentButton noteId={noteId ? Number(noteId) : 0} canComment={!isReadOnly} authorName={note?.authorName} />}
      />

      <div className="spreadsheet-body">
        {isMobile ? (
          <MobileSheetPreview workbookData={mobileSheetData} />
        ) : (
          <>
            <div className="spreadsheet-container" ref={containerRef} />
            <div className="sheet-cursors-overlay" ref={cursorOverlayRef} />
          </>
        )}
        {noteId && !isMobile && (
          <div className="spreadsheet-collab-badge">
            <span className={`collab-dot ${isConnected ? 'online' : ''}`} />
            {isConnected ? t('editor.collabCount', { n: onlineUsers.length }) : t('editor.notConnected')}
          </div>
        )}
        {isReadOnly && !isMobile && (
          <div style={{
            position: 'absolute',
            top: 52,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 30,
            background: '#fffbe6',
            color: '#ad6800',
            border: '1px solid #ffe58f',
            borderRadius: 6,
            padding: '4px 12px',
            fontSize: 12,
            pointerEvents: 'none',
            boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
          }}>
            {t('editor.readonlyBannerSheet')}
          </div>
        )}
      </div>

      <input
        ref={importFileRef}
        type="file"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          await handleImportExcel(file);
        }}
      />

      {noteId && (
        <ShareModal
          open={shareModalOpen}
          onClose={() => setShareModalOpen(false)}
          noteId={noteId}
          noteAuthorId={note?.authorId || 0}
          myPermission={note?.myPermission}
        />
      )}
      {noteId && (
        <VersionHistoryModal
          open={versionModalOpen}
          onClose={() => setVersionModalOpen(false)}
          noteId={noteId}
          myPermission={note?.myPermission}
          noteType="spreadsheet"
          getCurrentContent={getCurrentSheetJson}
          getCurrentTitle={getCurrentSheetTitle}
          onRestoreHtml={handleRestoreVersion}
        />
      )}
    </div>
  );
}
