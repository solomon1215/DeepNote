import React, { useState } from 'react';
import { Tooltip } from 'antd';
import { RobotOutlined } from '@ant-design/icons';
import AiChatDrawer from './AiChatDrawer';
import './AiChat.css';

const AiFloatingButton: React.FC = () => {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <>
      <Tooltip title="AI 写作助手" placement="left">
        <button
          className={`ai-floating-btn ${drawerOpen ? 'ai-floating-btn-active' : ''}`}
          onClick={() => setDrawerOpen(true)}
          aria-label="AI 写作助手"
        >
          <RobotOutlined className="ai-floating-btn-icon" />
        </button>
      </Tooltip>
      <AiChatDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
      />
    </>
  );
};

export default AiFloatingButton;
