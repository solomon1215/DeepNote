import React from 'react';
import { Button, Dropdown } from 'antd';
import {
  SaveOutlined,
  ShareAltOutlined,
  ExportOutlined,
  ArrowLeftOutlined,
  ImportOutlined,
  FileMarkdownOutlined,
  FileExcelOutlined,
  Html5Outlined,
  FileTextOutlined,
  HistoryOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { MenuProps } from 'antd';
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
  onExportMarkdown: () => void;
  onExportHtml: () => void;
  onExportPlainText: () => void;
  onExportXlsx?: () => void;
  onExportCsv?: () => void;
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
  onExportHtml,
  onExportPlainText,
  onExportXlsx,
  onExportCsv,
  exportMode = 'richText',
  importItems,
  readOnly = false,
  hideSaveStatus,
  titlePlaceholder,
  children,
  extra,
}: EditorTopbarProps) {
  const { t } = useTranslation();

  const spreadsheetExportItems: NonNullable<MenuProps['items']> = [];
  if (exportMode === 'spreadsheet') {
    if (onExportXlsx) {
      spreadsheetExportItems.push({
        key: 'export-xlsx',
        icon: <FileExcelOutlined />,
        label: t('export.excel'),
        onClick: onExportXlsx,
      });
    }
    if (onExportCsv) {
      spreadsheetExportItems.push({
        key: 'export-csv',
        icon: <FileTextOutlined />,
        label: t('export.csv'),
        onClick: onExportCsv,
      });
    }
  }

  const exportMenuItems: MenuProps['items'] = [
    ...spreadsheetExportItems,
    ...(spreadsheetExportItems.length ? [{ type: 'divider' as const }] : []),
    {
      key: 'export-md',
      icon: <FileMarkdownOutlined />,
      label: t('export.markdown'),
      onClick: onExportMarkdown,
    },
    {
      key: 'export-html',
      icon: <Html5Outlined />,
      label: t('export.html'),
      onClick: onExportHtml,
    },
    {
      key: 'export-txt',
      icon: <FileTextOutlined />,
      label: t('export.plainText'),
      onClick: onExportPlainText,
    },
    ...(importItems && importItems.length ? [{ type: 'divider' as const }, ...importItems] : []),
  ];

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
              {saveStatus === 'saved' ? '已保存' : saveStatus === 'saving' ? '保存中...' : '未保存'}
            </span>
          </>
        )}
        {onShowVersions && (
          <Button icon={<HistoryOutlined />} onClick={onShowVersions}>时光机</Button>
        )}
        <Dropdown menu={{ items: exportMenuItems }} trigger={['click']}>
          <Button icon={<ExportOutlined />}>{t('export.title')}</Button>
        </Dropdown>
        <Button icon={<ShareAltOutlined />} onClick={onShare}>{t('editor.share')}</Button>
        {!readOnly && (
          <Button
            type="primary"
            icon={<SaveOutlined />}
            onClick={onSave}
            loading={saving}
          >
            {t('editor.save')}
          </Button>
        )}
      </div>
    </div>
  );
}
