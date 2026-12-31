import { configureStore } from '@reduxjs/toolkit';
import type { TypedUseSelectorHook } from 'react-redux';
import { useDispatch, useSelector } from 'react-redux';
import appSlice from './slices/appSlice';
import { notesApi } from './api/notesApi';
import { authApi } from './api/authApi';
import { templatesApi } from './api/templatesApi';
import { tagsApi } from './api/tagsApi';
import { aiApi } from './api/aiApi';
import { versionsApi } from './api/versionsApi';
import { socialApi } from './api/socialApi';
import { foldersApi } from './api/foldersApi';
import { statsApi } from './api/statsApi';

export const store = configureStore({
  reducer: {
    app: appSlice,
    [notesApi.reducerPath]: notesApi.reducer,
    [authApi.reducerPath]: authApi.reducer,
    [templatesApi.reducerPath]: templatesApi.reducer,
    [tagsApi.reducerPath]: tagsApi.reducer,
    [aiApi.reducerPath]: aiApi.reducer,
    [versionsApi.reducerPath]: versionsApi.reducer,
    [socialApi.reducerPath]: socialApi.reducer,
    [foldersApi.reducerPath]: foldersApi.reducer,
    [statsApi.reducerPath]: statsApi.reducer,
  },
  middleware: (getDefault) =>
    getDefault().concat(notesApi.middleware, authApi.middleware, templatesApi.middleware, tagsApi.middleware, aiApi.middleware, versionsApi.middleware, socialApi.middleware, foldersApi.middleware, statsApi.middleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export const useAppDispatch: () => AppDispatch = useDispatch;
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;
