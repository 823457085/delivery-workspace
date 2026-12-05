import { parseAgentMarkdown, type MarkdownBlock, type MarkdownInline } from './markdown';

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function inlineHtml(nodes: MarkdownInline[]): string {
  return nodes.map(node => {
    const text = escapeHtml(node.text).replace(/\n/g, '<br>');
    switch (node.type) {
      case 'strong': return '<strong>' + (node.content ? inlineHtml(node.content) : text) + '</strong>';
      case 'emphasis': return '<em>' + text + '</em>';
      case 'code': return '<code>' + text + '</code>';
      case 'link': return '<a href="' + escapeHtml(node.href) + '">' + text + '</a>';
      case 'text': return text;
    }
  }).join('');
}

function blockHtml(block: MarkdownBlock): string {
  switch (block.type) {
    case 'heading': return '<h' + block.level + '>' + inlineHtml(block.content) + '</h' + block.level + '>';
    case 'paragraph': return '<p>' + inlineHtml(block.content) + '</p>';
    case 'quote': return '<blockquote>' + inlineHtml(block.content) + '</blockquote>';
    case 'code': return '<pre><code>' + escapeHtml(block.text) + '</code></pre>';
    case 'list': {
      const items = block.items.map(item => '<li>' + inlineHtml(item) + '</li>').join('');
      return block.ordered ? '<ol start="' + (block.start ?? 1) + '">' + items + '</ol>' : '<ul>' + items + '</ul>';
    }
    case 'table': {
      const headers = block.headers.map(cell => '<th>' + inlineHtml(cell) + '</th>').join('');
      const rows = block.rows.map(row => '<tr>' + row.map(cell => '<td>' + inlineHtml(cell) + '</td>').join('') + '</tr>').join('');
      return '<table><thead><tr>' + headers + '</tr></thead><tbody>' + rows + '</tbody></table>';
    }
    case 'file-citation': return '<p>' + escapeHtml(block.citation.path) + '</p>';
    case 'rule': return '<hr>';
  }
}

export async function copyMarkdownContents(source: string): Promise<'rich' | 'markdown'> {
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    const html = parseAgentMarkdown(source).map(blockHtml).join('');
    try {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([source], { type: 'text/plain' }),
      })]);
      return 'rich';
    } catch {
      // 有些环境只能写入纯文本。保留 Markdown 标记，粘贴到编辑器时仍可渲染。
    }
  }
  await navigator.clipboard.writeText(source);
  return 'markdown';
}
