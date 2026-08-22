import { createSlice } from '@reduxjs/toolkit';
import type { PayloadAction } from '@reduxjs/toolkit';

interface AppState {
  sidebarExpanded: boolean;
  language: 'zh' | 'en';
  currentPage: string;
}

const initialState: AppState = {
  sidebarExpanded: localStorage.getItem('notebook-sidebar-expanded') !== 'false',
  language: (localStorage.getItem('notebook-lang') as 'zh' | 'en') || 'zh',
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
    setLanguage(state, action: PayloadAction<'zh' | 'en'>) {
      state.language = action.payload;
      localStorage.setItem('notebook-lang', action.payload);
    },
    setCurrentPage(state, action: PayloadAction<string>) {
      state.currentPage = action.payload;
    },
  },
});

export const { toggleSidebar, setLanguage, setCurrentPage } = appSlice.actions;
export default appSlice.reducer;
