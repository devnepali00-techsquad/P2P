import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Download,
  KeyRound,
  Link2,
  Loader2,
  Maximize2,
  Radio,
  RotateCcw,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import QRCode from 'qrcode';
import type {
  PeerStatusSnapshot,
  SendTransferPhase,
  TransferProgressMetrics,
} from '../types/transfer';
import {
  formatCountdown,
  formatDuration,
  formatFileSize,
  formatTransferSpeed,
  normalizeTransferCode,
} from '../utils/formatters';
import { AnimatedCheckmark } from './AnimatedCheckmark';
import { DeviceStatusPanel } from './DeviceStatusPanel';
import { TransferProgressBar } from './TransferProgressBar';

interface SendSessionPanelProps {
  fileCount: number;
  totalBytes: number;
  phase: SendTransferPhase;
  statusMessage: string;
  sessionCode: string | null;
  expiresAt: number | null;
  progress: TransferProgressMetrics | null;
  diagnostics: PeerStatusSnapshot;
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
  expiresAt,
  progress,
  diagnostics,
  onApproveReceiver,
  onRejectReceiver,
  onCancel,
  onRetry,
  onEditFiles,
}: SendSessionPanelProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [sharedFeedback, setSharedFeedback] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrLargeUrl, setQrLargeUrl] = useState<string | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [remainingMs, setRemainingMs] = useState<number | null>(null);

  const formattedCode = sessionCode ? normalizeTransferCode(sessionCode) : null;
  const shareUrl =
    sessionCode && typeof window !== 'undefined'
      ? `${window.location.origin}/?code=${sessionCode}#receive`
      : '';

  useEffect(() => {
    let active = true;
    if (!sessionCode) {
      setQrDataUrl(null);
      setQrLargeUrl(null);
      setQrModalOpen(false);
      return;
    }

    const qrTarget = shareUrl || sessionCode;

    void Promise.all([
      QRCode.toDataURL(qrTarget, {
        width: 168,
        margin: 1,
        color: { dark: '#111827', light: '#FFFFFF' },
      }),
      QRCode.toDataURL(qrTarget, {
        width: 320,
        margin: 2,
        color: { dark: '#111827', light: '#FFFFFF' },
      }),
    ])
      .then(([smallUrl, largeUrl]) => {
        if (active) {
          setQrDataUrl(smallUrl);
          setQrLargeUrl(largeUrl);
        }
      })
      .catch(() => {
        if (active) {
          setQrDataUrl(null);
          setQrLargeUrl(null);
        }
      });

    return () => {
      active = false;
    };
  }, [sessionCode, shareUrl]);

  useEffect(() => {
    if (
      !expiresAt ||
      phase === 'completed' ||
      phase === 'cancelled' ||
      phase === 'failed' ||
      phase === 'expired' ||
      phase === 'transferring'
    ) {
      setRemainingMs(null);
      return;
    }

    const tick = () => {
      setRemainingMs(Math.max(0, expiresAt - Date.now()));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt, phase]);

  useEffect(() => {
    if (!qrModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQrModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [qrModalOpen]);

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
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard write errors
    }
  };

  const handleShareSession = async () => {
    if (!formattedCode || !shareUrl) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'DropLink File Transfer',
          text: `Enter transfer code ${formattedCode} in DropLink to receive ${fileCount} ${
            fileCount === 1 ? 'file' : 'files'
          }.`,
          url: shareUrl,
        });
        setSharedFeedback(true);
        window.setTimeout(() => setSharedFeedback(false), 1800);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      }
    }
    await handleCopyShareLink();
  };

  const handleDownloadQrPng = () => {
    if (!qrLargeUrl || !formattedCode) return;
    const link = document.createElement('a');
    link.href = qrLargeUrl;
    link.download = `droplink-${formattedCode}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const showCodeBox =
    Boolean(formattedCode) &&
    (phase === 'waiting_for_receiver' ||
      phase === 'pending_approval' ||
      phase === 'connecting' ||
      phase === 'connected_waiting_accept');

  const isExpiringSoon = remainingMs !== null && remainingMs > 0 && remainingMs <= 120_000;

  const senderStatusLabel =
    phase === 'completed'
      ? 'Completed'
      : phase === 'transferring'
        ? 'Sending'
        : phase === 'expired'
          ? 'Expired'
          : phase === 'cancelled' || phase === 'failed'
            ? 'Stopped'
            : 'Online';

  const receiverStatusLabel =
    phase === 'completed'
      ? 'Delivered'
      : phase === 'transferring'
        ? 'Receiving'
        : phase === 'connected_waiting_accept'
          ? 'Connected'
          : phase === 'connecting'
            ? 'Negotiating'
            : phase === 'pending_approval'
              ? 'Needs Approval'
              : phase === 'expired'
                ? 'Expired'
                : diagnostics.receiverDevice
                  ? 'Connected'
                  : 'Waiting';

  return (
    <>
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
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
                  phase === 'completed'
                    ? 'border-emerald-600/35 bg-emerald-600/10 text-emerald-600 dark:border-emerald-400/35 dark:bg-emerald-400/15 dark:text-emerald-400'
                    : phase === 'expired' || phase === 'cancelled'
                      ? 'border-amber-500/35 bg-amber-500/10 text-amber-600 dark:border-amber-400/35 dark:bg-amber-400/15 dark:text-amber-400'
                      : phase === 'failed'
                        ? 'border-red-500/35 bg-red-500/10 text-red-600 dark:border-red-400/35 dark:bg-red-400/15 dark:text-red-400'
                        : 'border-[#635BFF]/30 bg-[#635BFF]/10 text-[#635BFF] dark:border-[#8B80FF]/35 dark:bg-[#8B80FF]/15 dark:text-[#8B80FF]'
                }`}
              >
                {phase === 'creating_session' || phase === 'connecting' ? (
                  <Loader2 className="h-[18px] w-[18px] animate-spin" strokeWidth={2} />
                ) : phase === 'completed' ? (
                  <AnimatedCheckmark size={20} />
                ) : phase === 'expired' ? (
                  <Clock className="h-[18px] w-[18px]" strokeWidth={2} />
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
                                ? 'Transfer completed'
                                : phase === 'expired'
                                  ? 'Session expired'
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

            {remainingMs !== null && (
              <div
                title="Time remaining before inactive session expires"
                className={`inline-flex items-center gap-1.5 font-mono text-xs tabular-nums shrink-0 ${
                  isExpiringSoon
                    ? 'font-semibold text-amber-600 dark:text-amber-400'
                    : 'text-[#64748B] dark:text-[#A1A1AA]'
                }`}
              >
                <Clock className="h-3.5 w-3.5" strokeWidth={2} />
                <span>{formatCountdown(remainingMs)}</span>
              </div>
            )}
          </div>

          {/* Sender & Receiver Device Status */}
          <DeviceStatusPanel
            diagnostics={diagnostics}
            localRole="sender"
            senderStatusText={senderStatusLabel}
            receiverStatusText={receiverStatusLabel}
          />

          {/* Status Message & Active Loading Indicator */}
          {phase !== 'completed' && phase !== 'expired' && (
            <div className="space-y-2.5">
              <p className="text-xs leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                {statusMessage}
              </p>
              {(phase === 'creating_session' || phase === 'connecting') && (
                <div className="h-1 w-full overflow-hidden rounded-full bg-[#E5E7EB] dark:bg-[#27272A]">
                  <motion.div
                    initial={{ x: '-100%' }}
                    animate={{ x: '200%' }}
                    transition={{
                      repeat: Infinity,
                      duration: 1.25,
                      ease: [0.4, 0, 0.2, 1],
                    }}
                    className="h-full w-1/2 rounded-full bg-[#635BFF] dark:bg-[#8B80FF]"
                  />
                </div>
              )}
            </div>
          )}

          {/* Session Expired Dedicated Notice */}
          {phase === 'expired' && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/[0.06] p-4 dark:border-amber-400/30 dark:bg-amber-400/[0.08]">
              <p className="font-display text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]">
                Transfer code expired
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                {statusMessage} No file contents were stored on the server. Your selected files are still ready below—generate a new code whenever you are ready.
              </p>
            </div>
          )}

          {/* Active 8-char Transfer Code & QR Code */}
          {showCodeBox && (
            <div className="space-y-3">
              <div className="rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-4 dark:border-[#27272A] dark:bg-[#18181B]">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] dark:text-[#A1A1AA]">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#111827] dark:text-[#FAFAFA]">
                    <KeyRound
                      className="h-3.5 w-3.5 text-[#635BFF] dark:text-[#8B80FF]"
                      strokeWidth={2}
                    />
                    <span>Transfer Code</span>
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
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
                          <span>Copy code</span>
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
                    <button
                      type="button"
                      onClick={handleShareSession}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B] hover:text-[#111827] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
                    >
                      {sharedFeedback ? (
                        <>
                          <Check className="h-3 w-3" strokeWidth={2} />
                          <span>Shared</span>
                        </>
                      ) : (
                        <>
                          <Share2 className="h-3 w-3" strokeWidth={2} />
                          <span>Share</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="mt-3 text-center font-mono text-2xl font-bold tracking-[0.18em] text-[#111827] tabular-nums sm:text-[26px] dark:text-[#FAFAFA]">
                  {formattedCode}
                </div>
              </div>

              <AnimatePresence>
                {qrDataUrl && phase === 'waiting_for_receiver' && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.96, y: 4 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="flex flex-col gap-3.5 rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-4 sm:flex-row sm:items-center dark:border-[#27272A] dark:bg-[#18181B]"
                  >
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      transition={{ duration: 0.14 }}
                      onClick={() => setQrModalOpen(true)}
                      aria-label="Expand QR code"
                      className="group relative mx-auto shrink-0 rounded-lg border border-[#E5E7EB] bg-white p-1.5 transition-colors hover:border-[#635BFF] sm:mx-0 dark:border-[#27272A]"
                    >
                      <img
                        src={qrDataUrl}
                        alt={`QR code for DropLink session ${formattedCode}`}
                        className="block h-24 w-24"
                      />
                      <span className="absolute right-1 bottom-1 inline-flex h-5 w-5 items-center justify-center rounded bg-[#111827]/75 text-white opacity-90 transition-opacity group-hover:opacity-100">
                        <Maximize2 className="h-3 w-3" strokeWidth={2} />
                      </span>
                    </motion.button>
                    <div className="min-w-0 flex-1 text-center sm:text-left">
                      <p className="text-xs font-semibold text-[#111827] dark:text-[#FAFAFA]">
                        Scan QR code from receiver device
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                        Use the camera scanner in Receive Files or your phone camera. You will confirm approval before files stream.
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center justify-center gap-3 sm:justify-start">
                        <button
                          type="button"
                          onClick={() => setQrModalOpen(true)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#635BFF] hover:underline whitespace-nowrap dark:text-[#8B80FF]"
                        >
                          <Maximize2 className="h-3 w-3" strokeWidth={2} />
                          <span>Enlarge QR</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadQrPng}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B] hover:text-[#111827] whitespace-nowrap dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
                        >
                          <Download className="h-3 w-3" strokeWidth={2} />
                          <span>Save PNG</span>
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* Sender Explicit Authorization Controls */}
          {phase === 'pending_approval' && (
            <div className="rounded-xl border border-[#635BFF]/40 bg-[#635BFF]/[0.05] p-4 dark:border-[#8B80FF]/40 dark:bg-[#8B80FF]/[0.08]">
              <p className="text-xs font-semibold text-[#111827] dark:text-[#FAFAFA]">
                Confirm peer connection
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                {diagnostics.receiverDevice
                  ? `${diagnostics.receiverDevice.label} is requesting to receive these files.`
                  : 'A receiver is requesting to join.'}{' '}
                Only approve if you shared this code with the recipient.
              </p>
              <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onApproveReceiver}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#635BFF] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#544CE8] dark:bg-[#8B80FF] dark:text-[#09090B] dark:hover:bg-[#9B91FF]"
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>Approve</span>
                </button>
                <button
                  type="button"
                  onClick={onRejectReceiver}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#111827] transition-colors hover:border-red-500/40 hover:text-red-600 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:text-red-400"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>Decline</span>
                </button>
              </div>
            </div>
          )}

          {/* Transfer Completed Summary Screen */}
          {phase === 'completed' && progress && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-xl border border-emerald-600/30 bg-emerald-600/[0.05] p-4 dark:border-emerald-400/25 dark:bg-emerald-400/[0.08]"
            >
              <div className="flex items-start gap-3">
                <AnimatedCheckmark size={20} className="mt-0.5 text-emerald-600 dark:text-emerald-400" />
                <div className="min-w-0 flex-1">
                  <p className="font-display text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]">
                    All files delivered directly
                  </p>
                  <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#A1A1AA]">
                    {progress.totalFiles} {progress.totalFiles === 1 ? 'file' : 'files'} ·{' '}
                    <span className="font-mono tabular-nums">
                      {formatFileSize(progress.totalBytes)}
                    </span>{' '}
                    in{' '}
                    <span className="font-mono tabular-nums">
                      {formatDuration(progress.elapsedMs)}
                    </span>{' '}
                    at{' '}
                    <span className="font-mono tabular-nums">
                      {formatTransferSpeed(progress.averageBytesPerSecond)}
                    </span>
                  </p>
                </div>
              </div>
            </motion.div>
          )}

          {/* Real Progress, Speed, ETA & Per-File Breakdown */}
          {(phase === 'transferring' || phase === 'completed') && progress && (
            <TransferProgressBar metrics={progress} directionLabel="Sending" />
          )}
        </div>

        {/* Bottom Action Controls */}
        <div className="mt-5 border-t border-[#E5E7EB] pt-4 dark:border-[#27272A]">
          {phase === 'failed' ||
          phase === 'cancelled' ||
          phase === 'expired' ||
          phase === 'completed' ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex flex-1 min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[#635BFF] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#544CE8] dark:bg-[#8B80FF] dark:text-[#09090B] dark:hover:bg-[#9B91FF]"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={2} />
                <span>
                  {phase === 'expired'
                    ? 'Generate New Code'
                    : phase === 'completed'
                      ? 'Send Same Files Again'
                      : 'Retry'}
                </span>
              </button>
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

      {/* Enlarged QR Code Modal */}
      <AnimatePresence>
        {qrModalOpen && qrLargeUrl && formattedCode && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            role="dialog"
            aria-modal="true"
            aria-label="Expanded session QR code"
            onClick={() => setQrModalOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs rounded-2xl border border-[#E5E7EB] bg-[#FFFFFF] p-6 text-center shadow-xl dark:border-[#27272A] dark:bg-[#18181B]"
            >
              <div className="flex items-center justify-between">
                <span className="font-display text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]">
                  Session QR Code
                </span>
                <button
                  type="button"
                  onClick={() => setQrModalOpen(false)}
                  aria-label="Close QR modal"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] hover:text-[#111827] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
                >
                  <X className="h-4 w-4" strokeWidth={2} />
                </button>
              </div>
              <div className="mt-4 inline-block rounded-xl border border-[#E5E7EB] bg-white p-3">
                <img
                  src={qrLargeUrl}
                  alt={`QR code for ${formattedCode}`}
                  className="h-56 w-56"
                />
              </div>
              <p className="mt-3 font-mono text-lg font-bold tracking-[0.18em] text-[#111827] tabular-nums dark:text-[#FAFAFA]">
                {formattedCode}
              </p>
              <p className="mt-1 text-xs text-[#64748B] dark:text-[#A1A1AA]">
                Scan to populate this code on the receiving device.
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
