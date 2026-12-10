import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Inbox,
  Loader2,
  RotateCcw,
  ShieldCheck,
  WifiOff,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  CompletedReceivedFile,
  IncomingFileItem,
  PeerStatusSnapshot,
  ReceiveConnectionState,
  TransferProgressMetrics,
} from '../types/transfer';
import {
  formatCountdown,
  formatDuration,
  formatFileSize,
  formatTransferSpeed,
  getFileTypeLabel,
  isPreviewableFile,
} from '../utils/formatters';
import { AnimatedCheckmark } from './AnimatedCheckmark';
import { DeviceStatusPanel } from './DeviceStatusPanel';
import { FilePreviewModal, type PreviewTargetFile } from './FilePreviewModal';
import { FileTypeIcon } from './FileTypeIcon';
import { TransferProgressBar } from './TransferProgressBar';

interface IncomingFilesPreviewProps {
  connectionState: ReceiveConnectionState;
  incomingFiles: IncomingFileItem[];
  savedFiles: CompletedReceivedFile[];
  progress: TransferProgressMetrics | null;
  expiresAt: number | null;
  diagnostics: PeerStatusSnapshot;
  statusMessage: string;
  onAcceptAndDownload: () => void;
  onCancelTransfer: () => void;
  onResetToIdle: () => void;
  onRetryConnect: () => void;
}

