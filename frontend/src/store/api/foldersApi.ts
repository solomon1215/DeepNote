import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQueryWithResult } from './baseQuery';

export interface Folder {
  id: number;
  userId: number;
  name: string;
  parentId: number | null;
  createdAt: string;
  updatedAt: string;
}

interface FolderRequest {
  name?: string;
  parentId?: number | null;
  newParentId?: number | null;
  moveToRoot?: boolean;
}

export const foldersApi = createApi({
  reducerPath: 'foldersApi',
  baseQuery: baseQueryWithResult,
  tagTypes: ['Folders'],
  endpoints: (builder) => ({
    getFolders: builder.query<Folder[], void>({
      query: () => '/folders',
      providesTags: ['Folders'],
    }),
    createFolder: builder.mutation<Folder, { name: string; parentId?: number | null }>({
      query: ({ name, parentId }) => ({
        url: '/folders',
        method: 'POST',
        body: { name, parentId: parentId ?? null },
      }),
      invalidatesTags: ['Folders'],
    }),
    renameFolder: builder.mutation<Folder, { id: number; name: string }>({
      query: ({ id, name }) => ({ url: `/folders/${id}`, method: 'PUT', body: { name } }),
      invalidatesTags: ['Folders'],
    }),
    moveFolder: builder.mutation<void, { id: number; newParentId?: number | null }>({
      query: ({ id, newParentId }) => ({
        url: `/folders/${id}`,
        method: 'PUT',
        body: newParentId == null ? { moveToRoot: true } : { newParentId },
      }),
      invalidatesTags: ['Folders'],
    }),
    deleteFolder: builder.mutation<void, number>({
      query: (id) => ({ url: `/folders/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Folders'],
    }),
  }),
});

export const {
  useGetFoldersQuery,
  useCreateFolderMutation,
  useRenameFolderMutation,
  useMoveFolderMutation,
  useDeleteFolderMutation,
} = foldersApi;

