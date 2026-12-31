import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { MenuOutlined } from '@ant-design/icons';
import EditorSidebar from '../notes/EditorSidebar';
import { EditorSaveProvider } from './EditorSaveContext';
import MobileSidebarDrawer from './MobileSidebarDrawer';
import AiFloatingButton from '../ai/AiFloatingButton';
import CommandPalette from '../command/CommandPalette';
import PageLoading from './PageLoading';
import useIsMobile from '../../hooks/useIsMobile';
import i18n from '../../i18n';
import './EditorLayout.css';

const EditorLayout: React.FC = () => {
  const isMobile = useIsMobile();
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <EditorSaveProvider>
      <div className="editor-layout">
        {!isMobile && <EditorSidebar />}
        {isMobile && (
          <button
            className="mobile-hamburger"
            aria-label={i18n.t('editor.ariaOpenNoteList')}
            onClick={() => setDrawerOpen(true)}
          >
            <MenuOutlined />
          </button>
        )}
        <MobileSidebarDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)}>
          <EditorSidebar />
        </MobileSidebarDrawer>
        <main className="editor-main">
          <React.Suspense fallback={<PageLoading />}>
            <Outlet />
          </React.Suspense>
        </main>
        <AiFloatingButton />
        <CommandPalette />
      </div>
    </EditorSaveProvider>
  );
};

export default EditorLayout;
