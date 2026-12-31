import i18n from '../../i18n';
import React, { useState } from 'react';
import { Tooltip } from 'antd';
import { RobotOutlined } from '@ant-design/icons';
import './AiChat.css';

// AI 会话抽屉只在首次点开时加载，避免拖慢所有页面的首屏
const AiChatDrawer = React.lazy(() => import('./AiChatDrawer'));

const AiFloatingButton: React.FC = () => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [everOpened, setEverOpened] = useState(false);

  const openDrawer = () => {
    setEverOpened(true);
    setDrawerOpen(true);
  };

  return (
    <>
      <Tooltip title={i18n.t('ai.title')} placement="left">
        <button
          className={`ai-floating-btn ${drawerOpen ? 'ai-floating-btn-active' : ''}`}
          onClick={openDrawer}
          aria-label={i18n.t('ai.title')}
        >
          <RobotOutlined className="ai-floating-btn-icon" />
        </button>
      </Tooltip>
      {everOpened && (
        <React.Suspense fallback={null}>
          <AiChatDrawer
            open={drawerOpen}
            onClose={() => setDrawerOpen(false)}
          />
        </React.Suspense>
      )}
    </>
  );
};

export default AiFloatingButton;
