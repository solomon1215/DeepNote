import { configureStore } from '@reduxjs/toolkit';
import type { TypedUseSelectorHook } from 'react-redux';
import { useDispatch, useSelector } from 'react-redux';
import appSlice from './slices/appSlice';
import { notesApi } from './api/notesApi';
import { authApi } from './api/authApi';
import { templatesApi } from './api/templatesApi';
import { tagsApi } from './api/tagsApi';

export const store = configureStore({
  reducer: {
    app: appSlice,
    [notesApi.reducerPath]: notesApi.reducer,
    [authApi.reducerPath]: authApi.reducer,
    [templatesApi.reducerPath]: templatesApi.reducer,
    [tagsApi.reducerPath]: tagsApi.reducer,
  },
  middleware: (getDefault) =>
    getDefault().concat(notesApi.middleware, authApi.middleware, templatesApi.middleware, tagsApi.middleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export const useAppDispatch: () => AppDispatch = useDispatch;
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;
