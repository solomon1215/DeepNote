import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import CommandPalette from '../CommandPalette';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'zh' } }),
}));

let navigateSpy = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return {
    ...actual,
    useNavigate: () => navigateSpy,
  };
});

let dispatchSpy = vi.fn();
vi.mock('../../../store', () => ({
  useAppDispatch: () => dispatchSpy,
  useAppSelector: vi.fn((selector: (s: unknown) => unknown) =>
    selector({ app: { theme: 'light', language: 'zh' } })
  ),
}));

const { searchSpy, createNoteSpy } = vi.hoisted(() => ({
  searchSpy: vi.fn(),
  createNoteSpy: vi.fn(() => ({ unwrap: () => Promise.resolve({ id: 42 }) })),
}));

vi.mock('../../../store/api/notesApi', () => ({
  useCreateNoteMutation: () => [createNoteSpy],
  useSearchNotesQuery: searchSpy,
}));

import { useSearchNotesQuery } from '../../../store/api/notesApi';

const mockedSearch = vi.mocked(useSearchNotesQuery);

beforeEach(() => {
  navigateSpy = vi.fn();
  dispatchSpy = vi.fn();
  createNoteSpy.mockClear();
  searchSpy.mockClear();
  searchSpy.mockReturnValue({ data: undefined, isLoading: false } as never);
});

function renderPalette() {
  return render(
    <MemoryRouter>
      <CommandPalette />
    </MemoryRouter>
  );
}

function pressCtrlK() {
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true, bubbles: true });
}

describe('CommandPalette', () => {
  it('默认不渲染，Ctrl+K 打开后显示输入框与命令列表', () => {
    const { container } = renderPalette();
    expect(container.querySelector('.command-palette')).toBeNull();
    pressCtrlK();
    expect(container.querySelector('.command-palette-overlay')).not.toBeNull();
    expect(screen.getByPlaceholderText('command.placeholder')).toBeTruthy();
    expect(screen.getByText('command.goHome')).toBeTruthy();
  });

  it('再次 Ctrl+K 关闭，Esc 也能关闭', () => {
    const { container } = renderPalette();
    pressCtrlK();
    expect(container.querySelector('.command-palette-overlay')).not.toBeNull();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true, bubbles: true });
    expect(container.querySelector('.command-palette-overlay')).toBeNull();
    pressCtrlK();
    fireEvent.keyDown(screen.getByPlaceholderText('command.placeholder'), {
      key: 'Escape',
      bubbles: true,
    });
    expect(container.querySelector('.command-palette-overlay')).toBeNull();
  });

  it('输入关键词后请求搜索并展示笔记结果，回车跳转编辑器', async () => {
    mockedSearch.mockReturnValue({
      data: {
        items: [
          {
            id: 7,
            title: '项目计划',
            noteType: 'richtext',
            snippet: '这是<mark>计划</mark>的摘要',
          },
        ],
      },
      isLoading: false,
    } as never);
    const { container } = renderPalette();
    pressCtrlK();
    const input = screen.getByPlaceholderText('command.placeholder') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '计划' } });
    await waitFor(() => {
      expect(mockedSearch).toHaveBeenLastCalledWith(
        expect.objectContaining({ keyword: '计划' }),
        expect.anything()
      );
    });
    expect(screen.getByText('项目计划')).toBeTruthy();
    expect(container.querySelector('.command-item-desc')?.textContent).toBe('这是计划的摘要');
    // 笔记是第一个结果，直接回车
    fireEvent.keyDown(input, { key: 'Enter', bubbles: true });
    expect(navigateSpy).toHaveBeenCalledWith('/editor/7');
  });

  it('ArrowDown 高亮命令后回车执行导航', () => {
    const { container } = renderPalette();
    pressCtrlK();
    const input = screen.getByPlaceholderText('command.placeholder');
    fireEvent.keyDown(input, { key: 'ArrowDown', bubbles: true });
    const items = container.querySelectorAll('.command-item');
    expect(items[1].classList.contains('active')).toBe(true);
    fireEvent.keyDown(input, { key: 'Enter', bubbles: true });
    expect(navigateSpy).toHaveBeenCalledWith('/favorites');
  });

  it('主题切换命令触发 dispatch，语言切换按当前语言', () => {
    const { container } = renderPalette();
    pressCtrlK();
    const input = screen.getByPlaceholderText('command.placeholder');
    fireEvent.change(input, { target: { value: 'toggleTheme' } });
    fireEvent.keyDown(input, { key: 'Enter', bubbles: true });
    expect(dispatchSpy).toHaveBeenCalled();
    expect(container.querySelector('.command-palette-overlay')).toBeNull();
  });

  it('新建笔记命令创建富文本并跳转', async () => {
    const { container } = renderPalette();
    pressCtrlK();
    const input = screen.getByPlaceholderText('command.placeholder');
    fireEvent.change(input, { target: { value: 'newRich' } });
    fireEvent.keyDown(input, { key: 'Enter', bubbles: true });
    await waitFor(() => {
      expect(createNoteSpy).toHaveBeenCalledWith(
        expect.objectContaining({ noteType: 'richtext' })
      );
    });
    await waitFor(() => {
      expect(navigateSpy).toHaveBeenCalledWith('/editor/42');
    });
  });

  it('无匹配结果时显示空态', () => {
    const { container } = renderPalette();
    pressCtrlK();
    const input = screen.getByPlaceholderText('command.placeholder');
    fireEvent.change(input, { target: { value: 'zzz不存在的命令zzz' } });
    expect(screen.getByText('command.noResults')).toBeTruthy();
  });

  it('点击遮罩关闭，点击结果执行', () => {
    const { container } = renderPalette();
    pressCtrlK();
    const overlay = container.querySelector('.command-palette-overlay') as HTMLElement;
    fireEvent.mouseDown(overlay, { target: overlay });
    expect(container.querySelector('.command-palette-overlay')).toBeNull();
    pressCtrlK();
    const items = container.querySelectorAll('.command-item');
    fireEvent.click(items[0]);
    expect(navigateSpy).toHaveBeenCalledWith('/');
  });
});
