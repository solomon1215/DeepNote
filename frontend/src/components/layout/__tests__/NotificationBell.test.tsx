import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import NotificationBell from '../NotificationBell';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../i18n', () => ({
  default: { t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key) },
}));

const markRead = vi.fn(() => Promise.resolve());
const markAllRead = vi.fn(() => Promise.resolve());
let navigateSpy = vi.fn();

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return {
    ...actual,
    useNavigate: () => navigateSpy,
  };
});

vi.mock('../../../store/api/socialApi', () => ({
  useGetUnreadCountQuery: vi.fn(),
  useGetNotificationsQuery: vi.fn(),
  useMarkNotificationReadMutation: vi.fn(() => [markRead]),
  useMarkAllNotificationsReadMutation: vi.fn(() => [markAllRead, { isLoading: false }]),
}));

import { useGetUnreadCountQuery, useGetNotificationsQuery } from '../../../store/api/socialApi';

const mockedUnread = vi.mocked(useGetUnreadCountQuery);
const mockedNotifications = vi.mocked(useGetNotificationsQuery);

beforeEach(() => {
  localStorage.setItem('notebook-token', 'test-token');
  navigateSpy = vi.fn();
});

function renderBell() {
  return render(
    <MemoryRouter>
      <NotificationBell />
    </MemoryRouter>,
  );
}

const notifications = [
  { id: 1, userId: 9, actorId: 2, type: 'COMMENT' as const, noteId: 10, content: '这是一条评论', isRead: false, createdAt: new Date().toISOString(), actorName: 'lisi', noteTitle: '会议纪要' },
  { id: 2, userId: 9, actorId: 3, type: 'MENTION' as const, noteId: 11, content: '@你 看看', isRead: true, createdAt: new Date().toISOString(), actorName: 'wangwu', noteTitle: '周报' },
];

describe('NotificationBell', () => {
  it('显示未读角标并轮询', () => {
    mockedUnread.mockReturnValue({ data: 3 } as never);
    mockedNotifications.mockReturnValue({ data: { items: notifications, total: 2, page: 1, size: 10 } } as never);
    renderBell();

    expect(mockedUnread).toHaveBeenCalledWith(undefined, expect.objectContaining({ pollingInterval: 30000 }));
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('打开面板展示通知列表，点击未读项标记已读并跳转笔记', async () => {
    mockedUnread.mockReturnValue({ data: 1 } as never);
    mockedNotifications.mockReturnValue({ data: { items: notifications, total: 2, page: 1, size: 10 } } as never);
    const user = userEvent.setup();
    renderBell();

    await user.click(document.querySelector('.notification-bell') as HTMLElement);
    await waitFor(() => expect(document.querySelectorAll('.notification-item').length).toBe(2));
    const items = document.querySelectorAll('.notification-item');
    expect(items[0].textContent).toContain('notifications.COMMENT');
    expect(items[0].textContent).toContain('lisi');
    expect(items[1].textContent).toContain('notifications.MENTION');

    // 未读项带红点
    expect(document.querySelectorAll('.notification-item.is-unread').length).toBe(1);

    await user.click(items[0]);
    await waitFor(() => expect(markRead).toHaveBeenCalledWith(1));
    expect(navigateSpy).toHaveBeenCalledWith('/editor/10');
  });

  it('全部已读按钮触发 markAllRead', async () => {
    mockedUnread.mockReturnValue({ data: 0 } as never);
    mockedNotifications.mockReturnValue({ data: { items: [], total: 0, page: 1, size: 10 } } as never);
    const user = userEvent.setup();
    renderBell();

    await user.click(document.querySelector('.notification-bell') as HTMLElement);
    await waitFor(() => expect(screen.getByText('notifications.markAllRead')).toBeInTheDocument());
    await user.click(screen.getByText('notifications.markAllRead'));
    expect(markAllRead).toHaveBeenCalled();
  });

  it('未登录时不轮询未读数', () => {
    localStorage.removeItem('notebook-token');
    mockedUnread.mockReturnValue({ data: 0 } as never);
    mockedNotifications.mockReturnValue({ data: { items: [], total: 0, page: 1, size: 10 } } as never);
    renderBell();
    expect(mockedUnread).toHaveBeenCalledWith(undefined, expect.objectContaining({ skip: true }));
  });
});
