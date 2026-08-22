import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';

interface Result<T> {
  code: number;
  msg: string;
  data: T;
}

export interface UserProfile {
  id: number;
  username: string;
  email: string;
  avatar: string | null;
}

interface AuthResponse {
  token: string;
  user: UserProfile;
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

export const authApi = createApi({
  reducerPath: 'authApi',
  baseQuery: baseQueryWithResult,
  tagTypes: ['User'],
  endpoints: (builder) => ({
    login: builder.mutation<AuthResponse, { email: string; password: string }>({
      query: (body) => ({ url: '/auth/login', method: 'POST', body }),
    }),
    register: builder.mutation<AuthResponse, { username: string; email: string; password: string }>({
      query: (body) => ({ url: '/auth/register', method: 'POST', body }),
    }),
    getProfile: builder.query<UserProfile, void>({
      query: () => '/user/profile',
      providesTags: ['User'],
    }),
    updateProfile: builder.mutation<UserProfile, Partial<UserProfile>>({
      query: (body) => ({ url: '/user/profile', method: 'PUT', body }),
      invalidatesTags: ['User'],
    }),
    changePassword: builder.mutation<void, { oldPassword: string; newPassword: string }>({
      query: (body) => ({ url: '/user/password', method: 'PUT', body }),
    }),
  }),
});

export const {
  useLoginMutation,
  useRegisterMutation,
  useGetProfileQuery,
  useUpdateProfileMutation,
  useChangePasswordMutation,
} = authApi;
