import TurndownService from 'turndown';

const turndownService = new TurndownService({
  headingStyle: 'atx',
  codeBlockStyle: 'fenced',
});

function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function sanitizeFilename(title: string): string {
  return title.replace(/[<>:"/\\|?*]/g, '_').substring(0, 100) || 'untitled';
}

export function exportAsMarkdown(title: string, html: string) {
  const markdown = turndownService.turndown(html);
  const content = `# ${title}\n\n${markdown}`;
  downloadFile(content, `${sanitizeFilename(title)}.md`, 'text/markdown');
}

export function exportAsHtml(title: string, html: string) {
  const fullHtml = `<!DOCTYPE html>
<html lang="zh">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 800px; margin: 0 auto; padding: 40px 20px; line-height: 1.6; color: #2d3748; }
    h1 { color: #1e3a5f; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px; }
    h2 { color: #2d3748; margin-top: 24px; }
    code { background: #f7fafc; padding: 2px 6px; border-radius: 4px; font-size: 0.9em; }
    pre { background: #f7fafc; padding: 16px; border-radius: 8px; overflow-x: auto; }
    blockquote { border-left: 4px solid #1e3a5f; margin: 0; padding-left: 16px; color: #718096; }
    a { color: #1e3a5f; }
  </style>
</head>
<body>
  <h1>${title}</h1>
  ${html}
</body>
</html>`;
  downloadFile(fullHtml, `${sanitizeFilename(title)}.html`, 'text/html');
}

export function exportAsPlainText(title: string, html: string) {
  const div = document.createElement('div');
  div.innerHTML = html;
  const text = div.textContent || div.innerText || '';
  const content = `${title}\n\n${text}`;
  downloadFile(content, `${sanitizeFilename(title)}.txt`, 'text/plain');
}
