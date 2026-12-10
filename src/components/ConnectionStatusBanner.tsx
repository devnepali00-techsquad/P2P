import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Link2,
  Loader2,
  ShieldAlert,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ReceiveConnectionState } from '../types/transfer';

interface ConnectionStatusBannerProps {
  state: ReceiveConnectionState;
  message: string;
}

const STATE_LABELS: Record<ReceiveConnectionState, string> = {
  idle: 'Idle',
  awaiting_approval: 'Awaiting Sender Approval',
  connecting: 'Connecting',
  connected: 'Connected',
  transferring: 'Transferring',
  completed: 'Completed',
  cancelled: 'Cancelled',
  expired: 'Session Expired',
  invalid_code: 'Invalid Code',
  connection_failed: 'Connection Failed',
};

export function ConnectionStatusBanner({ state, message }: ConnectionStatusBannerProps) {
  const isError = state === 'connection_failed';
  const isWarning = state === 'invalid_code' || state === 'cancelled' || state === 'expired';
  const isSuccess = state === 'connected' || state === 'completed';
  const isActive =
    state === 'connecting' || state === 'awaiting_approval' || state === 'transferring';

  const containerTone = isError
    ? 'border-red-500/30 bg-red-500/[0.05] dark:border-red-400/25 dark:bg-red-400/[0.08]'
    : isWarning
      ? 'border-amber-500/35 bg-amber-500/[0.06] dark:border-amber-400/30 dark:bg-amber-400/[0.08]'
      : isSuccess
        ? 'border-emerald-600/30 bg-emerald-600/[0.05] dark:border-emerald-400/25 dark:bg-emerald-400/[0.08]'
        : isActive
          ? 'border-[#635BFF]/35 bg-[#635BFF]/[0.05] dark:border-[#8B80FF]/35 dark:bg-[#8B80FF]/[0.08]'
          : 'border-[#E5E7EB] bg-[#F8FAFC] dark:border-[#27272A] dark:bg-[#09090B]';

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={state}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        role="status"
        aria-live="polite"
        className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-xs leading-relaxed transition-colors duration-150 ${containerTone}`}
      >
        <span className="mt-0.5 shrink-0">
          {state === 'connecting' || state === 'awaiting_approval' ? (
            <Loader2
              className="h-4 w-4 animate-spin text-[#635BFF] dark:text-[#8B80FF]"
              strokeWidth={2}
            />
          ) : state === 'transferring' ? (
            <Download
              className="h-4 w-4 text-[#635BFF] dark:text-[#8B80FF]"
              strokeWidth={2}
            />
          ) : isSuccess ? (
            <CheckCircle2
              className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
              strokeWidth={2}
            />
          ) : state === 'expired' ? (
            <Clock
              className="h-4 w-4 text-amber-600 dark:text-amber-400"
              strokeWidth={2}
            />
          ) : state === 'cancelled' ? (
            <XCircle
              className="h-4 w-4 text-amber-600 dark:text-amber-400"
              strokeWidth={2}
            />
          ) : state === 'invalid_code' ? (
            <AlertCircle
              className="h-4 w-4 text-amber-600 dark:text-amber-400"
              strokeWidth={2}
            />
          ) : isError ? (
            <WifiOff
              className="h-4 w-4 text-red-600 dark:text-red-400"
              strokeWidth={2}
            />
          ) : (
            <Link2 className="h-4 w-4 text-[#64748B] dark:text-[#A1A1AA]" strokeWidth={2} />
          )}
        </span>

        <div className="min-w-0">
          <p className="font-display inline-flex items-center gap-1.5 font-semibold text-[#111827] dark:text-[#FAFAFA]">
            <span>{STATE_LABELS[state]}</span>
            {state === 'awaiting_approval' && (
              <ShieldAlert className="h-3.5 w-3.5 text-[#635BFF] dark:text-[#8B80FF]" strokeWidth={2} />
            )}
          </p>
          <p className="mt-0.5 text-[#64748B] dark:text-[#A1A1AA]">{message}</p>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
