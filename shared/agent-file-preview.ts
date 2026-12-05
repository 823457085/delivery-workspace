export function agentFilePreviewKind(name: string) {
  if (/\.xlsx$/i.test(name)) return 'workbook';
  if (/\.(?:md|markdown)$/i.test(name)) return 'markdown';
}

export type AgentFilePreview =
  | { kind: 'markdown'; content: string; truncated: boolean }
  | { kind: 'workbook'; sheets: string[]; sheetIndex: number; columns: string[];
    rows: { number: number; cells: string[] }[]; truncated: boolean };
