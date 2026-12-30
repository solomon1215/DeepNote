import React from 'react';
import { Outlet } from 'react-router-dom';
import CollapsibleSidebar from './CollapsibleSidebar';
import AiFloatingButton from '../ai/AiFloatingButton';
import PageLoading from './PageLoading';
import './AppLayout.css';

const AppLayout: React.FC = () => {
  return (
    <div className="app-layout">
      <CollapsibleSidebar />
      <main className="app-main">
        <React.Suspense fallback={<PageLoading />}>
          <Outlet />
        </React.Suspense>
      </main>
      <AiFloatingButton />
    </div>
  );
};

export default AppLayout;
