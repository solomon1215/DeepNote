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
  getCurrentContent: () => string;
  getCurrentTitle: () => string;
  onRestoreHtml: (title: string, html: string) => void;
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

/** 基于 LCS 的行级文本对比：removed 仅旧版本有，added 当前文档新增 */
function computeLineDiff(oldHtml: string, newHtml: string): DiffRow[] {
  const a = extractPlainLines(oldHtml).slice(0, 400);
  const b = extractPlainLines(newHtml).slice(0, 400);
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

const SOURCE_META: Record<VersionSource, { color?: string; label: string }> = {
  MANUAL: { color: 'blue', label: '手动存档' },
  AUTO: { label: '自动存档' },
  PRE_RESTORE: { color: 'orange', label: '回滚前备份' },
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
  getCurrentContent,
  getCurrentTitle,
  onRestoreHtml,
}: VersionHistoryModalProps) {
  const canWrite = myPermission !== 'VIEW';
  const isOwner = myPermission === 'OWNER';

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

  const diffRows = useMemo(() => {
    if (tab !== 'diff' || !detail) return [];
    return computeLineDiff(detail.content || '', getCurrentContent());
  }, [tab, detail, getCurrentContent]);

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
        message.success(res.message || '已保存新版本');
        setSelectedId(res.version.id);
        setSummary('');
      } else {
        message.info(res.message || '内容没有新变化');
      }
    } catch (err: any) {
      message.error(typeof err?.data === 'string' ? err.data : '保存版本失败');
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
      message.error(typeof err?.data === 'string' ? err.data : '版本恢复失败');
    }
  };

  const handleDelete = async () => {
    if (!selectedId) return;
    try {
      await deleteVersion({ noteId, versionId: selectedId }).unwrap();
      message.success('版本已删除');
      if (versions.length > 1) {
        const next = versions.find(v => v.id !== selectedId);
        setSelectedId(next ? next.id : null);
      }
    } catch (err: any) {
      message.error(typeof err?.data === 'string' ? err.data : '删除失败（仅所有者可删除版本）');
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
          历史版本时光机
        </span>
      }
    >
      <div className="version-modal-toolbar">
        <div className="version-save-group">
          {canWrite ? (
            <>
              <Input
                placeholder="版本备注（可选，如：发布前定稿）"
                value={summary}
                maxLength={80}
                onChange={(e) => setSummary(e.target.value)}
                onPressEnter={handleSaveManual}
                style={{ width: 260 }}
              />
              <Button type="primary" icon={<CameraOutlined />} loading={saving} onClick={handleSaveManual}>
                保存当前版本
              </Button>
              <span className="version-auto-tip">系统也会在内容变化满 5 分钟时自动存档</span>
            </>
          ) : (
            <span className="version-readonly-tip">你当前为只读权限，可浏览和预览历史版本，不能回滚或新建版本</span>
          )}
        </div>
      </div>

      <div className="version-body">
        <div className="version-list-pane">
          {isLoading ? (
            <div className="version-loading"><Spin size="small" /> 加载中...</div>
          ) : versions.length === 0 ? (
            <Empty description="暂无历史版本" style={{ marginTop: 60 }} />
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
                    <Tag color={meta.color} style={{ marginRight: 0 }}>{meta.label}</Tag>
                  </div>
                  <div className="version-item-title" title={v.title}>{v.title || '未命名笔记'}</div>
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
            <Empty description="选择左侧版本查看内容" style={{ marginTop: 90 }} />
          ) : (
            <>
              <div className="version-detail-header">
                <div className="version-detail-title-wrap">
                  <span className="version-detail-title">{detail?.title || '加载中...'}</span>
                  {detail && <span className="version-detail-count">{detail.charCount} 字</span>}
                </div>
                {canWrite && detail && (
                  <div className="version-detail-actions">
                    <Popconfirm
                      title={`恢复到版本 #${detail.versionNumber}？`}
                      description="当前未存档内容会自动备份为一个新版本，恢复后实时同步给所有协作者。"
                      okText="确认恢复"
                      cancelText="取消"
                      onConfirm={handleRestore}
                    >
                      <Button type="primary" icon={<RollbackOutlined />} loading={restoring}>
                        恢复此版本
                      </Button>
                    </Popconfirm>
                    {isOwner && (
                      <Popconfirm
                        title="删除该历史版本？"
                        description="删除后不可恢复，不影响当前笔记正文。"
                        okText="删除"
                        okButtonProps={{ danger: true }}
                        cancelText="取消"
                        onConfirm={handleDelete}
                      >
                        <Button danger icon={<DeleteOutlined />} loading={deleting}>删除</Button>
                      </Popconfirm>
                    )}
                  </div>
                )}
              </div>

              <Tabs
                activeKey={tab}
                onChange={(k) => setTab(k as 'preview' | 'diff')}
                items={[
                  { key: 'preview', label: '内容预览' },
                  { key: 'diff', label: '与当前内容对比' },
                ]}
              />

              <div className="version-content-scroll">
                {detailLoading && !detail ? (
                  <div className="version-loading"><Spin size="small" /></div>
                ) : tab === 'preview' ? (
                  <div className="version-prose" dangerouslySetInnerHTML={{ __html: safePreviewHtml }} />
                ) : (
                  <div className="version-diff-view">
                    <div className="version-diff-legend">
                      <span className="legend-removed">- 红色：所选历史版本有、当前没有</span>
                      <span className="legend-added">+ 绿色：当前文档新增</span>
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
