import React from 'react';
import { Outlet } from 'react-router-dom';
import CollapsibleSidebar from './CollapsibleSidebar';
import AiFloatingButton from '../ai/AiFloatingButton';
import './AppLayout.css';

const AppLayout: React.FC = () => {
  return (
    <div className="app-layout">
      <CollapsibleSidebar />
      <main className="app-main">
        <Outlet />
      </main>
      <AiFloatingButton />
    </div>
  );
};

export default AppLayout;
