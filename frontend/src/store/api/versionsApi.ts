import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQueryWithResult } from './baseQuery';

export type VersionSource = 'MANUAL' | 'AUTO' | 'PRE_RESTORE';

export interface NoteVersion {
  id: number;
  noteId: number;
  versionNumber: number;
  title: string;
  content: string | null;
  source: VersionSource;
  summary: string;
  creatorName: string;
  charCount: number;
  createdAt: string;
}

export interface VersionCreateResult {
  created: boolean;
  message: string;
  version?: NoteVersion | null;
}

export const versionsApi = createApi({
  reducerPath: 'versionsApi',
  baseQuery: baseQueryWithResult,
  tagTypes: ['Versions'],
  endpoints: (builder) => ({
    getVersions: builder.query<NoteVersion[], number>({
      query: (noteId) => `/notes/${noteId}/versions`,
      providesTags: ['Versions'],
    }),
    getVersion: builder.query<NoteVersion, { noteId: number; versionId: number }>({
      query: ({ noteId, versionId }) => `/notes/${noteId}/versions/${versionId}`,
    }),
    createVersion: builder.mutation<VersionCreateResult, {
      noteId: number;
      title: string;
      content: string;
      source: 'MANUAL' | 'AUTO';
      summary?: string;
    }>({
      query: ({ noteId, ...body }) => ({
        url: `/notes/${noteId}/versions`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Versions'],
    }),
    restoreVersion: builder.mutation<NoteVersion, {
      noteId: number;
      versionId: number;
      currentTitle: string;
      currentContent: string;
    }>({
      query: ({ noteId, versionId, ...body }) => ({
        url: `/notes/${noteId}/versions/${versionId}/restore`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Versions'],
    }),
    deleteVersion: builder.mutation<void, { noteId: number; versionId: number }>({
      query: ({ noteId, versionId }) => ({
        url: `/notes/${noteId}/versions/${versionId}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['Versions'],
    }),
  }),
});

export const {
  useGetVersionsQuery,
  useGetVersionQuery,
  useCreateVersionMutation,
  useRestoreVersionMutation,
  useDeleteVersionMutation,
} = versionsApi;
