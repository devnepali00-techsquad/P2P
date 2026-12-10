import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  Files,
  FolderOpen,
  KeyRound,
  Plus,
  RefreshCw,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { checkBrowserWebRTCSupport } from '../services/webrtcContract';
import { SenderTransferController } from '../services/webrtcTransfer';
import type {
  InterruptedSessionSnapshot,
  InvalidFileIssue,
  PeerStatusSnapshot,
  SendTransferPhase,
  SendWorkspaceView,
  StagedFile,
  TransferProgressMetrics,
} from '../types/transfer';
import { getLocalDeviceInfo } from '../utils/deviceInfo';
import { formatFileSize, getFileExtension } from '../utils/formatters';
import {
  clearSessionSnapshot,
  consumeInterruptedSession,
  saveActiveSessionSnapshot,
} from '../utils/sessionRecovery';
import { FilePreviewModal, type PreviewTargetFile } from './FilePreviewModal';
import { FileQueueItem } from './FileQueueItem';
import { SendSessionPanel } from './SendSessionPanel';

interface SendFilesProps {
  isHighlighted?: boolean;
}

const MAX_BROWSER_RECOMMENDED_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB safety hint

const INITIAL_DIAGNOSTICS: PeerStatusSnapshot = {
  senderDevice: getLocalDeviceInfo(),
  receiverDevice: null,
  signalingState: 'disconnected',
  peerChannelState: 'idle',
  networkOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
};

