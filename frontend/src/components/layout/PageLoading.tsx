import React from 'react';
import { Spin } from 'antd';

/** 路由/组件懒加载占位：固定最小高度，避免切换时布局跳动 */
const PageLoading: React.FC = () => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 320,
      width: '100%',
    }}
  >
    <Spin size="large" />
  </div>
);

export default PageLoading;
