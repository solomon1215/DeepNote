import React, { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { MenuOutlined } from '@ant-design/icons';
import { useDispatch } from 'react-redux';
import CollapsibleSidebar from './CollapsibleSidebar';
import MobileSidebarDrawer from './MobileSidebarDrawer';
import AiFloatingButton from '../ai/AiFloatingButton';
import CommandPalette from '../command/CommandPalette';
import PageLoading from './PageLoading';
import useIsMobile from '../../hooks/useIsMobile';
import { setSidebarExpanded } from '../../store/slices/appSlice';
import i18n from '../../i18n';
import './AppLayout.css';

const AppLayout: React.FC = () => {
  const isMobile = useIsMobile();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const dispatch = useDispatch();

  const openDrawer = () => {
    dispatch(setSidebarExpanded(true));
    setDrawerOpen(true);
  };

  return (
    <div className="app-layout">
      {!isMobile && <CollapsibleSidebar />}
      {isMobile && (
        <button
          className="mobile-hamburger"
          aria-label={i18n.t('editor.ariaOpenNav')}
          onClick={openDrawer}
        >
          <MenuOutlined />
        </button>
      )}
      <MobileSidebarDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        <CollapsibleSidebar />
      </MobileSidebarDrawer>
      <main className="app-main">
        <React.Suspense fallback={<PageLoading />}>
          <Outlet />
        </React.Suspense>
      </main>
      <AiFloatingButton />
      <CommandPalette />
    </div>
  );
};

export default AppLayout;
