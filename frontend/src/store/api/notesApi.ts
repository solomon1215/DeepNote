import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';

interface Result<T> {
  code: number;
  msg: string;
  data: T;
}

export interface Note {
  id: number;
  title: string;
  noteType: string;
  content: string;
  authorId: number;
  authorName: string;
  isFavorite: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  tags: { id: number; name: string; color: string }[];
}

export interface Collaborator {
  id: number;
  username: string;
  email: string;
  avatar: string | null;
}

const baseQuery = fetchBaseQuery({
  baseUrl: '/api',
  prepareHeaders: (headers) => {
    const token = localStorage.getItem('notebook-token');
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  },
});

const baseQueryWithResult = async (args: any, api: any, extraOptions: any) => {
  const result = await baseQuery(args, api, extraOptions);
  if (result.error) {
    return result;
  }
  const res = result.data as Result<any>;
  if (res.code !== 200) {
    return { error: { status: 'custom', data: res.msg } };
  }
  return { data: res.data };
};

export const notesApi = createApi({
  reducerPath: 'notesApi',
  baseQuery: baseQueryWithResult,
  tagTypes: ['Notes'],
  endpoints: (builder) => ({
    getNotes: builder.query<Note[], void>({
      query: () => '/notes',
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
    getFavoriteNotes: builder.query<Note[], void>({
      query: () => '/notes/favorites',
      providesTags: ['Notes'],
    }),
    getCollaboratedNotes: builder.query<Note[], void>({
      query: () => '/notes/collaborated',
      providesTags: ['Notes'],
    }),
    getArchivedNotes: builder.query<Note[], void>({
      query: () => '/notes/archived',
      providesTags: ['Notes'],
    }),
    toggleArchive: builder.mutation<Note, number>({
      query: (id) => ({ url: `/notes/${id}/archive`, method: 'PUT' }),
      invalidatesTags: ['Notes'],
    }),
    searchNotes: builder.query<Note[], string>({
      query: (keyword) => `/notes/search?keyword=${encodeURIComponent(keyword)}`,
      providesTags: ['Notes'],
    }),
    getCollaborators: builder.query<Collaborator[], number>({
      query: (noteId) => `/notes/${noteId}/collaborators`,
      providesTags: ['Notes'],
    }),
    addCollaborator: builder.mutation<Note, { noteId: number; email: string }>({
      query: ({ noteId, email }) => ({
        url: `/notes/${noteId}/collaborators`,
        method: 'POST',
        body: { email },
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
    getTrashNotes: builder.query<Note[], void>({
      query: () => '/notes/trash',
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
  }),
});

export const {
  useGetNotesQuery,
  useGetNoteQuery,
  useCreateNoteMutation,
  useUpdateNoteMutation,
  useDeleteNoteMutation,
  useToggleFavoriteMutation,
  useGetFavoriteNotesQuery,
  useGetCollaboratedNotesQuery,
  useGetArchivedNotesQuery,
  useToggleArchiveMutation,
  useSearchNotesQuery,
  useGetCollaboratorsQuery,
  useAddCollaboratorMutation,
  useRemoveCollaboratorMutation,
  useGetTrashNotesQuery,
  useRestoreNoteMutation,
  usePermanentDeleteNoteMutation,
} = notesApi;
