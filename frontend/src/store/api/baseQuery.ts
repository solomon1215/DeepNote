import { fetchBaseQuery } from '@reduxjs/toolkit/query/react';

interface Result<T> {
  code: number;
  msg: string;
  data: T;
}

const rawBaseQuery = fetchBaseQuery({
  baseUrl: '/api',
  prepareHeaders: (headers) => {
    const token = localStorage.getItem('notebook-token');
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    return headers;
  },
});

export function handleUnauthorized() {
  fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', keepalive: true }).catch(() => {});
  localStorage.removeItem('notebook-token');
  localStorage.removeItem('notebook-user');
  if (window.location.pathname !== '/login') {
    window.location.assign('/login');
  }
}

export const baseQueryWithResult = async (args: any, api: any, extraOptions: any) => {
  const result = await rawBaseQuery(args, api, extraOptions);
  if (result.error) {
    if (result.error.status === 401) {
      handleUnauthorized();
    }
    const body = result.error.data as Result<any> | undefined;
    if (body && typeof body.msg === 'string') {
      return { error: { status: result.error.status, data: body.msg } };
    }
    return result;
  }
  const res = result.data as Result<any>;
  if (res.code === 401) {
    handleUnauthorized();
    return { error: { status: 'custom', data: res.msg } };
  }
  if (res.code !== 200) {
    return { error: { status: 'custom', data: res.msg || '请求失败' } };
  }
  return { data: res.data };
};
