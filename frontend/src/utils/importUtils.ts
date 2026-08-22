import { marked } from 'marked';

export interface ImportResult {
  title: string;
  content: string;
}

function extractTitle(content: string): string {
  const h1Match = content.match(/<h1[^>]*>(.*?)<\/h1>/i);
  if (h1Match) {
    const div = document.createElement('div');
    div.innerHTML = h1Match[1];
    return div.textContent || div.innerText || 'Untitled';
  }
  return 'Untitled';
}

function stripHtml(html: string): string {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div.textContent || div.innerText || '';
}

export async function importFromMarkdown(file: File): Promise<ImportResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const html = marked.parse(text) as string;
        const lines = text.split('\n').filter(l => l.trim());
        const title = lines.length > 0 ? lines[0].replace(/^#+\s*/, '').trim() : 'Untitled';
        resolve({ title, content: html });
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsText(file);
  });
}

export async function importFromHtml(file: File): Promise<ImportResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const html = e.target?.result as string;
        const title = extractTitle(html);
        resolve({ title, content: html });
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsText(file);
  });
}
