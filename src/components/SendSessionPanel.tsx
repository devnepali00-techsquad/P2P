import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Link2,
  Loader2,
  Radio,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import QRCode from 'qrcode';
import type { SendTransferPhase, TransferProgressMetrics } from '../types/transfer';
import { formatFileSize, normalizeTransferCode } from '../utils/formatters';
import { TransferProgressBar } from './TransferProgressBar';

interface SendSessionPanelProps {
  fileCount: number;
  totalBytes: number;
  phase: SendTransferPhase;
  statusMessage: string;
  sessionCode: string | null;
  progress: TransferProgressMetrics | null;
  onApproveReceiver: () => void;
  onRejectReceiver: () => void;
  onCancel: () => void;
  onRetry: () => void;
  onEditFiles: () => void;
}

export function SendSessionPanel({
  fileCount,
  totalBytes,
  phase,
  statusMessage,
  sessionCode,
  progress,
  onApproveReceiver,
  onRejectReceiver,
  onCancel,
  onRetry,
  onEditFiles,
}: SendSessionPanelProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  const formattedCode = sessionCode ? normalizeTransferCode(sessionCode) : null;

  useEffect(() => {
    let active = true;
    if (!sessionCode) {
      setQrDataUrl(null);
      return;
    }

    const shareUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/?code=${sessionCode}#receive`
        : sessionCode;

    QRCode.toDataURL(shareUrl, {
      width: 144,
      margin: 1,
      color: { dark: '#111827', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });

    return () => {
      active = false;
    };
  }, [sessionCode]);

  const handleCopyCode = async () => {
    if (!formattedCode) return;
    try {
      await navigator.clipboard.writeText(formattedCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard write errors
    }
  };

  const handleCopyShareLink = async () => {
    if (!sessionCode || typeof window === 'undefined') return;
    const shareUrl = `${window.location.origin}/?code=${sessionCode}#receive`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard write errors
    }
  };

  const showCodeBox =
    formattedCode &&
    (phase === 'waiting_for_receiver' ||
      phase === 'pending_approval' ||
      phase === 'connecting' ||
      phase === 'connected_waiting_accept');

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="flex h-full flex-col justify-between rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-5 dark:border-[#27272A] dark:bg-[#09090B]"
    >
      <div className="space-y-4">
        {/* Session Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] pb-4 dark:border-[#27272A]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#635BFF]/30 bg-[#635BFF]/10 text-[#635BFF] dark:border-[#8B80FF]/35 dark:bg-[#8B80FF]/15 dark:text-[#8B80FF]">
              {phase === 'creating_session' || phase === 'connecting' ? (
                <Loader2 className="h-[18px] w-[18px] animate-spin" strokeWidth={2} />
              ) : phase === 'completed' ? (
                <CheckCircle2 className="h-[18px] w-[18px]" strokeWidth={2} />
              ) : phase === 'failed' || phase === 'cancelled' ? (
                <AlertCircle className="h-[18px] w-[18px]" strokeWidth={2} />
              ) : phase === 'pending_approval' ? (
                <ShieldCheck className="h-[18px] w-[18px]" strokeWidth={2} />
              ) : (
                <Radio className="h-[18px] w-[18px]" strokeWidth={2} />
              )}
            </div>
            <div>
              <h4 className="font-display text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]">
                {phase === 'creating_session'
                  ? 'Creating session...'
                  : phase === 'waiting_for_receiver'
                    ? 'Waiting for receiver'
                    : phase === 'pending_approval'
                      ? 'Receiver requesting access'
                      : phase === 'connecting'
                        ? 'Establishing peer link'
                        : phase === 'connected_waiting_accept'
                          ? 'Peer connected'
                          : phase === 'transferring'
                            ? 'Transferring files'
                            : phase === 'completed'
                              ? 'Transfer complete'
                              : phase === 'cancelled'
                                ? 'Transfer cancelled'
                                : 'Connection failed'}
              </h4>
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#A1A1AA]">
                {fileCount} {fileCount === 1 ? 'file' : 'files'} ·{' '}
                <span className="font-mono tabular-nums">{formatFileSize(totalBytes)}</span>
              </p>
            </div>
          </div>
        </div>

        {/* Status Message */}
        <p className="text-xs leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
          {statusMessage}
        </p>

        {/* Active 8-char Transfer Code & QR */}
        {showCodeBox && (
          <div className="space-y-3">
            <div className="rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-4 dark:border-[#27272A] dark:bg-[#18181B]">
              <div className="flex items-center justify-between text-xs text-[#64748B] dark:text-[#A1A1AA]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#111827] dark:text-[#FAFAFA]">
                  <KeyRound className="h-3.5 w-3.5 text-[#635BFF] dark:text-[#8B80FF]" strokeWidth={2} />
                  <span>Transfer Code</span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#635BFF] hover:underline dark:text-[#8B80FF]"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="h-3 w-3" strokeWidth={2} />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" strokeWidth={2} />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyShareLink}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B] hover:text-[#111827] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="h-3 w-3" strokeWidth={2} />
                        <span>Link copied</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3 w-3" strokeWidth={2} />
                        <span>Copy link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="mt-2.5 text-center font-mono text-2xl font-bold tracking-[0.18em] text-[#111827] tabular-nums dark:text-[#FAFAFA]">
                {formattedCode}
              </div>
            </div>

            {qrDataUrl && phase === 'waiting_for_receiver' && (
              <div className="flex items-center gap-3.5 rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-3.5 dark:border-[#27272A] dark:bg-[#18181B]">
                <img
                  src={qrDataUrl}
                  alt={`QR code for DropLink session ${formattedCode}`}
                  className="h-16 w-16 shrink-0 rounded-lg border border-[#E5E7EB] bg-white p-1"
                />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#111827] dark:text-[#FAFAFA]">
                    Scan to open on another device
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                    Opens DropLink with your 8-character code pre-filled. You will still approve access before files stream.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Sender Explicit Authorization Controls */}
        {phase === 'pending_approval' && (
          <div className="rounded-xl border border-[#635BFF]/40 bg-[#635BFF]/[0.05] p-4 dark:border-[#8B80FF]/40 dark:bg-[#8B80FF]/[0.08]">
            <p className="text-xs font-medium text-[#111827] dark:text-[#FAFAFA]">
              Confirm peer connection
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
              Only approve if you shared this code with the intended recipient.
            </p>
            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onApproveReceiver}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#635BFF] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#544CE8] dark:bg-[#8B80FF] dark:text-[#09090B] dark:hover:bg-[#9B91FF]"
              >
                <Check className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Approve</span>
              </button>
              <button
                type="button"
                onClick={onRejectReceiver}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#111827] transition-colors hover:border-red-500/40 hover:text-red-600 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:text-red-400"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Decline</span>
              </button>
            </div>
          </div>
        )}

        {/* Real Progress & Speed */}
        {(phase === 'transferring' || phase === 'completed') && progress && (
          <TransferProgressBar metrics={progress} directionLabel="Sending" />
        )}
      </div>

      {/* Bottom Action Controls */}
      <div className="mt-5 border-t border-[#E5E7EB] pt-4 dark:border-[#27272A]">
        {phase === 'failed' || phase === 'cancelled' || phase === 'completed' ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            {phase !== 'completed' && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex flex-1 min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[#635BFF] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#544CE8] dark:bg-[#8B80FF] dark:text-[#09090B] dark:hover:bg-[#9B91FF]"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={2} />
                <span>Retry</span>
              </button>
            )}
            <button
              type="button"
              onClick={onEditFiles}
              className="inline-flex flex-1 min-h-[42px] items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#111827] transition-colors hover:border-[#635BFF]/50 hover:text-[#635BFF] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-[#8B80FF]/50 dark:hover:text-[#8B80FF]"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={2} />
              <span>{phase === 'completed' ? 'Send More Files' : 'Edit Files'}</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex w-full min-h-[42px] items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#111827] transition-colors hover:border-red-500/40 hover:text-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#635BFF] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-red-400/40 dark:hover:text-red-400"
          >
            <X className="h-4 w-4" strokeWidth={2} />
            <span>{phase === 'transferring' ? 'Cancel Transfer' : 'Cancel Session'}</span>
          </button>
        )}
      </div>
    </motion.div>
  );
}
