import React from 'react'
import { T3Select } from '@/components/ui/T3Select'
import { cn } from '@/lib/class-names'
import { DeliveryEmpty } from '../../components/DeliveryPrimitives'
import type { GitFileItem } from './GitCommitAndChangesPane'

export function ProjectGitDiffPane({
  files,
  selectedFile,
  diffText,
  diffLoading,
  onSelectFile
}: {
  files: GitFileItem[]
  selectedFile: { path: string; staged: boolean } | null
  diffText: string
  diffLoading: boolean
  onSelectFile: (file: { path: string; staged: boolean }) => void
}): React.JSX.Element {
  return (
    <div className="flex flex-col gap-3">
      {files.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <T3Select
            value={selectedFile?.path || ''}
            onValueChange={(filePath) => {
              const file = files.find((item) => item.path === filePath)
              onSelectFile({ path: filePath, staged: Boolean(file?.staged && !file?.unstaged) })
            }}
            searchable
            ariaLabel="选择查看 Diff 的文件"
            className="w-[340px] max-w-full"
            options={files.map((file) => ({
              value: file.path,
              label: file.path,
              badge: file.status
            }))}
          />
          {selectedFile ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onSelectFile({ path: selectedFile.path, staged: false })}
                className={cn(
                  'rounded px-2 py-1 text-3xs transition-colors',
                  !selectedFile.staged
                    ? 'bg-accent text-foreground'
                    : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                )}
              >
                工作区改动
              </button>
              <button
                type="button"
                onClick={() => onSelectFile({ path: selectedFile.path, staged: true })}
                className={cn(
                  'rounded px-2 py-1 text-3xs transition-colors',
                  selectedFile.staged
                    ? 'bg-accent text-foreground'
                    : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                )}
              >
                已暂存改动
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {diffLoading ? (
        <DeliveryEmpty loading title="加载文件 Diff..." />
      ) : !diffText.trim() ? (
        <DeliveryEmpty title="当前文件没有可展示的 Diff" />
      ) : (
        <pre className="scrollbar-sleek overflow-x-auto rounded-xl border border-border bg-card p-3.5 font-mono text-2xs leading-relaxed text-foreground">
          {diffText.slice(0, 80_000)}
        </pre>
      )}
    </div>
  )
}
