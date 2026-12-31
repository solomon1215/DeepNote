import React from 'react';
import { Button, Dropdown, Tooltip } from 'antd';
import {
  SaveOutlined,
  ShareAltOutlined,
  ExportOutlined,
  SwapOutlined,
  ArrowLeftOutlined,
  ImportOutlined,
  FileMarkdownOutlined,
  FileExcelOutlined,
  FilePdfOutlined,
  HistoryOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { MenuProps } from 'antd';
import useIsMobile from '../../hooks/useIsMobile';
import './EditorTopbar.css';

interface EditorTopbarProps {
  title: string;
  onTitleChange: (title: string) => void;
  saveStatus: 'saved' | 'saving' | 'unsaved';
  saving: boolean;
  onSave: () => void;
  onBack: () => void;
  onShare: () => void;
  onShowVersions?: () => void;
  onExportMarkdown?: () => void;
  onExportPdf: () => void;
  onExportXlsx?: () => void;
  exportMode?: 'richText' | 'spreadsheet';
  importItems?: MenuProps['items'];
  readOnly?: boolean;
  hideSaveStatus?: boolean;
  titlePlaceholder?: string;
  children?: React.ReactNode;
  extra?: React.ReactNode;
}

export default function EditorTopbar({
  title,
  onTitleChange,
  saveStatus,
  saving,
  onSave,
  onBack,
  onShare,
  onShowVersions,
  onExportMarkdown,
  onExportPdf,
  onExportXlsx,
  exportMode = 'richText',
  importItems,
  readOnly = false,
  hideSaveStatus,
  titlePlaceholder,
  children,
  extra,
}: EditorTopbarProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const exportMenuItems: MenuProps['items'] = [];
  if (exportMode === 'spreadsheet') {
    if (onExportXlsx) {
      exportMenuItems.push({
        key: 'export-xlsx',
        icon: <FileExcelOutlined />,
        label: t('export.excel'),
        onClick: onExportXlsx,
      });
    }
  } else if (onExportMarkdown) {
    exportMenuItems.push({
      key: 'export-md',
      icon: <FileMarkdownOutlined />,
      label: t('export.markdown'),
      onClick: onExportMarkdown,
    });
  }
  exportMenuItems.push({
    key: 'export-pdf',
    icon: <FilePdfOutlined />,
    label: t('export.pdf'),
    onClick: onExportPdf,
  });
  if (importItems && importItems.length) {
    exportMenuItems.push({ type: 'divider' as const }, ...importItems);
  }

  return (
    <div className="editor-topbar">
      <Button
        type="text"
        icon={<ArrowLeftOutlined />}
        onClick={onBack}
        style={{ marginRight: 8 }}
      />
      <input
        className="editor-title-input"
        value={title}
        readOnly={readOnly}
        onChange={(e) => onTitleChange(e.target.value)}
        placeholder={titlePlaceholder || t('editor.titlePlaceholder') || 'Untitled'}
      />
      {children && <div className="editor-tags">{children}</div>}
      <div className="editor-topbar-right">
        {extra}
        {!hideSaveStatus && !readOnly && (
          <>
            <span className={`save-dot ${saveStatus}`} />
            <span className="save-text">
              {saveStatus === 'saved' ? t('editor.saved') : saveStatus === 'saving' ? t('editor.saving') : t('editor.unsaved')}
            </span>
          </>
        )}
        {onShowVersions && (
          <Tooltip title={t('editor.toolHistory')}>
            <Button icon={<HistoryOutlined />} aria-label={t('editor.ariaVersions')} onClick={onShowVersions} />
          </Tooltip>
        )}
        <Dropdown menu={{ items: exportMenuItems }} trigger={['click']}>
          <Tooltip title={importItems?.length ? t('export.importExport') : t('export.title')}>
            <Button
              icon={importItems?.length ? <SwapOutlined /> : <ExportOutlined />}
              aria-label={importItems?.length ? t('export.importExport') : t('export.title')}
            />
          </Tooltip>
        </Dropdown>
        <Tooltip title={t('editor.share')}>
          <Button icon={<ShareAltOutlined />} aria-label={t('editor.share')} onClick={onShare} />
        </Tooltip>
        {!readOnly && (
          <Button
            type="primary"
            icon={<SaveOutlined />}
            onClick={onSave}
            loading={saving}
          >
            {/* 移动端顶栏空间有限，保存改为纯图标 */}
            {isMobile ? null : t('editor.save')}
          </Button>
        )}
      </div>
    </div>
  );
}
