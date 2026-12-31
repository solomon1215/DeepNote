import React, { useEffect } from 'react';
import { Drawer } from 'antd';
import { useLocation } from 'react-router-dom';
import './MobileSidebarDrawer.css';

interface MobileSidebarDrawerProps {
  open: boolean;
  onClose: () => void;
  /** 抽屉内容（复用现有侧边栏组件，不复制代码） */
  children: React.ReactNode;
}

/**
 * 移动端侧边栏抽屉：≤768px 时由汉堡按钮唤起，
 * 路由变化后自动收起（切换页面即关闭，符合移动端习惯）。
 */
const MobileSidebarDrawer: React.FC<MobileSidebarDrawerProps> = ({ open, onClose, children }) => {
  const location = useLocation();

  useEffect(() => {
    if (open) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      placement="left"
      width={280}
      closable={false}
      styles={{ body: { padding: 0 } }}
      className="mobile-sidebar-drawer"
    >
      {children}
    </Drawer>
  );
};

export default MobileSidebarDrawer;
