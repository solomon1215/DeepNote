import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Button, Input, Tag, Spin, Tabs, Popconfirm, Empty, message } from 'antd';
import {
  HistoryOutlined,
  CameraOutlined,
  RollbackOutlined,
  DeleteOutlined,
  ClockCircleOutlined,
  UserOutlined,
} from '@ant-design/icons';
import DOMPurify from 'dompurify';
import { useTranslation } from 'react-i18next';
import {
  useGetVersionsQuery,
  useGetVersionQuery,
  useCreateVersionMutation,
  useRestoreVersionMutation,
  useDeleteVersionMutation,
  type VersionSource,
} from '../../store/api/versionsApi';
import './VersionHistoryModal.css';

interface VersionHistoryModalProps {
  open: boolean;
  onClose: () => void;
  noteId: number;
  myPermission?: string | null;
  noteType?: string;
  getCurrentContent: () => string;
  getCurrentTitle: () => string;
  /** 富文本传 HTML，表格传工作簿 JSON 快照 */
  onRestoreHtml: (title: string, content: string) => void;
}

type DiffRow = { type: 'same' | 'added' | 'removed'; text: string };

function extractPlainLines(html: string): string[] {
  if (!html) return [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const blocks = Array.from(doc.body.querySelectorAll('h1,h2,h3,h4,p,pre')).filter(el => !el.querySelector('p,li,pre'));
  const lines = blocks
    .map(b => (b.textContent || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (lines.length) return lines;
  return (doc.body.textContent || '').split('\n').map(s => s.trim()).filter(Boolean);
}

function columnLetter(c: number): string {
  let s = '';
  let n = c + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

interface SheetGrid {
  rows: number;
  cols: number;
  cells: Record<number, Record<number, string>>;
  nonEmptyCount: number;
  truncated: boolean;
}

function extractFirstSheet(json: string | null | undefined): any | null {
  if (!json) return null;
  try {
    const data = JSON.parse(json);
    const sheets = data?.sheets || {};
    const sheetId = (Array.isArray(data?.sheetOrder) && data.sheetOrder.find((id: string) => sheets[id])) || Object.keys(sheets)[0];
    return sheets[sheetId] || null;
  } catch {
    return null;
  }
}

function cellDisplayText(cell: any): string {
  if (!cell || typeof cell !== 'object') return '';
  if (typeof cell.f === 'string' && cell.f) return cell.f;
  if (cell.v !== null && cell.v !== undefined && cell.v !== '') return String(cell.v);
  return '';
}

function forEachSheetCell(json: string | null | undefined, visit: (r: number, c: number, text: string) => void) {
  const sheet = extractFirstSheet(json);
  const raw = sheet?.cellData || {};
  if (Array.isArray(raw)) {
    raw.forEach((rowObj: any, r: number) => {
      if (!rowObj) return;
      Object.entries(rowObj).forEach(([cStr, cell]) => {
        const text = cellDisplayText(cell);
        if (text) visit(r, Number(cStr), text);
      });
    });
    return;
  }
  Object.entries(raw).forEach(([rStr, rowObj]: [string, any]) => {
    if (!rowObj || typeof rowObj !== 'object') return;
    Object.entries(rowObj).forEach(([cStr, cell]) => {
      const text = cellDisplayText(cell);
      if (text) visit(Number(rStr), Number(cStr), text);
    });
  });
}

function parseSheetGrid(json: string | null | undefined): SheetGrid {
  const cells: Record<number, Record<number, string>> = {};
  let maxR = -1;
  let maxC = -1;
  let nonEmptyCount = 0;
  forEachSheetCell(json, (r, c, text) => {
    nonEmptyCount += 1;
    maxR = Math.max(maxR, r);
    maxC = Math.max(maxC, c);
    if (r < 40 && c < 16) {
      if (!cells[r]) cells[r] = {};
      cells[r][c] = text;
    }
  });
  const rowCount = maxR >= 0 ? Math.min(maxR + 1, 40) : 0;
  const colCount = maxC >= 0 ? Math.min(maxC + 1, 16) : 0;
  return { rows: rowCount, cols: colCount, cells, nonEmptyCount, truncated: maxR + 1 > rowCount || maxC + 1 > colCount };
}

function extractSheetCellLines(json: string | null | undefined): string[] {
  const items: Array<{ r: number; c: number; line: string }> = [];
  forEachSheetCell(json, (r, c, text) => items.push({ r, c, line: `${columnLetter(c)}${r + 1} | ${text}` }));
  items.sort((a, b) => a.r - b.r || a.c - b.c);
  return items.slice(0, 1500).map(i => i.line);
}

/** 基于 LCS 的行级文本对比：removed 仅旧版本有，added 当前文档新增 */
function lcsDiff(rawA: string[], rawB: string[]): DiffRow[] {
  const a = rawA.slice(0, 600);
  const b = rawB.slice(0, 600);
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      rows.push({ type: 'same', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rows.push({ type: 'removed', text: a[i] });
      i++;
    } else {
      rows.push({ type: 'added', text: b[j] });
      j++;
    }
  }
  while (i < m) rows.push({ type: 'removed', text: a[i++] });
  while (j < n) rows.push({ type: 'added', text: b[j++] });
  return rows;
}

function computeLineDiff(oldHtml: string, newHtml: string): DiffRow[] {
  return lcsDiff(extractPlainLines(oldHtml), extractPlainLines(newHtml));
}

const SOURCE_META: Record<VersionSource, { color?: string; label: string }> = {
  MANUAL: { color: 'blue', label: 'version.typeManual' },
  AUTO: { label: 'version.typeAuto' },
  PRE_RESTORE: { color: 'orange', label: 'version.typePreRestore' },
};

function formatDateTime(raw?: string) {
  if (!raw) return '';
  const d = new Date(raw.includes('T') ? raw : raw.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return raw;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function VersionHistoryModal({
  open,
  onClose,
  noteId,
  myPermission,
  noteType,
  getCurrentContent,
  getCurrentTitle,
  onRestoreHtml,
}: VersionHistoryModalProps) {
  const isSheet = noteType === 'spreadsheet';
  const canWrite = myPermission !== 'VIEW';
  const isOwner = myPermission === 'OWNER';
  const { t } = useTranslation();

  const { data: versions = [], isLoading } = useGetVersionsQuery(noteId, { skip: !open || !noteId });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [summary, setSummary] = useState('');
  const [tab, setTab] = useState<'preview' | 'diff'>('preview');

  const { data: detail, isFetching: detailLoading } = useGetVersionQuery(
    { noteId, versionId: selectedId! },
    { skip: !open || !noteId || !selectedId },
  );

  const [createVersion, { isLoading: saving }] = useCreateVersionMutation();
  const [restoreVersion, { isLoading: restoring }] = useRestoreVersionMutation();
  const [deleteVersion, { isLoading: deleting }] = useDeleteVersionMutation();

  useEffect(() => {
    if (open) {
      setSummary('');
      setTab('preview');
    }
  }, [open]);

  useEffect(() => {
    if (open && versions.length > 0) {
      if (!selectedId || !versions.some(v => v.id === selectedId)) {
        setSelectedId(versions[0].id);
      }
    } else if (open && versions.length === 0) {
      setSelectedId(null);
    }
  }, [open, versions, selectedId]);

  const safePreviewHtml = useMemo(
    () => (detail?.content ? DOMPurify.sanitize(detail.content) : ''),
    [detail?.content],
  );

  const sheetGrid = useMemo(
    () => (isSheet && detail?.content ? parseSheetGrid(detail.content) : null),
    [isSheet, detail?.content],
  );

  const diffRows = useMemo(() => {
    if (tab !== 'diff' || !detail) return [];
    if (isSheet) {
      return lcsDiff(extractSheetCellLines(detail.content), extractSheetCellLines(getCurrentContent()));
    }
    return computeLineDiff(detail.content || '', getCurrentContent());
  }, [tab, detail, isSheet, getCurrentContent]);

  const handleSaveManual = async () => {
    try {
      const res = await createVersion({
        noteId,
        title: getCurrentTitle(),
        content: getCurrentContent(),
        source: 'MANUAL',
        summary: summary.trim() || undefined,
      }).unwrap();
      if (res.created && res.version) {
        message.success(res.message || t('version.savedNew'));
        setSelectedId(res.version.id);
        setSummary('');
      } else {
        message.info(res.message || t('version.noChange'));
      }
    } catch (err: any) {
      message.error(typeof err?.data === 'string' ? err.data : t('version.saveFailed'));
    }
  };

  const handleRestore = async () => {
    if (!detail) return;
    try {
      const target = await restoreVersion({
        noteId,
        versionId: detail.id,
        currentTitle: getCurrentTitle(),
        currentContent: getCurrentContent(),
      }).unwrap();
      onRestoreHtml(target.title || '', target.content || '');
      onClose();
    } catch (err: any) {
      message.error(typeof err?.data === 'string' ? err.data : t('version.restoreFailed'));
    }
  };

  const handleDelete = async () => {
    if (!selectedId) return;
    try {
      await deleteVersion({ noteId, versionId: selectedId }).unwrap();
      message.success(t('version.deleted'));
      if (versions.length > 1) {
        const next = versions.find(v => v.id !== selectedId);
        setSelectedId(next ? next.id : null);
      }
    } catch (err: any) {
      message.error(typeof err?.data === 'string' ? err.data : t('version.deleteFailed'));
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={960}
      centered
      destroyOnHidden
      className="version-history-modal"
      title={
        <span>
          <HistoryOutlined style={{ marginRight: 8 }} />
          {t('version.title')}
        </span>
      }
    >
      <div className="version-modal-toolbar">
        <div className="version-save-group">
          {canWrite ? (
            <>
              <Input
                placeholder={t('version.notePlaceholder')}
                value={summary}
                maxLength={80}
                onChange={(e) => setSummary(e.target.value)}
                onPressEnter={handleSaveManual}
                style={{ width: 260 }}
              />
              <Button type="primary" icon={<CameraOutlined />} loading={saving} onClick={handleSaveManual}>
                {t('version.saveCurrent')}
              </Button>
              <span className="version-auto-tip">{t('version.autoTip')}</span>
            </>
          ) : (
            <span className="version-readonly-tip">{t('version.readonlyTip')}</span>
          )}
        </div>
      </div>

      <div className="version-body">
        <div className="version-list-pane">
          {isLoading ? (
            <div className="version-loading"><Spin size="small" /> {t('common.loading')}</div>
          ) : versions.length === 0 ? (
            <Empty description={t('version.empty')} style={{ marginTop: 60 }} />
          ) : (
            versions.map(v => {
              const meta = SOURCE_META[v.source] || SOURCE_META.MANUAL;
              return (
                <div
                  key={v.id}
                  className={`version-list-item ${selectedId === v.id ? 'active' : ''}`}
                  onClick={() => setSelectedId(v.id)}
                >
                  <div className="version-item-head">
                    <span className="version-number">#{v.versionNumber}</span>
                    <Tag color={meta.color} style={{ marginRight: 0 }}>{t(meta.label)}</Tag>
                  </div>
                  <div className="version-item-title" title={v.title}>{v.title || t('version.untitledNote')}</div>
                  {v.summary && <div className="version-item-summary" title={v.summary}>{v.summary}</div>}
                  <div className="version-item-meta">
                    <span><UserOutlined /> {v.creatorName}</span>
                    <span><ClockCircleOutlined /> {formatDateTime(v.createdAt)}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="version-detail-pane">
          {!selectedId ? (
            <Empty description={t('version.pickPrompt')} style={{ marginTop: 90 }} />
          ) : (
            <>
              <div className="version-detail-header">
                <div className="version-detail-title-wrap">
                  <span className="version-detail-title">{detail?.title || t('common.loading')}</span>
                  {detail && (
                    <span className="version-detail-count">
                      {isSheet ? t('version.nonEmptyCells', { n: sheetGrid?.nonEmptyCount ?? 0 }) : t('version.chars', { n: detail.charCount })}
                    </span>
                  )}
                </div>
                {canWrite && detail && (
                  <div className="version-detail-actions">
                    <Popconfirm
                      title={t('version.restoreConfirmTitle', { n: detail.versionNumber })}
                      description={t('version.restoreConfirmDesc')}
                      okText={t('version.confirmRestore')}
                      cancelText={t('common.cancel')}
                      onConfirm={handleRestore}
                    >
                      <Button type="primary" icon={<RollbackOutlined />} loading={restoring}>
                        {t('version.restoreThis')}
                      </Button>
                    </Popconfirm>
                    {isOwner && (
                      <Popconfirm
                        title={t('version.deleteConfirmTitle')}
                        description={t('version.deleteConfirmDesc')}
                        okText={t('common.delete')}
                        okButtonProps={{ danger: true }}
                        cancelText={t('common.cancel')}
                        onConfirm={handleDelete}
                      >
                        <Button danger icon={<DeleteOutlined />} loading={deleting}>{t('common.delete')}</Button>
                      </Popconfirm>
                    )}
                  </div>
                )}
              </div>

              <Tabs
                activeKey={tab}
                onChange={(k) => setTab(k as 'preview' | 'diff')}
                items={[
                  { key: 'preview', label: t('version.tabPreview') },
                  { key: 'diff', label: t('version.tabDiff') },
                ]}
              />

              <div className="version-content-scroll">
                {detailLoading && !detail ? (
                  <div className="version-loading"><Spin size="small" /></div>
                ) : tab === 'preview' ? (
                  isSheet ? (
                    sheetGrid && sheetGrid.rows > 0 ? (
                      <div>
                        <table className="version-sheet-table">
                          <thead>
                            <tr>
                              <th className="sheet-corner" />
                              {Array.from({ length: sheetGrid.cols }, (_, c) => (
                                <th key={c}>{columnLetter(c)}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {Array.from({ length: sheetGrid.rows }, (_, r) => (
                              <tr key={r}>
                                <th>{r + 1}</th>
                                {Array.from({ length: sheetGrid.cols }, (_, c) => (
                                  <td key={c}>{sheetGrid.cells[r]?.[c] || ''}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {sheetGrid.truncated && (
                          <div className="version-sheet-note">{t('version.sheetNote')}</div>
                        )}
                      </div>
                    ) : (
                      <Empty description={t('version.sheetEmpty')} style={{ marginTop: 60 }} />
                    )
                  ) : (
                    <div className="version-prose" dangerouslySetInnerHTML={{ __html: safePreviewHtml }} />
                  )
                ) : (
                  <div className="version-diff-view">
                    <div className="version-diff-legend">
                      <span className="legend-removed">{t('version.legendRemoved')}</span>
                      <span className="legend-added">{t('version.legendAdded')}</span>
                    </div>
                    {diffRows.map((row, idx) => (
                      <div key={idx} className={`diff-line diff-${row.type}`}>
                        <span className="diff-sign">
                          {row.type === 'added' ? '+' : row.type === 'removed' ? '-' : ' '}
                        </span>
                        {row.text}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
