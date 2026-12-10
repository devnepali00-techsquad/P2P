import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { formatFileSize, getFileTypeLabel, isPreviewableFile } from '../utils/formatters';
import { FileTypeIcon } from './FileTypeIcon';

export interface PreviewTargetFile {
  name: string;
  size: number;
  type: string;
  extension: string;
  fileRef?: File;
  objectUrl?: string;
}

interface FilePreviewModalProps {
  file: PreviewTargetFile | null;
  onClose: () => void;
}

const MAX_TEXT_PREVIEW_BYTES = 256 * 1024;

export function FilePreviewModal({ file, onClose }: FilePreviewModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textTruncated, setTextTruncated] = useState(false);
  const [mediaError, setMediaError] = useState(false);

  const previewKind = file ? isPreviewableFile(file.type, file.name) : null;

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      setTextContent(null);
      setTextTruncated(false);
      setMediaError(false);
      return;
    }

    setMediaError(false);
    setTextContent(null);
    setTextTruncated(false);

    let createdUrl: string | null = null;
    let active = true;

    const loadPreview = async () => {
      if (previewKind === 'text') {
        try {
          let blob: Blob | null = file.fileRef ?? null;
          if (!blob && file.objectUrl) {
            const response = await fetch(file.objectUrl);
            blob = await response.blob();
          }
          if (blob && active) {
            const truncated = blob.size > MAX_TEXT_PREVIEW_BYTES;
            const slice = truncated ? blob.slice(0, MAX_TEXT_PREVIEW_BYTES) : blob;
            const text = await slice.text();
            if (active) {
              setTextContent(text);
              setTextTruncated(truncated);
            }
          }
        } catch {
          if (active) setMediaError(true);
        }
        return;
      }

      if (file.objectUrl) {
        setPreviewUrl(file.objectUrl);
      } else if (file.fileRef) {
        createdUrl = URL.createObjectURL(file.fileRef);
        setPreviewUrl(createdUrl);
      }
    };

    void loadPreview();

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [file, previewKind]);

  useEffect(() => {
    if (!file) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [file, onClose]);

  return (
    <AnimatePresence>
      {file && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${file.name}`}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-[#FFFFFF] shadow-xl dark:border-[#27272A] dark:bg-[#18181B]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[#E5E7EB] px-5 py-4 dark:border-[#27272A]">
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] text-[#635BFF] dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#8B80FF]">
                  <FileTypeIcon mimeType={file.type} extension={file.extension} />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]">
                    {file.name}
                  </p>
                  <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#A1A1AA]">
                    {getFileTypeLabel(file.type, file.name)} ·{' '}
                    <span className="font-mono tabular-nums">{formatFileSize(file.size)}</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {file.objectUrl && (
                  <a
                    href={file.objectUrl}
                    download={file.name}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#635BFF] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#544CE8] dark:bg-[#8B80FF] dark:text-[#09090B] dark:hover:bg-[#9B91FF]"
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={2} />
                    <span>Save</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close file preview"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] text-[#64748B] transition-colors hover:text-[#111827] dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
                >
                  <X className="h-4 w-4" strokeWidth={2} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-[#F8FAFC] p-5 dark:bg-[#09090B]">
              {mediaError ? (
                <div className="flex min-h-[200px] flex-col items-center justify-center text-center">
                  <FileTypeIcon
                    mimeType={file.type}
                    extension={file.extension}
                    className="h-8 w-8 text-[#64748B] dark:text-[#A1A1AA]"
                  />
                  <p className="mt-3 text-sm font-medium text-[#111827] dark:text-[#FAFAFA]">
                    Browser cannot render inline preview for this format
                  </p>
                  <p className="mt-1 text-xs text-[#64748B] dark:text-[#A1A1AA]">
                    The file bytes are intact and ready to transfer or save directly.
                  </p>
                </div>
              ) : previewKind === 'image' && previewUrl ? (
                <div className="flex items-center justify-center">
                  <img
                    src={previewUrl}
                    alt={file.name}
                    onError={() => setMediaError(true)}
                    className="max-h-[60vh] max-w-full rounded-lg border border-[#E5E7EB] object-contain dark:border-[#27272A]"
                  />
                </div>
              ) : previewKind === 'video' && previewUrl ? (
                <video
                  src={previewUrl}
                  controls
                  playsInline
                  onError={() => setMediaError(true)}
                  className="mx-auto max-h-[60vh] w-full rounded-lg border border-[#E5E7EB] bg-black dark:border-[#27272A]"
                />
              ) : previewKind === 'audio' && previewUrl ? (
                <div className="flex min-h-[160px] flex-col items-center justify-center gap-4">
                  <audio
                    src={previewUrl}
                    controls
                    onError={() => setMediaError(true)}
                    className="w-full max-w-md"
                  />
                </div>
              ) : previewKind === 'text' && textContent !== null ? (
                <div className="space-y-2">
                  {textTruncated && (
                    <p className="text-xs text-[#64748B] dark:text-[#A1A1AA]">
                      Showing first 256 KB of {formatFileSize(file.size)}.
                    </p>
                  )}
                  <pre className="max-h-[58vh] overflow-auto rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] p-4 font-mono text-xs leading-relaxed text-[#111827] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]">
                    {textContent}
                  </pre>
                </div>
              ) : (
                <div className="flex min-h-[180px] items-center justify-center text-xs text-[#64748B] dark:text-[#A1A1AA]">
                  Loading preview...
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
