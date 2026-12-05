export interface CodexFileCitation {
  path: string;
  kind?: string;
  purpose?: string;
}

/** Codex 的文件引用位于独立一行，参数值使用双引号。 */
export function parseCodexFileCitation(line: string): CodexFileCitation | undefined {
  const match = /^ {0,3}:codex-file-citation\{([^\r\n]*)\}[ \t]*$/.exec(line);
  if (!match || match[1].length > 4000) return;
  const attributes = new Map<string, string>();
  let rest = match[1].trim();
  while (rest) {
    const attr = /^([a-z_]+)="((?:[^"\\]|\\.)*)"(?:\s+|$)/.exec(rest);
    if (!attr || attributes.has(attr[1])) return;
    const value = attr[2].replace(/\\(["\\])/g, '$1');
    if (/[\x00-\x1f\x7f]/.test(value)) return;
    attributes.set(attr[1], value);
    rest = rest.slice(attr[0].length);
  }
  const path = attributes.get('path');
  if (!path || path.length > 1000 || !codexCitationBasename(path)) return;
  return { path, kind: attributes.get('artifact_kind'), purpose: attributes.get('purpose') };
}

export function codexCitationBasename(path: string) {
  return path.split(/[\\/]/).at(-1) || '';
}

export function codexFileCitations(text: string): CodexFileCitation[] {
  const citations: CodexFileCitation[] = [];
  let fence: { marker: string; length: number } | undefined;
  for (const line of text.split(/\r?\n/)) {
    const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (match && match[1][0] === fence.marker && match[1].length >= fence.length && !match[2].trim()) fence = undefined;
    } else if (match) {
      fence = { marker: match[1][0], length: match[1].length };
    } else {
      const entry = parseCodexFileCitation(line);
      if (entry) citations.push(entry);
    }
  }
  return citations;
}
