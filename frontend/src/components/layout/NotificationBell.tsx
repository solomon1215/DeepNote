import React, { useState } from 'react';
import { Badge, Button, Empty, Popover, Spin } from 'antd';
import { BellOutlined, MessageOutlined, NotificationOutlined, TeamOutlined, UserSwitchOutlined } from '@ant-design/icons';
import i18n from '../../i18n';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useGetNotificationsQuery, useGetUnreadCountQuery, useMarkAllNotificationsReadMutation, useMarkNotificationReadMutation } from '../../store/api/socialApi';
import type { AppNotification } from '../../store/api/socialApi';
import './NotificationBell.css';

const TYPE_ICON: Record<AppNotification['type'], React.ReactNode> = {
  COMMENT: <MessageOutlined />,
  REPLY: <MessageOutlined />,
  MENTION: <UserSwitchOutlined />,
  COLLAB_INVITE: <TeamOutlined />,
};

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const diff = Date.now() - date.getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return i18n.t('time.justNow');
  if (minutes < 60) return i18n.t('time.minutesAgo', { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return i18n.t('time.hoursAgo', { n: hours });
  return date.toLocaleDateString(undefined, { month: '2-digit', day: '2-digit' });
}

export default function NotificationBell() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const loggedIn = typeof window !== 'undefined' && !!localStorage.getItem('notebook-token');

  // 未登录时不轮询
  const { data: unread = 0 } = useGetUnreadCountQuery(undefined, {
    skip: !loggedIn,
    pollingInterval: 30000,
  });
  const { data: pageData, isLoading } = useGetNotificationsQuery({ page: 1, size: 10 }, { skip: !open });
  const [markRead] = useMarkNotificationReadMutation();
  const [markAllRead, { isLoading: markingAll }] = useMarkAllNotificationsReadMutation();

  const openNotification = async (item: AppNotification) => {
    setOpen(false);
    if (!item.isRead) {
      markRead(item.id);
    }
    if (item.noteId) {
      navigate(`/editor/${item.noteId}`);
    }
  };

  const content = (
    <div className="notification-panel">
      <div className="notification-panel-header">
        <span>{t('notifications.title')}</span>
        <Button type="link" size="small" loading={markingAll} onClick={() => markAllRead()}>
          {t('notifications.markAllRead')}
        </Button>
      </div>
      <div className="notification-list">
        {isLoading ? (
          <div style={{ padding: 24, textAlign: 'center' }}>
            <Spin />
          </div>
        ) : !pageData || pageData.items.length === 0 ? (
          <Empty description={t('notifications.empty')} image={Empty.PRESENTED_IMAGE_SIMPLE} />
        ) : (
          pageData.items.map((item) => (
            <div
              key={item.id}
              className={`notification-item ${item.isRead ? 'is-read' : 'is-unread'}`}
              onClick={() => void openNotification(item)}
            >
              <span className={`notification-icon type-${item.type}`}>{TYPE_ICON[item.type] ?? <NotificationOutlined />}</span>
              <span className="notification-body">
                <span className="notification-text">
                  <b>{item.actorName}</b>
                  {t(`notifications.${item.type}`, { defaultValue: item.type })}
                  {item.noteTitle ? <>「{item.noteTitle}」</> : null}
                </span>
                {item.content && <span className="notification-content">{item.content}</span>}
                <span className="notification-time">{formatTime(item.createdAt)}</span>
              </span>
              {!item.isRead && <span className="notification-dot" />}
            </div>
          ))
        )}
      </div>
    </div>
  );

  return (
    <Popover
      content={content}
      trigger="click"
      placement="bottomRight"
      open={open}
      onOpenChange={setOpen}
      arrow={false}
      overlayClassName="notification-popover"
    >
      <span className="notification-bell" title={t('notifications.title')}>
        <Badge count={unread} size="small" offset={[-2, 2]}>
          <BellOutlined style={{ fontSize: 18 }} />
        </Badge>
      </span>
    </Popover>
  );
}
