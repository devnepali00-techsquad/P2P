import type { TransferProgressMetrics } from '../types/transfer';
import { formatFileSize, formatTransferSpeed } from '../utils/formatters';

interface TransferProgressBarProps {
  metrics: TransferProgressMetrics;
  directionLabel: string;
}

export function TransferProgressBar({ metrics, directionLabel }: TransferProgressBarProps) {
  const clampedPct = Math.max(0, Math.min(100, metrics.percentage));

  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-4 dark:border-[#27272A] dark:bg-[#18181B]">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="truncate font-medium text-[#111827] dark:text-[#FAFAFA]">
          {directionLabel}: {metrics.currentFileName || 'Preparing...'}
        </span>
        <span className="font-mono font-semibold text-[#635BFF] tabular-nums shrink-0 dark:text-[#8B80FF]">
          {clampedPct}%
        </span>
      </div>

      {/* Progress Track */}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clampedPct}
        className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#E5E7EB] dark:bg-[#27272A]"
      >
        <div
          style={{ transform: `scaleX(${clampedPct / 100})` }}
          className="h-full w-full origin-left rounded-full bg-[#635BFF] transition-transform duration-150 ease-out dark:bg-[#8B80FF]"
        />
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] dark:text-[#A1A1AA]">
        <span className="font-mono tabular-nums">
          {formatFileSize(metrics.transferredBytes)} / {formatFileSize(metrics.totalBytes)}
          {metrics.totalFiles > 1 &&
            ` · File ${Math.min(metrics.currentFileIndex + 1, metrics.totalFiles)} of ${metrics.totalFiles}`}
        </span>
        <span className="font-mono font-medium text-[#111827] tabular-nums dark:text-[#FAFAFA]">
          {formatTransferSpeed(metrics.bytesPerSecond)}
        </span>
      </div>
    </div>
  );
}
