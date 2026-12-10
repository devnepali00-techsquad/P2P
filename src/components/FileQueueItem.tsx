import { useEffect, useState } from 'react';
import { Eye, X } from 'lucide-react';
import { motion } from 'motion/react';
import type { StagedFile } from '../types/transfer';
import {
  formatFileSize,
  getFileTypeLabel,
  isPreviewableFile,
} from '../utils/formatters';
import { FileTypeIcon } from './FileTypeIcon';

interface FileQueueItemProps {
  file: StagedFile;
  onRemove: (id: string) => void;
  onPreview?: (file: StagedFile) => void;
  disabled?: boolean;
}

const MAX_THUMBNAIL_BYTES = 30 * 1024 * 1024;

export function FileQueueItem({
  file,
  onRemove,
  onPreview,
  disabled = false,
}: FileQueueItemProps) {
  const typeLabel = getFileTypeLabel(file.type, file.name);
  const previewKind = isPreviewableFile(file.type, file.name);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    setThumbFailed(false);
    if (
      previewKind !== 'image' ||
      !file.fileRef ||
      file.size > MAX_THUMBNAIL_BYTES
    ) {
      setThumbUrl(null);
      return;
    }

    const url = URL.createObjectURL(file.fileRef);
    setThumbUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file.fileRef, file.size, previewKind]);

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -10 }}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[#FFFFFF]/70 dark:hover:bg-[#18181B]/70"
    >
      <div className="flex min-w-0 items-center gap-3">
        {thumbUrl && !thumbFailed ? (
          <img
            src={thumbUrl}
            alt={file.name}
            onError={() => setThumbFailed(true)}
            className="h-9 w-9 shrink-0 rounded-lg border border-[#E5E7EB] object-cover dark:border-[#27272A]"
          />
        ) : (
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] text-[#635BFF] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#8B80FF]">
            <FileTypeIcon mimeType={file.type} extension={file.extension} />
          </span>
        )}

        <div className="min-w-0">
          <p
            title={file.name}
            className="truncate text-sm font-medium text-[#111827] dark:text-[#FAFAFA]"
          >
            {file.name}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[#64748B] dark:text-[#A1A1AA]">
            <span className="font-mono font-medium text-[#111827]/80 dark:text-[#FAFAFA]/80">
              .{file.extension.toLowerCase()}
            </span>
            <span aria-hidden="true">·</span>
            <span>{typeLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatFileSize(file.size)}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {previewKind && onPreview && file.fileRef && (
          <button
            type="button"
            onClick={() => onPreview(file)}
            aria-label={`Preview ${file.name}`}
            title={`Preview ${file.name}`}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-[#E5E7EB]/60 hover:text-[#635BFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#635BFF] dark:text-[#A1A1AA] dark:hover:bg-[#27272A] dark:hover:text-[#8B80FF] dark:focus-visible:outline-[#8B80FF]"
          >
            <Eye className="h-4 w-4" strokeWidth={1.9} />
          </button>
        )}

        <button
          type="button"
          onClick={() => onRemove(file.id)}
          disabled={disabled}
          aria-label={`Remove ${file.name}`}
          title={`Remove ${file.name}`}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-[#E5E7EB]/60 hover:text-[#111827] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#635BFF] disabled:pointer-events-none disabled:opacity-40 dark:text-[#A1A1AA] dark:hover:bg-[#27272A] dark:hover:text-[#FAFAFA] dark:focus-visible:outline-[#8B80FF]"
        >
          <X className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>
    </motion.li>
  );
}
