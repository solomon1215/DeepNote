import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';

interface Result<T> {
  code: number;
  msg: string;
  data: T;
}

export interface Tag {
  id: number;
  name: string;
  color: string;
  userId?: number;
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

export const tagsApi = createApi({
  reducerPath: 'tagsApi',
  baseQuery: baseQueryWithResult,
  tagTypes: ['Tags'],
  endpoints: (builder) => ({
    getTags: builder.query<Tag[], void>({
      query: () => '/tags',
      providesTags: ['Tags'],
    }),
    createTag: builder.mutation<Tag, { name: string; color: string }>({
      query: (body) => ({ url: '/tags', method: 'POST', body }),
      invalidatesTags: ['Tags'],
    }),
    updateTag: builder.mutation<Tag, { id: number; name: string; color: string }>({
      query: ({ id, ...body }) => ({ url: `/tags/${id}`, method: 'PUT', body }),
      invalidatesTags: ['Tags'],
    }),
    deleteTag: builder.mutation<void, number>({
      query: (id) => ({ url: `/tags/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Tags'],
    }),
  }),
});

export const {
  useGetTagsQuery,
  useCreateTagMutation,
  useUpdateTagMutation,
  useDeleteTagMutation,
} = tagsApi;
