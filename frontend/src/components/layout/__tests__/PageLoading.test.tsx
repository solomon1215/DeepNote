import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import PageLoading from '../PageLoading';

describe('PageLoading', () => {
  it('固定最小高度并显示 antd 大号加载指示器', () => {
    const { container } = render(<PageLoading />);

    expect(container.querySelector('.ant-spin-lg')).toBeInTheDocument();
    expect(container.firstChild).toHaveStyle({ minHeight: '320px' });
  });
});
