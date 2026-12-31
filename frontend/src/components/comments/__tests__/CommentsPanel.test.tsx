import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import CommentsPanel from '../CommentsPanel';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, opts?: Record<string, string>) =>
    opts && 'name' in opts ? `${key}:${opts.name}` : key }),
}));

vi.mock('../../../store/api/socialApi', () => ({
  useGetCommentsQuery: vi.fn(),
  useAddCommentMutation: vi.fn(() => [vi.fn(() => Promise.resolve()), { isLoading: false }]),
  useDeleteCommentMutation: vi.fn(() => [vi.fn(() => Promise.resolve())]),
}));

vi.mock('../../../store/api/notesApi', () => ({
  useGetCollaboratorsQuery: vi.fn(),
}));

import { useGetCommentsQuery, useAddCommentMutation } from '../../../store/api/socialApi';
import { useGetCollaboratorsQuery } from '../../../store/api/notesApi';

const mockedGetComments = vi.mocked(useGetCommentsQuery);
const mockedGetCollaborators = vi.mocked(useGetCollaboratorsQuery);
const mockedAddComment = vi.mocked(useAddCommentMutation);

const comments = [
  {
    id: 1, noteId: 10, userId: 2, content: '请 @zhangsan 关注这里', replyToId: null,
    createdAt: '2026-12-31T10:00:00', updatedAt: '2026-12-31T10:00:00',
    username: 'lisi', avatar: null, replyToUsername: null,
  },
  {
    id: 2, noteId: 10, userId: 3, content: '收到', replyToId: 1,
    createdAt: '2026-12-31T10:05:00', updatedAt: '2026-12-31T10:05:00',
    username: 'wangwu', avatar: null, replyToUsername: 'lisi',
  },
];

function setup() {
  mockedGetComments.mockReturnValue({
    data: comments, isLoading: false, isError: false,
  } as never);
  mockedGetCollaborators.mockReturnValue({ data: [{ id: 2, username: 'zhangsan' }] } as never);
  const addSpy = vi.fn(() => Promise.resolve());
  mockedAddComment.mockReturnValue([addSpy as never, { isLoading: false }] as never);
  return { addSpy };
}

describe('CommentsPanel', () => {
  it('渲染评论列表并高亮 @ 提及', () => {
    setup();
    render(<CommentsPanel noteId={10} open onClose={vi.fn()} canComment authorName="author" />);

    expect(screen.getByText('lisi')).toBeInTheDocument();
    expect(screen.getByText('wangwu')).toBeInTheDocument();
    const mention = document.querySelector('.comment-mention');
    expect(mention?.textContent).toBe('@zhangsan');
    // 回复引用行
    expect(screen.getByText('comments.replyTo:lisi')).toBeInTheDocument();
  });

  it('输入 @ 后展示协作者建议，选择后插入 @用户名', async () => {
    const { addSpy } = setup();
    const user = userEvent.setup();
    render(<CommentsPanel noteId={10} open onClose={vi.fn()} canComment authorName="author" />);

    const input = screen.getByPlaceholderText('comments.placeholder');
    await user.type(input, '请 @zh');

    await waitFor(() => expect(document.querySelector('.mention-item')).not.toBeNull());
    expect(document.querySelector('.mention-item')?.textContent).toContain('zhangsan');

    await user.click(document.querySelector('.mention-item') as HTMLElement);
    const textarea = input as HTMLTextAreaElement;
    expect(textarea.value).toBe('请 @zhangsan ');

    await user.click(screen.getByText('comments.send'));
    await waitFor(() => expect(addSpy).toHaveBeenCalledTimes(1));
    expect(addSpy).toHaveBeenCalledWith(expect.objectContaining({ noteId: 10, content: '请 @zhangsan' }));
  });

  it('回复某条评论后发送携带 replyToId', async () => {
    const { addSpy } = setup();
    const user = userEvent.setup();
    render(<CommentsPanel noteId={10} open onClose={vi.fn()} canComment authorName="author" />);

    // 第一条评论（lisi）下的回复按钮
    const replyBtns = screen.getAllByText('comments.reply');
    await user.click(replyBtns[0]);
    expect(screen.getByText('comments.replyingTo:lisi')).toBeInTheDocument();

    const input = screen.getByPlaceholderText('comments.placeholder');
    await user.type(input, 'ok');
    await user.click(screen.getByText('comments.send'));

    await waitFor(() => expect(addSpy).toHaveBeenCalledWith(expect.objectContaining({ replyToId: 1 })));
  });
});
