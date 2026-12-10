import { CheckCircle2, Clock, Loader2 } from 'lucide-react';
import { motion } from 'motion/react';
import type { TransferProgressMetrics } from '../types/transfer';
import {
  formatDuration,
  formatEta,
  formatFileSize,
  formatTransferSpeed,
} from '../utils/formatters';

interface TransferProgressBarProps {
  metrics: TransferProgressMetrics;
  directionLabel: string;
  showPerFileBreakdown?: boolean;
}

export function TransferProgressBar({
  metrics,
  directionLabel,
  showPerFileBreakdown = true,
}: TransferProgressBarProps) {
  const clampedPct = Math.max(0, Math.min(100, metrics.percentage));
  const isComplete = clampedPct === 100 && metrics.completedFilesCount >= metrics.totalFiles;

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-3.5 rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-4 dark:border-[#27272A] dark:bg-[#18181B]"
    >
      <div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="truncate font-medium text-[#111827] dark:text-[#FAFAFA]">
            {isComplete
              ? `Completed ${metrics.totalFiles} ${metrics.totalFiles === 1 ? 'file' : 'files'}`
              : `${directionLabel}: ${metrics.currentFileName || 'Preparing...'}`}
          </span>
          <span className="font-mono font-semibold text-[#635BFF] tabular-nums shrink-0 dark:text-[#8B80FF]">
            {clampedPct}%
          </span>
        </div>

        {/* Total Progress Track (compositor-only transform scaleX) */}
        <div
          role="progressbar"
          aria-label="Total transfer progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={clampedPct}
          className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#E5E7EB] dark:bg-[#27272A]"
        >
          <motion.div
            initial={false}
            animate={{ scaleX: clampedPct / 100 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className={`h-full w-full origin-left rounded-full ${
              isComplete
                ? 'bg-emerald-600 dark:bg-emerald-500'
                : 'bg-[#635BFF] dark:bg-[#8B80FF]'
            }`}
          />
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs text-[#64748B] dark:text-[#A1A1AA]">
          <span className="font-mono tabular-nums">
            {formatFileSize(metrics.transferredBytes)} / {formatFileSize(metrics.totalBytes)}
            {metrics.totalFiles > 1 &&
              ` · File ${Math.min(metrics.currentFileIndex + 1, metrics.totalFiles)} of ${metrics.totalFiles}`}
          </span>

          <div className="flex items-center gap-3 font-mono tabular-nums">
            <span className="font-medium text-[#111827] dark:text-[#FAFAFA]">
              {isComplete
                ? `Avg ${formatTransferSpeed(metrics.averageBytesPerSecond)}`
                : formatTransferSpeed(metrics.bytesPerSecond)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3 shrink-0" strokeWidth={2} />
              <span>
                {isComplete
                  ? formatDuration(metrics.elapsedMs)
                  : formatEta(metrics.estimatedRemainingSeconds)}
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Real-time Per-File Progress List */}
      {showPerFileBreakdown && metrics.fileProgress.length > 0 && (
        <div className="border-t border-[#E5E7EB] pt-3 dark:border-[#27272A]">
          <div className="mb-2.5 flex items-center justify-between text-[11px] font-medium text-[#64748B] dark:text-[#A1A1AA]">
            <span>File progress</span>
            <span className="font-mono tabular-nums">
              {metrics.completedFilesCount}/{metrics.totalFiles} complete
            </span>
          </div>
          <ul className="max-h-[164px] space-y-2.5 overflow-y-auto pr-1">
            {metrics.fileProgress.map((item) => {
              const filePct = Math.max(0, Math.min(100, item.percentage));
              return (
                <li key={`${item.index}-${item.name}`} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-[#111827] dark:text-[#FAFAFA]">
                      {item.status === 'completed' ? (
                        <CheckCircle2
                          className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                          strokeWidth={2}
                        />
                      ) : item.status === 'transferring' ? (
                        <Loader2
                          className="h-3.5 w-3.5 shrink-0 animate-spin text-[#635BFF] dark:text-[#8B80FF]"
                          strokeWidth={2}
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#64748B]/40 dark:bg-[#A1A1AA]/40"
                        />
                      )}
                      <span className="truncate">{item.name}</span>
                    </span>
                    <span className="font-mono text-[#64748B] tabular-nums shrink-0 dark:text-[#A1A1AA]">
                      {formatFileSize(item.transferredBytes)} / {formatFileSize(item.size)} ·{' '}
                      <span className="font-semibold text-[#111827] dark:text-[#FAFAFA]">
                        {filePct}%
                      </span>
                    </span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-[#E5E7EB] dark:bg-[#27272A]">
                    <motion.div
                      initial={false}
                      animate={{ scaleX: filePct / 100 }}
                      transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                      className={`h-full w-full origin-left rounded-full ${
                        item.status === 'completed'
                          ? 'bg-emerald-600 dark:bg-emerald-500'
                          : 'bg-[#635BFF] dark:bg-[#8B80FF]'
                      }`}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </motion.div>
  );
}
