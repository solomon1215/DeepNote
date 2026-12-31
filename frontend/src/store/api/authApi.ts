import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQueryWithResult } from './baseQuery';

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

export interface RegisterResponse {
  email: string;
  /** 验证邮件是否发送成功（false 时可稍后重新发送） */
  emailSent: boolean;
}

export const authApi = createApi({
  reducerPath: 'authApi',
  baseQuery: baseQueryWithResult,
  tagTypes: ['User'],
  endpoints: (builder) => ({
    login: builder.mutation<AuthResponse, { email: string; password: string }>({
      query: (body) => ({ url: '/auth/login', method: 'POST', body }),
    }),
    register: builder.mutation<RegisterResponse, { username: string; email: string; password: string }>({
      query: (body) => ({ url: '/auth/register', method: 'POST', body }),
    }),
    verifyEmail: builder.mutation<void, { token: string }>({
      query: (body) => ({ url: '/auth/verify-email', method: 'POST', body }),
    }),
    resendVerification: builder.mutation<void, { email: string }>({
      query: (body) => ({ url: '/auth/resend-verification', method: 'POST', body }),
    }),
    getProfile: builder.query<UserProfile, void>({
      query: () => '/user/profile',
      providesTags: ['User'],
    }),
    updateProfile: builder.mutation<UserProfile, Partial<UserProfile>>({
      query: (body) => ({ url: '/user/profile', method: 'PUT', body }),
      invalidatesTags: ['User'],
    }),
    uploadAvatar: builder.mutation<UserProfile, File>({
      query: (file) => {
        const body = new FormData();
        body.append('file', file);
        return { url: '/user/avatar', method: 'POST', body };
      },
      invalidatesTags: ['User'],
    }),
    removeAvatar: builder.mutation<UserProfile, void>({
      query: () => ({ url: '/user/avatar', method: 'DELETE' }),
      invalidatesTags: ['User'],
    }),
    changePassword: builder.mutation<void, { oldPassword: string; newPassword: string }>({
      query: (body) => ({ url: '/user/password', method: 'PUT', body }),
    }),
    forgotPassword: builder.mutation<void, { email: string }>({
      query: (body) => ({ url: '/auth/forgot-password', method: 'POST', body }),
    }),
    resetPassword: builder.mutation<void, { token: string; newPassword: string }>({
      query: (body) => ({ url: '/auth/reset-password', method: 'POST', body }),
    }),
  }),
});

export const {
  useLoginMutation,
  useRegisterMutation,
  useVerifyEmailMutation,
  useResendVerificationMutation,
  useGetProfileQuery,
  useUpdateProfileMutation,
  useUploadAvatarMutation,
  useRemoveAvatarMutation,
  useChangePasswordMutation,
  useForgotPasswordMutation,
  useResetPasswordMutation,
} = authApi;