export function IncomingFilesPreview({
  connectionState,
  incomingFiles,
  savedFiles,
  progress,
  expiresAt,
  diagnostics,
  statusMessage,
  onAcceptAndDownload,
  onCancelTransfer,
  onResetToIdle,
  onRetryConnect,
}: IncomingFilesPreviewProps) {
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const [previewFile, setPreviewFile] = useState<PreviewTargetFile | null>(null);

  const totalBytes = incomingFiles.reduce((sum, item) => sum + item.size, 0);
  const showFileManifest =
    incomingFiles.length > 0 &&
    (connectionState === 'awaiting_approval' ||
      connectionState === 'connecting' ||
      connectionState === 'connected' ||
      connectionState === 'transferring');

  const showDeviceStrip = connectionState !== 'idle' && connectionState !== 'invalid_code';

  useEffect(() => {
    if (
      !expiresAt ||
      (connectionState !== 'awaiting_approval' &&
        connectionState !== 'connecting' &&
        connectionState !== 'connected')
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
  }, [connectionState, expiresAt]);

  const handleDownloadAll = () => {
    savedFiles.forEach((file, idx) => {
      if (!file.downloadUrl) return;
      window.setTimeout(() => {
        const anchor = document.createElement('a');
        anchor.href = file.downloadUrl!;
        anchor.download = file.name;
        anchor.rel = 'noopener';
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
      }, idx * 180);
    });
  };

  const senderStatusLabel =
    connectionState === 'completed'
      ? 'Delivered'
      : connectionState === 'transferring'
        ? 'Sending'
        : connectionState === 'connected'
          ? 'Connected'
          : connectionState === 'awaiting_approval'
            ? 'Pending Approval'
            : connectionState === 'connecting'
              ? 'Connecting'
              : connectionState === 'expired'
                ? 'Expired'
                : connectionState === 'connection_failed' || connectionState === 'cancelled'
                  ? 'Disconnected'
                  : 'Waiting';

  const receiverStatusLabel =
    connectionState === 'completed'
      ? 'Saved'
      : connectionState === 'transferring'
        ? 'Receiving'
        : connectionState === 'connected'
          ? 'Connected'
          : connectionState === 'expired'
            ? 'Expired'
            : connectionState === 'connection_failed' || connectionState === 'cancelled'
              ? 'Stopped'
              : 'Online';

  const isExpiringSoon = remainingMs !== null && remainingMs > 0 && remainingMs <= 120_000;

  return (
    <>
      <div className="flex h-full flex-col justify-between rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-5 sm:p-6 dark:border-[#27272A] dark:bg-[#18181B]">
        <div className="space-y-4">
          {/* Panel Header */}
          <div className="flex items-center justify-between gap-3 border-b border-[#E5E7EB] pb-3.5 dark:border-[#27272A]">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]">
                Incoming Files
              </h3>
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#A1A1AA]">
                {incomingFiles.length > 0
                  ? `${incomingFiles.length} ${incomingFiles.length === 1 ? 'file' : 'files'} · ${formatFileSize(totalBytes)}`
                  : 'Peer payload preview'}
              </p>
            </div>

            {connectionState === 'completed' ? (
              <span className="inline-flex items-center gap-1 font-mono text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Saved</span>
              </span>
            ) : (
              remainingMs !== null && (
                <span
                  title="Time remaining before inactive session expires"
                  className={`inline-flex items-center gap-1.5 font-mono text-xs tabular-nums ${
                    isExpiringSoon
                      ? 'font-semibold text-amber-600 dark:text-amber-400'
                      : 'text-[#64748B] dark:text-[#A1A1AA]'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>{formatCountdown(remainingMs)}</span>
                </span>
              )
            )}
          </div>

          {/* Sender & Receiver Device Status */}
          {showDeviceStrip && (
            <DeviceStatusPanel
              diagnostics={diagnostics}
              localRole="receiver"
              senderStatusText={senderStatusLabel}
              receiverStatusText={receiverStatusLabel}
            />
          )}

          {/* Dynamic Viewport */}
          <AnimatePresence mode="wait">
            {connectionState === 'idle' && (
              <motion.div
                key="state-idle"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="flex min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] px-5 py-8 text-center dark:border-[#27272A] dark:bg-[#09090B]"
              >
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] text-[#64748B] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA]">
                  <Inbox className="h-5 w-5" strokeWidth={1.8} />
                </span>
                <p className="font-display mt-4 text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]">
                  Ready to receive
                </p>
                <p className="mt-1.5 max-w-[270px] text-xs leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                  Enter the 8-character transfer code or scan a QR code to connect directly via WebRTC.
                </p>
              </motion.div>
            )}

            {connectionState === 'invalid_code' && (
              <motion.div
                key="state-invalid"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="flex min-h-[240px] flex-col items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/[0.05] px-5 py-8 text-center dark:border-amber-400/30 dark:bg-amber-400/[0.07]"
              >
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-amber-500/30 bg-[#FFFFFF] text-amber-600 dark:border-amber-400/30 dark:bg-[#18181B] dark:text-amber-400">
                  <AlertCircle className="h-5 w-5" strokeWidth={2} />
                </span>
                <p className="font-display mt-4 text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]">
                  Invalid transfer code
                </p>
                <p className="mt-1.5 max-w-[270px] text-xs leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                  {statusMessage}
                </p>
              </motion.div>
            )}

            {connectionState === 'expired' && (
              <motion.div
                key="state-expired"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="flex min-h-[240px] flex-col items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/[0.05] px-5 py-8 text-center dark:border-amber-400/30 dark:bg-amber-400/[0.07]"
              >
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-amber-500/30 bg-[#FFFFFF] text-amber-600 dark:border-amber-400/30 dark:bg-[#18181B] dark:text-amber-400">
                  <Clock className="h-5 w-5" strokeWidth={2} />
                </span>
                <p className="font-display mt-4 text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]">
                  Transfer session expired
                </p>
                <p className="mt-1.5 max-w-[290px] text-xs leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                  {statusMessage} Ask the sender to generate a new 8-character code or QR handoff.
                </p>
                <button
                  type="button"
                  onClick={onResetToIdle}
                  className="mt-4 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-1.5 text-xs font-medium text-[#111827] transition-colors hover:border-[#635BFF]/50 hover:text-[#635BFF] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-[#8B80FF]/50 dark:hover:text-[#8B80FF]"
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>Enter New Code</span>
                </button>
              </motion.div>
            )}

            {(connectionState === 'connection_failed' || connectionState === 'cancelled') && (
              <motion.div
                key={`state-${connectionState}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className={`flex min-h-[240px] flex-col items-center justify-center rounded-xl border px-5 py-8 text-center ${
                  connectionState === 'connection_failed'
                    ? 'border-red-500/30 bg-red-500/[0.04] dark:border-red-400/25 dark:bg-red-400/[0.07]'
                    : 'border-amber-500/35 bg-amber-500/[0.05] dark:border-amber-400/30 dark:bg-amber-400/[0.07]'
                }`}
              >
                <span
                  className={`inline-flex h-12 w-12 items-center justify-center rounded-xl border bg-[#FFFFFF] dark:bg-[#18181B] ${
                    connectionState === 'connection_failed'
                      ? 'border-red-500/30 text-red-600 dark:border-red-400/30 dark:text-red-400'
                      : 'border-amber-500/30 text-amber-600 dark:border-amber-400/30 dark:text-amber-400'
                  }`}
                >
                  {connectionState === 'connection_failed' ? (
                    <WifiOff className="h-5 w-5" strokeWidth={2} />
                  ) : (
                    <X className="h-5 w-5" strokeWidth={2} />
                  )}
                </span>
                <p className="font-display mt-4 text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]">
                  {connectionState === 'connection_failed'
                    ? 'Connection failed'
                    : 'Transfer cancelled'}
                </p>
                <p className="mt-1.5 max-w-[290px] text-xs leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                  {statusMessage}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={onRetryConnect}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-1.5 text-xs font-medium text-[#111827] transition-colors hover:border-[#635BFF]/50 hover:text-[#635BFF] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-[#8B80FF]/50 dark:hover:text-[#8B80FF]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.8} />
                    <span>Try Again</span>
                  </button>
                  <button
                    type="button"
                    onClick={onResetToIdle}
                    className="inline-flex min-h-[38px] items-center rounded-lg px-3 py-1.5 text-xs font-medium text-[#64748B] transition-colors hover:text-[#111827] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
                  >
                    Reset
                  </button>
                </div>
              </motion.div>
            )}

            {connectionState === 'completed' && (
              <motion.div
                key="state-completed"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-4"
              >
                <div className="rounded-xl border border-emerald-600/30 bg-emerald-600/[0.05] p-4 dark:border-emerald-400/25 dark:bg-emerald-400/[0.08]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <AnimatedCheckmark
                        size={20}
                        className="mt-0.5 text-emerald-600 dark:text-emerald-400"
                      />
                      <div>
                        <p className="font-display text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]">
                          Transfer completed
                        </p>
                        <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#A1A1AA]">
                          {savedFiles.length} {savedFiles.length === 1 ? 'file' : 'files'} ·{' '}
                          <span className="font-mono tabular-nums">
                            {formatFileSize(progress?.totalBytes ?? totalBytes)}
                          </span>
                          {progress && (
                            <>
                              {' '}
                              in{' '}
                              <span className="font-mono tabular-nums">
                                {formatDuration(progress.elapsedMs)}
                              </span>{' '}
                              ·{' '}
                              <span className="font-mono tabular-nums">
                                {formatTransferSpeed(progress.averageBytesPerSecond)}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    {savedFiles.length > 1 && savedFiles.some((f) => Boolean(f.downloadUrl)) && (
                      <button
                        type="button"
                        onClick={handleDownloadAll}
                        className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-emerald-600/30 bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-600/10 dark:border-emerald-400/30 dark:bg-[#18181B] dark:text-emerald-400"
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>Save All</span>
                      </button>
                    )}
                  </div>
                </div>

                <ul
                  aria-label="Completed received files"
                  className="max-h-[250px] divide-y divide-[#E5E7EB] overflow-y-auto rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#09090B]"
                >
                  {savedFiles.map((file) => {
                    const previewKind = isPreviewableFile(file.type, file.name);
                    return (
                      <li
                        key={file.id}
                        className="flex items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          {previewKind === 'image' && file.downloadUrl ? (
                            <img
                              src={file.downloadUrl}
                              alt={file.name}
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
                            <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#A1A1AA]">
                              .{file.extension.toLowerCase()} · {getFileTypeLabel(file.type, file.name)}{' '}
                              · <span className="font-mono tabular-nums">{formatFileSize(file.size)}</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {previewKind && file.downloadUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewFile({
                                  name: file.name,
                                  size: file.size,
                                  type: file.type,
                                  extension: file.extension,
                                  objectUrl: file.downloadUrl,
                                })
                              }
                              aria-label={`Preview ${file.name}`}
                              title={`Preview ${file.name}`}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] text-[#64748B] transition-colors hover:border-[#635BFF]/50 hover:text-[#635BFF] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:border-[#8B80FF]/50 dark:hover:text-[#8B80FF]"
                            >
                              <Eye className="h-4 w-4" strokeWidth={1.9} />
                            </button>
                          )}
                          {file.downloadUrl && (
                            <a
                              href={file.downloadUrl}
                              download={file.name}
                              aria-label={`Download ${file.name}`}
                              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] px-3 text-xs font-medium text-[#111827] transition-colors hover:border-[#635BFF]/50 hover:text-[#635BFF] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-[#8B80FF]/50 dark:hover:text-[#8B80FF]"
                            >
                              <Download className="h-3.5 w-3.5" strokeWidth={2} />
                              <span>Save</span>
                            </a>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </motion.div>
            )}

            {showFileManifest && (
              <motion.div
                key="state-manifest"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-4"
              >
                {(connectionState === 'awaiting_approval' ||
                  connectionState === 'connecting') && (
                  <div className="flex items-center gap-3 rounded-xl border border-[#635BFF]/30 bg-[#635BFF]/[0.04] px-4 py-3 text-xs dark:border-[#8B80FF]/30 dark:bg-[#8B80FF]/[0.07]">
                    {connectionState === 'awaiting_approval' ? (
                      <ShieldCheck
                        className="h-4 w-4 shrink-0 text-[#635BFF] dark:text-[#8B80FF]"
                        strokeWidth={2}
                      />
                    ) : (
                      <Loader2
                        className="h-4 w-4 shrink-0 animate-spin text-[#635BFF] dark:text-[#8B80FF]"
                        strokeWidth={2}
                      />
                    )}
                    <span className="text-[#111827] dark:text-[#FAFAFA]">{statusMessage}</span>
                  </div>
                )}

                {connectionState === 'transferring' && progress ? (
                  <TransferProgressBar metrics={progress} directionLabel="Receiving" />
                ) : (
                  <ul
                    aria-label="Incoming files list"
                    className="max-h-[210px] divide-y divide-[#E5E7EB] overflow-y-auto rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#09090B]"
                  >
                    {incomingFiles.map((file) => {
                      const isSaved = savedFiles.some(
                        (s) => s.name === file.name && s.size === file.size,
                      );
                      return (
                        <li
                          key={file.id}
                          className="flex items-center justify-between gap-3 px-4 py-3"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] text-[#635BFF] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#8B80FF]">
                              <FileTypeIcon mimeType={file.type} extension={file.extension} />
                            </span>
                            <div className="min-w-0">
                              <p
                                title={file.name}
                                className="truncate text-sm font-medium text-[#111827] dark:text-[#FAFAFA]"
                              >
                                {file.name}
                              </p>
                              <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#A1A1AA]">
                                .{file.extension.toLowerCase()} ·{' '}
                                {getFileTypeLabel(file.type, file.name)} ·{' '}
                                <span className="font-mono tabular-nums">
                                  {formatFileSize(file.size)}
                                </span>
                              </p>
                            </div>
                          </div>
                          {isSaved && (
                            <CheckCircle2
                              className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                              strokeWidth={2}
                            />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </motion.div>
            )}

            {!showFileManifest &&
              (connectionState === 'connecting' || connectionState === 'awaiting_approval') && (
                <motion.div
                  key="state-handshaking"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="flex min-h-[240px] flex-col items-center justify-center rounded-xl border border-[#635BFF]/30 bg-[#635BFF]/[0.04] px-5 py-8 text-center dark:border-[#8B80FF]/30 dark:bg-[#8B80FF]/[0.06]"
                >
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[#635BFF]/30 bg-[#FFFFFF] text-[#635BFF] dark:border-[#8B80FF]/35 dark:bg-[#18181B] dark:text-[#8B80FF]">
                    <Loader2 className="h-5 w-5 animate-spin" strokeWidth={2} />
                  </span>
                  <p className="font-display mt-4 text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]">
                    {connectionState === 'awaiting_approval'
                      ? 'Awaiting sender approval'
                      : 'Negotiating peer connection'}
                  </p>
                  <p className="mt-1.5 max-w-[270px] text-xs leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                    {statusMessage}
                  </p>
                  <div className="mt-4 h-1 w-40 overflow-hidden rounded-full bg-[#E5E7EB] dark:bg-[#27272A]">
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
                </motion.div>
              )}
          </AnimatePresence>
        </div>

        {/* Bottom Action Controls */}
        <div className="mt-5 border-t border-[#E5E7EB] pt-4 dark:border-[#27272A]">
          {connectionState === 'connected' ? (
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <motion.button
                type="button"
                onClick={onAcceptAndDownload}
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.99 }}
                transition={{ duration: 0.15 }}
                className="inline-flex flex-1 min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#635BFF] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#544CE8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#635BFF] whitespace-nowrap dark:bg-[#8B80FF] dark:text-[#09090B] dark:hover:bg-[#9B91FF] dark:focus-visible:outline-[#8B80FF]"
              >
                <Download className="h-4 w-4" strokeWidth={2} />
                <span>Accept &amp; Download</span>
              </motion.button>
              <button
                type="button"
                onClick={onCancelTransfer}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-2.5 text-sm font-medium text-[#111827] transition-colors hover:border-red-500/40 hover:text-red-600 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:hover:text-red-400"
              >
                <X className="h-4 w-4" strokeWidth={2} />
                <span>Cancel</span>
              </button>
            </div>
          ) : connectionState === 'transferring' ||
            connectionState === 'connecting' ||
            connectionState === 'awaiting_approval' ? (
            <button
              type="button"
              onClick={onCancelTransfer}
              className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-5 py-2.5 text-sm font-medium text-[#111827] transition-colors hover:border-red-500/40 hover:text-red-600 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:hover:border-red-400/40 dark:hover:text-red-400"
            >
              <X className="h-4 w-4" strokeWidth={2} />
              <span>
                {connectionState === 'transferring' ? 'Cancel Transfer' : 'Cancel Connection'}
              </span>
            </button>
          ) : connectionState === 'completed' ? (
            <button
              type="button"
              onClick={onResetToIdle}
              className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-5 py-2.5 text-sm font-medium text-[#111827] transition-colors hover:border-[#635BFF]/50 hover:text-[#635BFF] dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:hover:border-[#8B80FF]/50 dark:hover:text-[#8B80FF]"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={2} />
              <span>Receive Another Transfer</span>
            </button>
          ) : (
            <button
              type="button"
              disabled
              className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#E5E7EB] px-5 py-2.5 text-sm font-medium text-[#64748B] cursor-not-allowed whitespace-nowrap dark:bg-[#27272A] dark:text-[#A1A1AA]"
            >
              <Download className="h-4 w-4" strokeWidth={2} />
              <span>Accept &amp; Download</span>
            </button>
          )}
        </div>
      </div>

      <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </>
  );
}