export function SendFiles({ isHighlighted = false }: SendFilesProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const controllerRef = useRef<SenderTransferController | null>(null);

  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const [invalidIssues, setInvalidIssues] = useState<InvalidFileIssue[]>([]);
  const [duplicateNotice, setDuplicateNotice] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [workspaceView, setWorkspaceView] = useState<SendWorkspaceView>('queue');

  const [transferPhase, setTransferPhase] = useState<SendTransferPhase>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [sessionCode, setSessionCode] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [progress, setProgress] = useState<TransferProgressMetrics | null>(null);
  const [diagnostics, setDiagnostics] = useState<PeerStatusSnapshot>(INITIAL_DIAGNOSTICS);
  const [previewFile, setPreviewFile] = useState<PreviewTargetFile | null>(null);
  const [interruptedSession, setInterruptedSession] =
    useState<InterruptedSessionSnapshot | null>(null);

  const webrtcSupported = checkBrowserWebRTCSupport();

  const createController = () =>
    new SenderTransferController({
      onPhaseChange: (phase, message) => {
        setTransferPhase(phase);
        setStatusMessage(message);
      },
      onSessionCode: (code, expiration) => {
        setSessionCode(code);
        setExpiresAt(expiration);
      },
      onSessionExpirationUpdated: (expiration) => {
        setExpiresAt(expiration);
      },
      onProgress: (metrics) => {
        setProgress(metrics);
      },
      onDiagnosticsChange: (snapshot) => {
        setDiagnostics(snapshot);
      },
    });

  useEffect(() => {
    const recovered = consumeInterruptedSession('sender');
    if (recovered && recovered.files.length > 0) {
      setInterruptedSession(recovered);
    }

    const controller = createController();
    controllerRef.current = controller;

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  // Keep sessionStorage snapshot synced while active so refresh recovery can inform the user
  useEffect(() => {
    const isLive =
      workspaceView === 'session' &&
      (transferPhase === 'creating_session' ||
        transferPhase === 'waiting_for_receiver' ||
        transferPhase === 'pending_approval' ||
        transferPhase === 'connecting' ||
        transferPhase === 'connected_waiting_accept' ||
        transferPhase === 'transferring');

    if (isLive && stagedFiles.length > 0) {
      saveActiveSessionSnapshot({
        role: 'sender',
        code: sessionCode,
        phase: transferPhase,
        files: stagedFiles.map((f) => ({ name: f.name, size: f.size, type: f.type })),
        expiresAt,
        updatedAt: Date.now(),
      });
    } else if (
      transferPhase === 'completed' ||
      transferPhase === 'cancelled' ||
      transferPhase === 'expired' ||
      transferPhase === 'idle'
    ) {
      clearSessionSnapshot('sender');
    }
  }, [expiresAt, sessionCode, stagedFiles, transferPhase, workspaceView]);

  // Warn before accidental browser refresh/tab close during an active transfer or waiting session
  useEffect(() => {
    const shouldWarnUnload =
      workspaceView === 'session' &&
      (transferPhase === 'waiting_for_receiver' ||
        transferPhase === 'pending_approval' ||
        transferPhase === 'connecting' ||
        transferPhase === 'connected_waiting_accept' ||
        transferPhase === 'transferring');

    if (!shouldWarnUnload) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [transferPhase, workspaceView]);

  const processIncomingFiles = (incomingList: File[], extraIssues: InvalidFileIssue[] = []) => {
    const validFiles: StagedFile[] = [];
    const foundIssues: InvalidFileIssue[] = [...extraIssues];
    let skippedDuplicates = 0;

    const existingSignatures = new Set(
      stagedFiles.map((f) => `${f.name}::${f.size}::${f.lastModified}`),
    );

    incomingList.forEach((file, index) => {
      if (file.size === 0) {
        foundIssues.push({
          id: `zero-${file.name}-${Date.now()}-${index}`,
          fileName: file.name || 'Unnamed file',
          reason: 'Empty file (0 B) cannot be transferred.',
        });
        return;
      }

      if (file.size > MAX_BROWSER_RECOMMENDED_BYTES) {
        foundIssues.push({
          id: `limit-${file.name}-${Date.now()}-${index}`,
          fileName: file.name,
          reason: 'Exceeds the 10 GB single-file browser transfer threshold.',
        });
        return;
      }

      const signature = `${file.name}::${file.size}::${file.lastModified}`;
      if (existingSignatures.has(signature)) {
        skippedDuplicates += 1;
        return;
      }

      existingSignatures.add(signature);
      validFiles.push({
        id: `${file.name}-${file.size}-${file.lastModified}-${Date.now()}-${index}`,
        name: file.name,
        extension: getFileExtension(file.name),
        size: file.size,
        type: file.type,
        lastModified: file.lastModified,
        fileRef: file,
      });
    });

    if (validFiles.length > 0) {
      setInterruptedSession(null);
      if (workspaceView === 'session') {
        controllerRef.current?.cancelTransfer('File queue updated by sender.');
        setSessionCode(null);
        setExpiresAt(null);
        setProgress(null);
      }
      setStagedFiles((prev) => [...prev, ...validFiles]);
      setWorkspaceView('queue');
    }

    setInvalidIssues(foundIssues);
    if (skippedDuplicates > 0) {
      setDuplicateNotice(
        `Skipped ${skippedDuplicates} duplicate ${skippedDuplicates === 1 ? 'file' : 'files'} already in the list.`,
      );
    } else {
      setDuplicateNotice(null);
    }
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const issues: InvalidFileIssue[] = [];
    const items = e.dataTransfer.items ? Array.from(e.dataTransfer.items) : [];
    const droppedFiles = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];

    if (items.length > 0) {
      const directoryNames = new Set<string>();
      items.forEach((item) => {
        if (item.kind === 'file' && typeof item.webkitGetAsEntry === 'function') {
          const entry = item.webkitGetAsEntry();
          if (entry?.isDirectory) {
            directoryNames.add(entry.name);
            issues.push({
              id: `dir-${entry.name}-${Date.now()}`,
              fileName: entry.name,
              reason:
                'Folders cannot be dropped directly. Compress into a .zip or select files inside.',
            });
          }
        }
      });

      const filteredFiles = droppedFiles.filter((f) => !directoryNames.has(f.name));
      if (filteredFiles.length === 0 && issues.length === 0) {
        issues.push({
          id: `non-file-${Date.now()}`,
          fileName: 'Unsupported drop item',
          reason: 'Only local files from your device can be dropped here.',
        });
      }
      processIncomingFiles(filteredFiles, issues);
      return;
    }

    if (droppedFiles.length === 0) {
      issues.push({
        id: `empty-drop-${Date.now()}`,
        fileName: 'Unsupported drop item',
        reason: 'Only local files from your device can be dropped here.',
      });
    }
    processIncomingFiles(droppedFiles, issues);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files ? Array.from(e.target.files) : [];
    if (selected.length > 0) {
      processIncomingFiles(selected);
    }
    e.target.value = '';
  };

  const handleRemoveFile = (id: string) => {
    setStagedFiles((prev) => {
      const next = prev.filter((item) => item.id !== id);
      if (next.length === 0) {
        setWorkspaceView('queue');
      }
      return next;
    });
  };

  const handleClearAll = () => {
    controllerRef.current?.cancelTransfer();
    clearSessionSnapshot('sender');
    setStagedFiles([]);
    setInvalidIssues([]);
    setDuplicateNotice(null);
    setSessionCode(null);
    setExpiresAt(null);
    setProgress(null);
    setTransferPhase('idle');
    setWorkspaceView('queue');
  };

  const startLiveSession = () => {
    if (stagedFiles.length === 0 || !controllerRef.current) return;
    setInterruptedSession(null);
    setInvalidIssues([]);
    setDuplicateNotice(null);
    setSessionCode(null);
    setExpiresAt(null);
    setProgress(null);
    setWorkspaceView('session');
    void controllerRef.current.startSession(stagedFiles);
  };

  const handleCancelSession = () => {
    controllerRef.current?.cancelTransfer();
    clearSessionSnapshot('sender');
    setSessionCode(null);
    setExpiresAt(null);
  };

  const handleEditFiles = () => {
    controllerRef.current?.dispose();
    clearSessionSnapshot('sender');
    controllerRef.current = createController();
    setSessionCode(null);
    setExpiresAt(null);
    setProgress(null);
    setTransferPhase('idle');
    setWorkspaceView('queue');
  };

  const openFilePicker = () => {
    fileInputRef.current?.click();
  };

  const totalBytes = stagedFiles.reduce((acc, file) => acc + file.size, 0);
  const hasFiles = stagedFiles.length > 0;
  const inSession = workspaceView === 'session' && hasFiles;

  return (
    <section
      id="send"
      className="scroll-mt-16 border-b border-[#E5E7EB] bg-[#F8FAFC] py-16 sm:py-20 lg:py-24 dark:border-[#27272A] dark:bg-[#09090B]"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
          className="mb-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"
        >
          <div>
            <p className="text-xs font-semibold tracking-wide text-[#635BFF] dark:text-[#8B80FF]">
              01 · Outbound Transfer
            </p>
            <h2 className="font-display mt-2 text-balance text-2xl font-bold tracking-tight text-[#111827] sm:text-3xl dark:text-[#FAFAFA]">
              Send Files
            </h2>
            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[#64748B] sm:text-base dark:text-[#A1A1AA] dark:tracking-[0.005em]">
              Drop files directly from your device to create an 8-character WebRTC transfer session. Files stream directly browser-to-browser.
            </p>
          </div>
          <div className="text-xs text-[#64748B] dark:text-[#A1A1AA]">
            WebRTC Engine: {webrtcSupported ? 'Browser Supported' : 'Unavailable'}
          </div>
        </motion.div>

        {/* Browser Refresh Recovery Notice */}
        <AnimatePresence>
          {interruptedSession && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              role="status"
              className="mb-6 flex flex-col justify-between gap-4 rounded-xl border border-amber-500/35 bg-amber-500/[0.06] p-4 sm:flex-row sm:items-center dark:border-amber-400/30 dark:bg-amber-400/[0.08]"
            >
              <div className="flex items-start gap-3">
                <RefreshCw
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                  strokeWidth={2}
                />
                <div className="text-xs">
                  <p className="font-semibold text-[#111827] dark:text-[#FAFAFA]">
                    Previous outbound session was interrupted by a page refresh
                  </p>
                  <p className="mt-1 text-[#64748B] dark:text-[#A1A1AA]">
                    Browsers release local file handles on reload ({interruptedSession.files.length}{' '}
                    {interruptedSession.files.length === 1 ? 'file' : 'files'}:{' '}
                    {interruptedSession.files
                      .slice(0, 3)
                      .map((f) => f.name)
                      .join(', ')}
                    {interruptedSession.files.length > 3
                      ? `, +${interruptedSession.files.length - 3} more`
                      : ''}
                    ). Select your files again to generate a fresh code.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={openFilePicker}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#635BFF] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#544CE8] dark:bg-[#8B80FF] dark:text-[#09090B]"
                >
                  <FolderOpen className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>Re-select Files</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInterruptedSession(null)}
                  aria-label="Dismiss recovery notice"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] hover:text-[#111827] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
                >
                  <X className="h-4 w-4" strokeWidth={2} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className={`rounded-2xl border bg-[#FFFFFF] p-5 shadow-xs transition-colors duration-200 sm:p-8 dark:bg-[#18181B] ${
            isHighlighted
              ? 'border-[#635BFF] dark:border-[#8B80FF]'
              : 'border-[#E5E7EB] dark:border-[#27272A]'
          }`}
        >
          <div className="grid grid-cols-1 gap-7 lg:grid-cols-12 lg:gap-8">
            {/* Left Column: Drag & Drop Area */}
            <div className="flex flex-col lg:col-span-7">
              <div
                role="region"
                aria-label="File upload dropzone"
                onDragEnter={handleDragEnter}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`relative flex min-h-[280px] flex-1 flex-col items-center justify-center rounded-xl border border-dashed px-5 py-10 text-center transition-all duration-150 sm:min-h-[340px] sm:px-8 ${
                  isDragging
                    ? 'border-[#635BFF] bg-[#635BFF]/[0.05] ring-3 ring-[#635BFF]/10 dark:border-[#8B80FF] dark:bg-[#8B80FF]/[0.08] dark:ring-[#8B80FF]/15'
                    : 'border-[#E5E7EB] bg-[#F8FAFC] hover:border-[#635BFF]/50 dark:border-[#27272A] dark:bg-[#09090B] dark:hover:border-[#8B80FF]/50'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  onChange={handleFileChange}
                  className="sr-only"
                  aria-label="Browse files from your device"
                />

                <motion.div
                  animate={{
                    scale: isDragging ? 1.08 : 1,
                    y: isDragging ? -4 : 0,
                  }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className={`mb-4 inline-flex h-14 w-14 items-center justify-center rounded-xl border shadow-xs transition-colors ${
                    isDragging
                      ? 'border-[#635BFF]/40 bg-[#635BFF] text-white dark:border-[#8B80FF]/40 dark:bg-[#8B80FF] dark:text-[#09090B]'
                      : 'border-[#E5E7EB] bg-[#FFFFFF] text-[#635BFF] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#8B80FF]'
                  }`}
                >
                  <UploadCloud className="h-6 w-6" strokeWidth={1.8} />
                </motion.div>

                <h3 className="font-display text-base font-semibold text-[#111827] sm:text-lg dark:text-[#FAFAFA]">
                  {isDragging ? 'Drop files to add them' : 'Drag and drop files here'}
                </h3>
                <p className="mt-1.5 max-w-sm text-sm text-[#64748B] dark:text-[#A1A1AA]">
                  Select multiple files of any format directly from your computer or mobile device.
                </p>

                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <motion.button
                    type="button"
                    onClick={openFilePicker}
                    whileHover={{ scale: 1.01 }}
                    whileTap={{ scale: 0.98 }}
                    transition={{ duration: 0.15 }}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#635BFF] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#544CE8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#635BFF] whitespace-nowrap shrink-0 dark:bg-[#8B80FF] dark:text-[#09090B] dark:hover:bg-[#9B91FF] dark:focus-visible:outline-[#8B80FF]"
                  >
                    {hasFiles ? (
                      <>
                        <Plus className="h-4 w-4" strokeWidth={2} />
                        <span>Add More Files</span>
                      </>
                    ) : (
                      <>
                        <FolderOpen className="h-4 w-4" strokeWidth={2} />
                        <span>Browse Files</span>
                      </>
                    )}
                  </motion.button>
                </div>

                <p className="mt-6 text-xs text-[#64748B] dark:text-[#A1A1AA]">
                  Direct binary DataChannel streaming · Preserves original filenames &amp; MIME types
                </p>
              </div>

              <AnimatePresence>
                {(invalidIssues.length > 0 || duplicateNotice) && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    role="alert"
                    className="mt-4 rounded-xl border border-amber-500/35 bg-amber-500/[0.06] p-4 text-xs dark:border-amber-400/30 dark:bg-amber-400/[0.08]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle
                          className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                          strokeWidth={2}
                        />
                        <div className="space-y-1.5">
                          {invalidIssues.length > 0 && (
                            <div>
                              <p className="font-semibold text-[#111827] dark:text-[#FAFAFA]">
                                Some items could not be added
                              </p>
                              <ul className="mt-1 space-y-1 text-[#64748B] dark:text-[#A1A1AA]">
                                {invalidIssues.map((issue) => (
                                  <li key={issue.id}>
                                    <span className="font-medium text-[#111827] dark:text-[#FAFAFA]">
                                      {issue.fileName}
                                    </span>{' '}
                                    — {issue.reason}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {duplicateNotice && (
                            <p className="text-[#64748B] dark:text-[#A1A1AA]">
                              {duplicateNotice}
                            </p>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setInvalidIssues([]);
                          setDuplicateNotice(null);
                        }}
                        aria-label="Dismiss file notice"
                        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#64748B] transition-colors hover:bg-black/5 hover:text-[#111827] dark:text-[#A1A1AA] dark:hover:bg-white/10 dark:hover:text-[#FAFAFA]"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={2} />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Right Column: File Queue OR Live WebRTC Session Panel */}
            <div className="flex flex-col lg:col-span-5">
              <AnimatePresence mode="wait">
                {inSession ? (
                  <SendSessionPanel
                    key="session"
                    fileCount={stagedFiles.length}
                    totalBytes={totalBytes}
                    phase={transferPhase}
                    statusMessage={statusMessage}
                    sessionCode={sessionCode}
                    expiresAt={expiresAt}
                    progress={progress}
                    diagnostics={diagnostics}
                    onApproveReceiver={() => void controllerRef.current?.approveReceiver()}
                    onRejectReceiver={() => void controllerRef.current?.rejectReceiver()}
                    onCancel={handleCancelSession}
                    onRetry={startLiveSession}
                    onEditFiles={handleEditFiles}
                  />
                ) : (
                  <motion.div
                    key="queue"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="flex h-full flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3.5 dark:border-[#27272A]">
                        <div className="flex items-center gap-2">
                          <h3 className="font-display text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]">
                            Selected Files
                          </h3>
                          <span className="font-mono text-xs text-[#64748B] tabular-nums dark:text-[#A1A1AA]">
                            {stagedFiles.length} {stagedFiles.length === 1 ? 'file' : 'files'}
                          </span>
                        </div>

                        {hasFiles && (
                          <button
                            type="button"
                            onClick={handleClearAll}
                            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2 text-xs font-medium text-[#64748B] transition-colors hover:bg-[#F8FAFC] hover:text-[#111827] whitespace-nowrap shrink-0 dark:text-[#A1A1AA] dark:hover:bg-[#09090B] dark:hover:text-[#FAFAFA]"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                            <span>Clear All</span>
                          </button>
                        )}
                      </div>

                      <div className="mt-4">
                        <AnimatePresence mode="wait">
                          {!hasFiles ? (
                            <motion.div
                              key="empty-state"
                              initial={{ opacity: 0, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -4 }}
                              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                              className="flex min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] px-5 py-8 text-center dark:border-[#27272A] dark:bg-[#09090B]"
                            >
                              <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] text-[#64748B] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA]">
                                <Files className="h-5 w-5" strokeWidth={1.8} />
                              </span>
                              <p className="font-display mt-4 text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]">
                                No files selected
                              </p>
                              <p className="mt-1.5 max-w-[260px] text-xs leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                                Drop files on the left or click Browse Files to review file details, previews, and total payload size.
                              </p>
                              <motion.button
                                type="button"
                                whileHover={{ scale: 1.01 }}
                                whileTap={{ scale: 0.98 }}
                                transition={{ duration: 0.14 }}
                                onClick={openFilePicker}
                                className="mt-4 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-1.5 text-xs font-medium text-[#111827] transition-colors hover:border-[#635BFF]/50 hover:text-[#635BFF] whitespace-nowrap dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-[#8B80FF]/50 dark:hover:text-[#8B80FF]"
                              >
                                <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.8} />
                                <span>Choose Files</span>
                              </motion.button>
                            </motion.div>
                          ) : (
                            <motion.ul
                              key="file-list"
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.16 }}
                              aria-label="Selected files queue"
                              className="max-h-[250px] divide-y divide-[#E5E7EB] overflow-y-auto rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#09090B]"
                            >
                              <AnimatePresence initial={false}>
                                {stagedFiles.map((file) => (
                                  <FileQueueItem
                                    key={file.id}
                                    file={file}
                                    onRemove={handleRemoveFile}
                                    onPreview={(target) =>
                                      setPreviewFile({
                                        name: target.name,
                                        size: target.size,
                                        type: target.type,
                                        extension: target.extension,
                                        fileRef: target.fileRef,
                                      })
                                    }
                                  />
                                ))}
                              </AnimatePresence>
                            </motion.ul>
                          )}
                        </AnimatePresence>
                      </div>
                    </div>

                    <div className="mt-5 border-t border-[#E5E7EB] pt-4 dark:border-[#27272A]">
                      <div className="mb-4 flex items-center justify-between text-xs text-[#64748B] dark:text-[#A1A1AA]">
                        <span>
                          Total selected ({stagedFiles.length}{' '}
                          {stagedFiles.length === 1 ? 'file' : 'files'})
                        </span>
                        <span className="font-mono text-sm font-semibold text-[#111827] tabular-nums dark:text-[#FAFAFA]">
                          {formatFileSize(totalBytes)}
                        </span>
                      </div>

                      <motion.button
                        type="button"
                        onClick={startLiveSession}
                        disabled={!hasFiles || !webrtcSupported}
                        whileHover={hasFiles ? { scale: 1.01 } : undefined}
                        whileTap={hasFiles ? { scale: 0.99 } : undefined}
                        transition={{ duration: 0.15 }}
                        className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#635BFF] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#544CE8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#635BFF] disabled:cursor-not-allowed disabled:bg-[#E5E7EB] disabled:text-[#64748B] whitespace-nowrap dark:bg-[#8B80FF] dark:text-[#09090B] dark:hover:bg-[#9B91FF] dark:focus-visible:outline-[#8B80FF] dark:disabled:bg-[#27272A] dark:disabled:text-[#A1A1AA]"
                      >
                        <KeyRound className="h-4 w-4" strokeWidth={2} />
                        <span>Generate Transfer Code</span>
                      </motion.button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </motion.div>
      </div>

      <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
    </section>
  );
}
