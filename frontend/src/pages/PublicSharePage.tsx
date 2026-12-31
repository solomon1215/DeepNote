import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';
import { useParams } from 'react-router-dom';
import { Spin } from 'antd';
import { FileTextOutlined, TableOutlined } from '@ant-design/icons';
import './PublicSharePage.css';

interface PublicNote {
  title: string;
  noteType: string;
  content: string;
  authorName: string;
  updatedAt: string;
}

/** 表格快照单元格：v 为计算值，f 为公式 */
interface SnapshotCell { v?: unknown; f?: string }

interface SheetSnapshot {
  sheetOrder?: string[];
  sheets?: Record<string, { name?: string; rowCount?: number; colCount?: number; cellData?: Record<string, Record<string, SnapshotCell>> }>;
}

function toDisplayValue(cell: SnapshotCell | undefined): string {
  if (!cell) return '';
  if (cell.v !== null && cell.v !== undefined && cell.v !== '') return String(cell.v);
  if (typeof cell.f === 'string') return `=${cell.f}`;
  return '';
}

function resolveUrl(url: string): string {
  if (!url) return url;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url)) return url;
  try {
    return new URL(url, window.location.origin).href;
  } catch {
    return url;
  }
}

/** 把表格快照 JSON 渲染成只读 HTML 表格（避免公开页加载 Univer 大包） */
function renderSheetTables(content: string): React.ReactNode {
  let snapshot: SheetSnapshot;
  try {
    snapshot = JSON.parse(content);
  } catch {
    return <div className="public-share-error">{i18n.t('share.sheetFormatError')}</div>;
  }
  const sheetOrder = snapshot.sheetOrder || Object.keys(snapshot.sheets || {});
  const sheets = snapshot.sheets || {};
  return (
    <>
      {sheetOrder.map((sheetId, index) => {
        const sheet = sheets[sheetId];
        if (!sheet) return null;
        const rowCount = sheet.rowCount ?? 0;
        const colCount = sheet.colCount ?? 0;
        const rows = Array.from({ length: rowCount }, (_, r) => (
          Array.from({ length: colCount }, (_, c) => toDisplayValue(sheet.cellData?.[String(r)]?.[String(c)]))
        ));
        return (
          <div key={sheetId} className="public-sheet-block">
            {(sheet.name || sheetOrder.length > 1) && (
              <div className="public-sheet-name">{sheet.name || `Sheet${index + 1}`}</div>
            )}
            <table className="public-sheet-table">
              <tbody>
                {rows.map((row, r) => (
                  <tr key={r}>
                    {row.map((value, c) => <td key={c}>{value}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            {rowCount === 0 && <div className="public-sheet-empty">{i18n.t('share.emptySheet')}</div>}
          </div>
        );
      })}
    </>
  );
}

export default function PublicSharePage() {
  const { token } = useParams<{ token: string }>();
  const { t, i18n } = useTranslation();
  const [state, setState] = useState<{ loading: boolean; error: string | null; note: PublicNote | null }>({
    loading: true,
    error: null,
    note: null,
  });

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setState({ loading: true, error: null, note: null });
      try {
        const res = await fetch(`/api/public/notes/${encodeURIComponent(token || '')}`);
        const body = await res.json();
        if (cancelled) return;
        if (!res.ok || body?.code !== 200 || !body?.data) {
          setState({ loading: false, error: body?.msg || t('share.linkInvalid'), note: null });
          return;
        }
        setState({ loading: false, error: null, note: body.data as PublicNote });
      } catch {
        if (!cancelled) setState({ loading: false, error: t('share.loadFailed'), note: null });
      }
    };
    load();
    return () => { cancelled = true; };
  }, [token]);

  const { loading, error, note } = state;

  // 公开页的站内相对图片/链接转绝对地址，保证未登录访客也能加载资源
  const fixContentUrls = (html: string) => {
    const container = document.createElement('div');
    container.innerHTML = html;
    container.querySelectorAll('img[src]').forEach((img) => {
      const src = img.getAttribute('src');
      if (src) img.setAttribute('src', resolveUrl(src));
    });
    container.querySelectorAll('a[href]').forEach((a) => {
      const href = a.getAttribute('href');
      if (href) a.setAttribute('href', resolveUrl(href));
    });
    return container.innerHTML;
  };

  return (
    <div className="public-share-page">
      <header className="public-share-header">
        <span className="public-share-brand">DeepNote</span>
        {note?.authorName && <span className="public-share-author">{t('share.byAuthor', { name: note.authorName })}</span>}
      </header>
      <main className="public-share-main">
        {loading && <div className="public-share-loading"><Spin size="large" /></div>}
        {!loading && error && (
          <div className="public-share-error">
            <h2>{error}</h2>
            <p>{t('share.notFoundHint')}</p>
          </div>
        )}
        {!loading && !error && note && (
          <article className="public-share-article">
            <h1 className="public-share-title">
              {note.noteType === 'spreadsheet' ? <TableOutlined /> : <FileTextOutlined />}
              <span>{note.title || t('home.noTitle')}</span>
            </h1>
            <div className="public-share-meta">{t('share.updatedAt', { time: note.updatedAt ? new Date(note.updatedAt).toLocaleString(i18n.language === 'en' ? 'en-US' : 'zh-CN') : '' })}</div>
            {note.noteType === 'spreadsheet' ? (
              renderSheetTables(note.content || '')
            ) : (
              <div
                className="public-share-content rich-text-content"
                dangerouslySetInnerHTML={{ __html: fixContentUrls(note.content || '') }}
              />
            )}
          </article>
        )}
      </main>
    </div>
  );
}
