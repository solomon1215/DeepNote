import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQueryWithResult } from './baseQuery';

export interface Note {
  id: number;
  title: string;
  noteType: string;
  content: string;
  authorId: number;
  authorName: string;
  isFavorite: boolean;
  isPinned?: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  tags: { id: number; name: string; color: string }[];
  myPermission?: 'OWNER' | 'ADMIN' | 'EDIT' | 'VIEW' | null;
  snippet?: string;
  relevanceScore?: number;
  shareEnabled?: boolean;
  shareToken?: string;
  folderId?: number | null;
}

export interface NotePage {
  items: Note[];
  total: number;
  page: number;
  size: number;
  totalPages: number;
}

export interface NotePageParams {
  page?: number;
  size?: number;
}

export interface GetNotesParams extends NotePageParams {
  sort?: 'updated' | 'created';
  folderId?: number;
}

export interface SearchNotesParams extends NotePageParams {
  keyword: string;
}

export interface Collaborator {
  id: number;
  username: string;
  email: string;
  avatar: string | null;
  permission?: 'VIEW' | 'EDIT' | 'ADMIN';
}

export const notesApi = createApi({
  reducerPath: 'notesApi',
  baseQuery: baseQueryWithResult,
  tagTypes: ['Notes'],
  endpoints: (builder) => ({
    getNotes: builder.query<NotePage, GetNotesParams | void>({
      query: (params) => ({
        url: '/notes',
        params: {
          page: params?.page ?? 1,
          size: params?.size ?? 20,
          sort: params?.sort ?? 'updated',
          ...(params?.folderId ? { folderId: params.folderId } : {}),
        },
      }),
      providesTags: ['Notes'],
    }),
    getNote: builder.query<Note, number>({
      query: (id) => `/notes/${id}`,
      providesTags: (_result, _error, id) => [{ type: 'Notes', id }],
    }),
    createNote: builder.mutation<Note, Partial<Note>>({
      query: (body) => ({ url: '/notes', method: 'POST', body }),
      invalidatesTags: ['Notes'],
    }),
    updateNote: builder.mutation<Note, { id: number; data: Partial<Note> }>({
      query: ({ id, data }) => ({ url: `/notes/${id}`, method: 'PUT', body: data }),
      invalidatesTags: (_result, _error, { id }) => ['Notes', { type: 'Notes', id }],
    }),
    deleteNote: builder.mutation<void, number>({
      query: (id) => ({ url: `/notes/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Notes'],
    }),
    toggleFavorite: builder.mutation<Note, number>({
      query: (id) => ({ url: `/notes/${id}/favorite`, method: 'PUT' }),
      invalidatesTags: ['Notes'],
    }),
    togglePinned: builder.mutation<Note, number>({
      query: (id) => ({ url: `/notes/${id}/pin`, method: 'PUT' }),
      invalidatesTags: ['Notes'],
    }),
    updateShareSettings: builder.mutation<Note, { id: number; enabled: boolean }>({
      query: ({ id, enabled }) => ({ url: `/notes/${id}/share`, method: 'PUT', body: { enabled } }),
      invalidatesTags: (_r, _e, { id }) => ['Notes', { type: 'Notes', id }],
    }),
    moveNoteToFolder: builder.mutation<Note, { id: number; folderId: number | null }>({
      query: ({ id, folderId }) => ({
        url: `/notes/${id}/folder`,
        method: 'PUT',
        body: { folderId },
      }),
      invalidatesTags: ['Notes'],
    }),
    getFavoriteNotes: builder.query<NotePage, NotePageParams | void>({
      query: (params) => ({
        url: '/notes/favorites',
        params: { page: params?.page ?? 1, size: params?.size ?? 20 },
      }),
      providesTags: ['Notes'],
    }),
    getCollaboratedNotes: builder.query<NotePage, NotePageParams | void>({
      query: (params) => ({
        url: '/notes/collaborated',
        params: { page: params?.page ?? 1, size: params?.size ?? 20 },
      }),
      providesTags: ['Notes'],
    }),
    getArchivedNotes: builder.query<NotePage, NotePageParams | void>({
      query: (params) => ({
        url: '/notes/archived',
        params: { page: params?.page ?? 1, size: params?.size ?? 20 },
      }),
      providesTags: ['Notes'],
    }),
    toggleArchive: builder.mutation<Note, number>({
      query: (id) => ({ url: `/notes/${id}/archive`, method: 'PUT' }),
      invalidatesTags: ['Notes'],
    }),
    searchNotes: builder.query<NotePage, SearchNotesParams>({
      query: ({ keyword, page = 1, size = 20 }) => ({
        url: '/notes/search',
        params: { keyword, page, size },
      }),
      providesTags: ['Notes'],
    }),
    getCollaborators: builder.query<Collaborator[], number>({
      query: (noteId) => `/notes/${noteId}/collaborators`,
      providesTags: ['Notes'],
    }),
    addCollaborator: builder.mutation<Note, { noteId: number; email: string; permission?: string }>({
      query: ({ noteId, email, permission }) => ({
        url: `/notes/${noteId}/collaborators`,
        method: 'POST',
        body: { email, permission },
      }),
      invalidatesTags: ['Notes'],
    }),
    updateCollaboratorPermission: builder.mutation<void, { noteId: number; collaboratorId: number; permission: string }>({
      query: ({ noteId, collaboratorId, permission }) => ({
        url: `/notes/${noteId}/collaborators/${collaboratorId}`,
        method: 'PUT',
        body: { permission },
      }),
      invalidatesTags: ['Notes'],
    }),
    removeCollaborator: builder.mutation<void, { noteId: number; collaboratorId: number }>({
      query: ({ noteId, collaboratorId }) => ({
        url: `/notes/${noteId}/collaborators/${collaboratorId}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Notes'],
    }),
    getTrashNotes: builder.query<NotePage, NotePageParams | void>({
      query: (params) => ({
        url: '/notes/trash',
        params: { page: params?.page ?? 1, size: params?.size ?? 20 },
      }),
      providesTags: ['Notes'],
    }),
    restoreNote: builder.mutation<Note, number>({
      query: (id) => ({ url: `/notes/${id}/restore`, method: 'PUT' }),
      invalidatesTags: ['Notes'],
    }),
    permanentDeleteNote: builder.mutation<void, number>({
      query: (id) => ({ url: `/notes/${id}/permanent`, method: 'DELETE' }),
      invalidatesTags: ['Notes'],
    }),
    getBacklinks: builder.query<Backlink[], number>({
      query: (id) => `/notes/${id}/backlinks`,
    }),
  }),
});

/** 反向链接条目：链接到当前笔记的其他笔记 */
export interface Backlink {
  id: number;
  title: string;
  noteType: string;
  snippet: string | null;
  updatedAt: string;
}

export const {
  useGetNotesQuery,
  useGetNoteQuery,
  useCreateNoteMutation,
  useUpdateNoteMutation,
  useDeleteNoteMutation,
  useToggleFavoriteMutation,
  useTogglePinnedMutation,
  useUpdateShareSettingsMutation,
  useMoveNoteToFolderMutation,
  useGetFavoriteNotesQuery,
  useGetCollaboratedNotesQuery,
  useGetArchivedNotesQuery,
  useToggleArchiveMutation,
  useSearchNotesQuery,
  useGetBacklinksQuery,
  useGetCollaboratorsQuery,
  useAddCollaboratorMutation,
  useUpdateCollaboratorPermissionMutation,
  useRemoveCollaboratorMutation,
  useGetTrashNotesQuery,
  useRestoreNoteMutation,
  usePermanentDeleteNoteMutation,
} = notesApi;
