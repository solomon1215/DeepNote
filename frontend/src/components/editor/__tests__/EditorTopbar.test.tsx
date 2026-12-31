import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import EditorTopbar from '../EditorTopbar';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function baseProps() {
  return {
    title: '测试',
    onTitleChange: vi.fn(),
    saveStatus: 'saved' as const,
    saving: false,
    onSave: vi.fn(),
    onBack: vi.fn(),
    onShare: vi.fn(),
    onExportPdf: vi.fn(),
  };
}

async function openExportMenu(user: ReturnType<typeof userEvent.setup>) {
  // 有导入项时按钮文案为 export.importExport（含导入），否则为 export.title
  await user.click(screen.getByRole('button', { name: /export\.(title|importExport)/ }));
  await waitFor(() => expect(document.querySelector('.ant-dropdown-menu')).toBeInTheDocument());
}

describe('EditorTopbar 导出菜单', () => {
  it('富文本模式只提供 Markdown 与 PDF，不出现 HTML/纯文本', async () => {
    const user = userEvent.setup();
    const props = baseProps();
    const onExportMarkdown = vi.fn();
    render(<EditorTopbar {...props} onExportMarkdown={onExportMarkdown} />);

    await openExportMenu(user);

    const items = Array.from(document.querySelectorAll('.ant-dropdown-menu-item')).map((el) => el.textContent?.trim());
    expect(items).toEqual(['export.markdown', 'export.pdf']);
    expect(screen.queryByText('export.html')).not.toBeInTheDocument();
    expect(screen.queryByText('export.plainText')).not.toBeInTheDocument();

    await user.click(screen.getByText('export.markdown'));
    expect(onExportMarkdown).toHaveBeenCalledTimes(1);

    await openExportMenu(user);
    await user.click(screen.getByText('export.pdf'));
    expect(props.onExportPdf).toHaveBeenCalledTimes(1);
  });

  it('表格模式只提供 Excel 与 PDF，不出现 Markdown/CSV', async () => {
    const user = userEvent.setup();
    const props = baseProps();
    const onExportXlsx = vi.fn();
    render(<EditorTopbar {...props} exportMode="spreadsheet" onExportXlsx={onExportXlsx} />);

    await openExportMenu(user);

    const items = Array.from(document.querySelectorAll('.ant-dropdown-menu-item')).map((el) => el.textContent?.trim());
    expect(items).toEqual(['export.excel', 'export.pdf']);
    expect(screen.queryByText('export.markdown')).not.toBeInTheDocument();
    expect(screen.queryByText('export.csv')).not.toBeInTheDocument();

    await user.click(screen.getByText('export.excel'));
    expect(onExportXlsx).toHaveBeenCalledTimes(1);
  });

  it('富文本导入菜单只提供 Markdown 导入，不出现 HTML', async () => {
    const user = userEvent.setup();
    const onImportMarkdown = vi.fn();
    render(
      <EditorTopbar
        {...baseProps()}
        onExportMarkdown={vi.fn()}
        importItems={[{ key: 'import-md', label: 'import.markdown', onClick: onImportMarkdown }]}
      />,
    );

    await openExportMenu(user);

    const items = Array.from(document.querySelectorAll('.ant-dropdown-menu-item')).map((el) => el.textContent?.trim());
    expect(items).toEqual(['export.markdown', 'export.pdf', 'import.markdown']);
    // 有导入项时按钮应显示“导入/导出”而非“导出”
    expect(screen.getByRole('button', { name: /export\.importExport/ })).toBeInTheDocument();
    expect(screen.queryByText('import.html')).not.toBeInTheDocument();

    await user.click(screen.getByText('import.markdown'));
    expect(onImportMarkdown).toHaveBeenCalledTimes(1);
  });

  it('表格导入菜单只提供 Excel 导入', async () => {
    const user = userEvent.setup();
    const onImportExcel = vi.fn();
    render(
      <EditorTopbar
        {...baseProps()}
        exportMode="spreadsheet"
        onExportXlsx={vi.fn()}
        importItems={[{ key: 'import-xlsx', label: 'import.excel', onClick: onImportExcel }]}
      />,
    );

    await openExportMenu(user);

    const items = Array.from(document.querySelectorAll('.ant-dropdown-menu-item')).map((el) => el.textContent?.trim());
    expect(items).toEqual(['export.excel', 'export.pdf', 'import.excel']);
    expect(screen.queryByText('import.markdown')).not.toBeInTheDocument();

    await user.click(screen.getByText('import.excel'));
    expect(onImportExcel).toHaveBeenCalledTimes(1);
  });
});
