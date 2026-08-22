import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';

interface Result<T> {
  code: number;
  msg: string;
  data: T;
}

export interface Template {
  id: number;
  name: string;
  description: string;
  content: string;
  category: string;
  icon: string;
  isSystem: boolean;
  authorId: number | null;
  createdAt: string;
  updatedAt: string;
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

export const templatesApi = createApi({
  reducerPath: 'templatesApi',
  baseQuery: baseQueryWithResult,
  tagTypes: ['Templates'],
  endpoints: (builder) => ({
    getTemplates: builder.query<Template[], void>({
      query: () => '/templates',
      providesTags: ['Templates'],
    }),
    getTemplate: builder.query<Template, number>({
      query: (id) => `/templates/${id}`,
      providesTags: (_result, _error, id) => [{ type: 'Templates', id }],
      forceRefetch: () => true,
    }),
    getCategories: builder.query<string[], void>({
      query: () => '/templates/categories',
    }),
    createTemplate: builder.mutation<Template, Partial<Template>>({
      query: (body) => ({ url: '/templates', method: 'POST', body }),
      invalidatesTags: ['Templates'],
    }),
    deleteTemplate: builder.mutation<void, number>({
      query: (id) => ({ url: `/templates/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Templates'],
    }),
    useTemplate: builder.mutation<any, number>({
      query: (id) => ({ url: `/templates/${id}/use`, method: 'POST' }),
    }),
    updateTemplate: builder.mutation<Template, { id: number; data: Partial<Template> }>({
      query: ({ id, data }) => ({ url: `/templates/${id}`, method: 'PUT', body: data }),
      invalidatesTags: ['Templates'],
    }),
  }),
});

export const {
  useGetTemplatesQuery,
  useGetTemplateQuery,
  useGetCategoriesQuery,
  useCreateTemplateMutation,
  useDeleteTemplateMutation,
  useUseTemplateMutation,
  useUpdateTemplateMutation,
} = templatesApi;
