import { createSlice } from '@reduxjs/toolkit';
import type { PayloadAction } from '@reduxjs/toolkit';

interface AppState {
  sidebarExpanded: boolean;
  language: 'zh' | 'en';
  theme: 'light' | 'dark';
  currentPage: string;
}

const initialState: AppState = {
  sidebarExpanded: localStorage.getItem('notebook-sidebar-expanded') !== 'false',
  language: (localStorage.getItem('notebook-lang') as 'zh' | 'en') || 'zh',
  theme: (localStorage.getItem('notebook-theme') as 'light' | 'dark') || 'light',
  currentPage: 'home',
};

const appSlice = createSlice({
  name: 'app',
  initialState,
  reducers: {
    toggleSidebar(state) {
      state.sidebarExpanded = !state.sidebarExpanded;
      localStorage.setItem('notebook-sidebar-expanded', String(state.sidebarExpanded));
    },
    setSidebarExpanded(state, action: PayloadAction<boolean>) {
      // 仅切内存态（不落 localStorage），供移动端抽屉强制展开用
      state.sidebarExpanded = action.payload;
    },
    setLanguage(state, action: PayloadAction<'zh' | 'en'>) {
      state.language = action.payload;
      localStorage.setItem('notebook-lang', action.payload);
    },
    setTheme(state, action: PayloadAction<'light' | 'dark'>) {
      state.theme = action.payload;
      localStorage.setItem('notebook-theme', action.payload);
    },
    setCurrentPage(state, action: PayloadAction<string>) {
      state.currentPage = action.payload;
    },
  },
});

export const { toggleSidebar, setSidebarExpanded, setLanguage, setTheme, setCurrentPage } = appSlice.actions;
export default appSlice.reducer;
