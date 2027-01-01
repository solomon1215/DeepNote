import React from 'react';
import { Drawer, Empty, Spin } from 'antd';
import { FileTextOutlined, TableOutlined, LinkOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useGetBacklinksQuery } from '../../store/api/notesApi';
import './BacklinksPanel.css';

interface BacklinksPanelProps {
  noteId: number;
  open: boolean;
  onClose: () => void;
}

/** 反向链接面板：列出链接到当前笔记的其他笔记 */
const BacklinksPanel: React.FC<BacklinksPanelProps> = ({ noteId, open, onClose }) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { data: backlinks, isFetching } = useGetBacklinksQuery(noteId, {
    skip: !open,
    refetchOnMountOrArgChange: true,
  });

  const handleClick = (id: number) => {
    onClose();
    navigate(`/editor/${id}`);
  };

  return (
    <Drawer
      title={
        <span className="backlinks-title">
          <LinkOutlined />
          {t('backlink.title')}
          {backlinks && <span className="backlinks-count">{backlinks.length}</span>}
        </span>
      }
      placement="right"
      width={340}
      open={open}
      onClose={onClose}
      destroyOnClose
    >
      {isFetching && !backlinks ? (
        <div className="backlinks-loading">
          <Spin />
        </div>
      ) : (backlinks ?? []).length === 0 ? (
        <Empty
          description={t('backlink.empty')}
          image={Empty.PRESENTED_IMAGE_SIMPLE}
        />
      ) : (
        <div className="backlinks-list">
          {(backlinks ?? []).map((item) => (
            <div
              key={item.id}
              className="backlinks-item"
              onClick={() => handleClick(item.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleClick(item.id);
              }}
            >
              <span className="backlinks-item-icon">
                {item.noteType === 'spreadsheet' ? <TableOutlined /> : <FileTextOutlined />}
              </span>
              <span className="backlinks-item-body">
                <span className="backlinks-item-title">{item.title || t('backlink.untitled')}</span>
                {item.snippet && <span className="backlinks-item-snippet">{item.snippet}</span>}
                <span className="backlinks-item-time">
                  {item.updatedAt
                    ? new Date(item.updatedAt).toLocaleString(i18n.language === 'en' ? 'en-US' : 'zh-CN')
                    : ''}
                </span>
              </span>
            </div>
          ))}
        </div>
      )}
      <p className="backlinks-hint">{t('backlink.hint')}</p>
    </Drawer>
  );
};

export default BacklinksPanel;
