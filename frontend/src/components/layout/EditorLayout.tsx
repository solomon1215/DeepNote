import React from 'react';
import { Outlet } from 'react-router-dom';
import EditorSidebar from '../notes/EditorSidebar';
import { EditorSaveProvider } from './EditorSaveContext';
import AiFloatingButton from '../ai/AiFloatingButton';
import PageLoading from './PageLoading';
import './EditorLayout.css';

const EditorLayout: React.FC = () => {
  return (
    <EditorSaveProvider>
      <div className="editor-layout">
        <EditorSidebar />
        <main className="editor-main">
          <React.Suspense fallback={<PageLoading />}>
            <Outlet />
          </React.Suspense>
        </main>
        <AiFloatingButton />
      </div>
    </EditorSaveProvider>
  );
};

export default EditorLayout;
