import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQueryWithResult } from './baseQuery';

export interface NoteComment {
  id: number;
  noteId: number;
  userId: number;
  content: string;
  replyToId: number | null;
  isDeleted?: boolean;
  createdAt: string;
  updatedAt: string;
  username: string;
  avatar: string | null;
  replyToUsername?: string | null;
}

export interface AppNotification {
  id: number;
  userId: number;
  actorId: number;
  type: 'COMMENT' | 'REPLY' | 'MENTION' | 'COLLAB_INVITE';
  noteId: number | null;
  content: string;
  isRead: boolean;
  createdAt: string;
  actorName: string;
  noteTitle: string | null;
}

/** 评论 + 站内通知：共用一个 api 实例，评论变更可联动失效通知缓存 */
export const socialApi = createApi({
  reducerPath: 'socialApi',
  baseQuery: baseQueryWithResult,
  tagTypes: ['Comments', 'CommentCount', 'Notifications'],
  endpoints: (builder) => ({
    getComments: builder.query<NoteComment[], number>({
      query: (noteId) => `/notes/${noteId}/comments`,
      providesTags: (_result, _err, noteId) => [{ type: 'Comments', id: noteId }],
    }),
    getCommentCount: builder.query<number, number>({
      query: (noteId) => `/notes/${noteId}/comments/count`,
      transformResponse: (res: { count: number }) => res.count,
      providesTags: (_result, _err, noteId) => [{ type: 'CommentCount', id: noteId }],
    }),
    addComment: builder.mutation<NoteComment, { noteId: number; content: string; replyToId?: number | null }>({
      query: ({ noteId, content, replyToId }) => ({
        url: `/notes/${noteId}/comments`,
        method: 'POST',
        body: { content, replyToId: replyToId ?? null },
      }),
      invalidatesTags: (_result, _err, { noteId }) => [
        { type: 'Comments', id: noteId },
        { type: 'CommentCount', id: noteId },
        'Notifications',
      ],
    }),
    deleteComment: builder.mutation<void, { noteId: number; commentId: number }>({
      query: ({ noteId, commentId }) => ({
        url: `/notes/${noteId}/comments/${commentId}`,
        method: 'DELETE',
      }),
      invalidatesTags: (_result, _err, { noteId }) => [
        { type: 'Comments', id: noteId },
        { type: 'CommentCount', id: noteId },
        'Notifications',
      ],
    }),
    getNotifications: builder.query<{ items: AppNotification[]; total: number; page: number; size: number }, { page: number; size: number }>({
      query: (params) => `/notifications?page=${params.page}&size=${params.size}`,
    }),
    getUnreadCount: builder.query<number, void>({
      query: () => '/notifications/unread-count',
      transformResponse: (res: { count: number }) => res.count,
      providesTags: ['Notifications'],
    }),
    markNotificationRead: builder.mutation<void, number>({
      query: (id) => ({ url: `/notifications/${id}/read`, method: 'PUT' }),
      invalidatesTags: ['Notifications'],
    }),
    markAllNotificationsRead: builder.mutation<void, void>({
      query: () => ({ url: '/notifications/read-all', method: 'PUT' }),
      invalidatesTags: ['Notifications'],
    }),
  }),
});

export const {
  useGetCommentsQuery,
  useGetCommentCountQuery,
  useAddCommentMutation,
  useDeleteCommentMutation,
  useGetNotificationsQuery,
  useGetUnreadCountQuery,
  useMarkNotificationReadMutation,
  useMarkAllNotificationsReadMutation,
} = socialApi;
