import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQueryWithResult } from './baseQuery';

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

export const templatesApi = createApi({
  reducerPath: 'templatesApi',
  baseQuery: baseQueryWithResult,
  tagTypes: ['Templates'],
  endpoints: (builder) => ({
    getTemplates: builder.query<Template[], string>({
      query: (lang) => `/templates?lang=${encodeURIComponent(lang)}`,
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
    useTemplate: builder.mutation<any, { id: number; lang: string }>({
      query: ({ id, lang }) => ({ url: `/templates/${id}/use?lang=${encodeURIComponent(lang)}`, method: 'POST' }),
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
