import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, ClipboardPaste, X } from 'lucide-react';
import { motion } from 'motion/react';
import { ReceiverTransferController } from '../services/webrtcTransfer';
import type {
  CompletedReceivedFile,
  IncomingFileItem,
  ReceiveConnectionState,
  TransferProgressMetrics,
} from '../types/transfer';
import {
  isValidTransferCode,
  normalizeTransferCode,
  stripTransferCode,
} from '../utils/formatters';
import { ConnectionStatusBanner } from './ConnectionStatusBanner';
import { IncomingFilesPreview } from './IncomingFilesPreview';
import { QrScannerPlaceholder } from './QrScannerPlaceholder';

interface ReceiveFilesProps {
  isHighlighted?: boolean;
}

const IDLE_MESSAGE = 'Waiting for an 8-character uppercase alphanumeric transfer code.';

export function ReceiveFiles({ isHighlighted = false }: ReceiveFilesProps) {
  const controllerRef = useRef<ReceiverTransferController | null>(null);

  const [code, setCode] = useState('');
  const [connectionState, setConnectionState] = useState<ReceiveConnectionState>('idle');
  const [statusMessage, setStatusMessage] = useState<string>(IDLE_MESSAGE);
  const [validationHint, setValidationHint] = useState<string | null>(null);
  const [incomingFiles, setIncomingFiles] = useState<IncomingFileItem[]>([]);
  const [savedFiles, setSavedFiles] = useState<CompletedReceivedFile[]>([]);
  const [progress, setProgress] = useState<TransferProgressMetrics | null>(null);

  useEffect(() => {
    const controller = new ReceiverTransferController({
      onStateChange: (state, message) => {
        setConnectionState(state);
        setStatusMessage(message);
      },
      onManifest: (files) => {
        setIncomingFiles(files);
      },
      onProgress: (metrics) => {
        setProgress(metrics);
      },
      onFileSaved: (file) => {
        setSavedFiles((prev) => [...prev, file]);
      },
    });
    controllerRef.current = controller;

    // Pre-fill code if opened from a scanned QR handoff URL (?code=XXXXXXXX)
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlCode = params.get('code');
      if (urlCode) {
        const formatted = normalizeTransferCode(urlCode);
        if (formatted) {
          setCode(formatted);
          if (isValidTransferCode(formatted)) {
            setStatusMessage(`Loaded code ${formatted} from link. Select Connect to request pairing.`);
          }
        }
      }
    }

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  const handleCodeChange = (raw: string) => {
    const hasDisallowedChars = /[^A-Za-z0-9-\s]/.test(raw);
    const formatted = normalizeTransferCode(raw);
    setCode(formatted);

    if (hasDisallowedChars) {
      setValidationHint('Only uppercase letters (A–Z) and numbers (0–9) are allowed.');
    } else {
      setValidationHint(null);
    }

    if (formatted.length === 0) {
      setConnectionState('idle');
      setStatusMessage(IDLE_MESSAGE);
      return;
    }

    if (isValidTransferCode(formatted)) {
      setConnectionState('idle');
      setStatusMessage(`Code ${formatted} ready. Select Connect to request pairing.`);
    } else {
      setConnectionState('idle');
      const remaining = 8 - stripTransferCode(formatted).length;
      setStatusMessage(
        `Enter ${remaining} more ${remaining === 1 ? 'character' : 'characters'} to complete the 8-character code.`,
      );
    }
  };

  const handlePasteCode = async () => {
    setValidationHint(null);

    try {
      if (!navigator.clipboard || !navigator.clipboard.readText) {
        setConnectionState('invalid_code');
        setStatusMessage(
          'Clipboard API is unavailable in this browser context. Type the code manually.',
        );
        return;
      }

      const rawText = await navigator.clipboard.readText();
      // Support pasting full share URLs or raw codes
      let candidate = rawText;
      try {
        const maybeUrl = new URL(rawText.trim());
        const urlCode = maybeUrl.searchParams.get('code');
        if (urlCode) candidate = urlCode;
      } catch {
        // Not a URL, treat as raw code
      }

      const formatted = normalizeTransferCode(candidate);
      if (!formatted) {
        setConnectionState('invalid_code');
        setStatusMessage('Clipboard did not contain valid alphanumeric characters.');
        return;
      }

      setCode(formatted);
      if (isValidTransferCode(formatted)) {
        setConnectionState('idle');
        setStatusMessage(`Pasted ${formatted} from clipboard. Select Connect to proceed.`);
      } else {
        setConnectionState('invalid_code');
        setStatusMessage(
          `Pasted "${formatted}" is incomplete. Transfer codes require 8 alphanumeric characters.`,
        );
      }
    } catch {
      setConnectionState('invalid_code');
      setStatusMessage('Clipboard access was denied. Paste directly into the input field instead.');
    }
  };

  const handleClear = () => {
    controllerRef.current?.reset();
    setCode('');
    setValidationHint(null);
    setIncomingFiles([]);
    setSavedFiles([]);
    setProgress(null);
    setConnectionState('idle');
    setStatusMessage(IDLE_MESSAGE);
  };

  const attemptConnect = () => {
    setValidationHint(null);

    if (!code.trim()) {
      setConnectionState('invalid_code');
      setStatusMessage('Transfer code is required. Enter or paste an 8-character code first.');
      return;
    }

    if (!isValidTransferCode(code)) {
      setConnectionState('invalid_code');
      setStatusMessage(
        `"${code}" is invalid. Enter 8 uppercase alphanumeric characters (e.g. A7K9-2M4P).`,
      );
      return;
    }

    setIncomingFiles([]);
    setSavedFiles([]);
    setProgress(null);
    void controllerRef.current?.connectWithCode(code);
  };

  const handleConnectSubmit = (e: FormEvent) => {
    e.preventDefault();
    attemptConnect();
  };

  const codeComplete = isValidTransferCode(code);
  const isBusy =
    connectionState === 'connecting' ||
    connectionState === 'awaiting_approval' ||
    connectionState === 'connected' ||
    connectionState === 'transferring';

  return (
    <section
      id="receive"
      className="scroll-mt-16 border-b border-[#E5E7EB] bg-[#FFFFFF] py-16 sm:py-20 lg:py-24 dark:border-[#27272A] dark:bg-[#18181B]/45"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
          className="mb-10"
        >
          <p className="text-xs font-medium text-[#635BFF] dark:text-[#8B80FF]">
            02 · Inbound Transfer
          </p>
          <h2 className="font-display mt-1.5 text-2xl font-bold tracking-tight text-[#111827] sm:text-3xl dark:text-[#FAFAFA]">
            Receive Files
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#64748B] sm:text-base dark:text-[#A1A1AA]">
            Enter the 8-character transfer code from the sender to establish a direct peer-to-peer WebRTC download.
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className={`rounded-2xl border bg-[#F8FAFC] p-5 shadow-xs transition-colors duration-200 sm:p-8 dark:bg-[#09090B] ${
            isHighlighted
              ? 'border-[#635BFF] dark:border-[#8B80FF]'
              : 'border-[#E5E7EB] dark:border-[#27272A]'
          }`}
        >
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-7">
            {/* Left Column: Transfer Code Form + QR Scanner */}
            <div className="flex flex-col gap-6 lg:col-span-6">
              <form
                onSubmit={handleConnectSubmit}
                noValidate
                className="flex flex-col justify-between rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-5 sm:p-6 dark:border-[#27272A] dark:bg-[#18181B]"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="transfer-code-input"
                      className="font-display text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]"
                    >
                      Transfer Code
                    </label>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={handlePasteCode}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#111827] transition-colors hover:border-[#635BFF]/50 hover:text-[#635BFF] disabled:pointer-events-none disabled:opacity-45 whitespace-nowrap shrink-0 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:hover:border-[#8B80FF]/50 dark:hover:text-[#8B80FF]"
                      >
                        <ClipboardPaste className="h-3.5 w-3.5" strokeWidth={1.8} />
                        <span>Paste Code</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleClear}
                        disabled={code.length === 0 && connectionState === 'idle'}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#64748B] transition-colors hover:border-[#111827]/25 hover:text-[#111827] disabled:pointer-events-none disabled:opacity-45 whitespace-nowrap shrink-0 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA] dark:hover:border-[#FAFAFA]/25 dark:hover:text-[#FAFAFA]"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={1.8} />
                        <span>Clear</span>
                      </button>
                    </div>
                  </div>

                  {/* Uppercase 8-char Alphanumeric Input */}
                  <div className="mt-4">
                    <input
                      id="transfer-code-input"
                      type="text"
                      inputMode="text"
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      disabled={isBusy}
                      maxLength={9}
                      value={code}
                      onChange={(e) => handleCodeChange(e.target.value)}
                      placeholder="A7K9-2M4P"
                      aria-invalid={connectionState === 'invalid_code'}
                      className={`w-full rounded-xl border bg-[#F8FAFC] px-4 py-4 text-center font-mono text-2xl font-semibold tracking-[0.18em] text-[#111827] uppercase placeholder:text-[#64748B]/40 focus:outline-none focus:ring-3 tabular-nums transition-colors disabled:opacity-60 sm:text-3xl dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-[#A1A1AA]/35 ${
                        connectionState === 'invalid_code'
                          ? 'border-amber-500/60 focus:border-amber-500 focus:ring-amber-500/15 dark:border-amber-400/50'
                          : codeComplete
                            ? 'border-[#635BFF] focus:border-[#635BFF] focus:ring-[#635BFF]/15 dark:border-[#8B80FF] dark:focus:border-[#8B80FF] dark:focus:ring-[#8B80FF]/20'
                            : 'border-[#E5E7EB] focus:border-[#635BFF] focus:ring-[#635BFF]/15 dark:border-[#27272A] dark:focus:border-[#8B80FF] dark:focus:ring-[#8B80FF]/20'
                      }`}
                    />
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-[#64748B] dark:text-[#A1A1AA]">
                    <span>
                      {validationHint ?? 'Format: 8 uppercase alphanumeric characters'}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">
                      {stripTransferCode(code).length}/8
                    </span>
                  </div>
                </div>

                <div className="mt-5 space-y-4">
                  <motion.button
                    type="submit"
                    disabled={isBusy}
                    whileHover={!isBusy ? { scale: 1.01 } : undefined}
                    whileTap={!isBusy ? { scale: 0.99 } : undefined}
                    transition={{ duration: 0.15 }}
                    className="inline-flex w-full min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#635BFF] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#544CE8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#635BFF] disabled:cursor-not-allowed disabled:bg-[#E5E7EB] disabled:text-[#64748B] whitespace-nowrap dark:bg-[#8B80FF] dark:text-[#09090B] dark:hover:bg-[#9B91FF] dark:focus-visible:outline-[#8B80FF] dark:disabled:bg-[#27272A] dark:disabled:text-[#A1A1AA]"
                  >
                    <span>Connect</span>
                    <ArrowRight className="h-4 w-4" strokeWidth={2} />
                  </motion.button>

                  <ConnectionStatusBanner state={connectionState} message={statusMessage} />
                </div>
              </form>

              <QrScannerPlaceholder />
            </div>

            {/* Right Column: Live Incoming Files, Progress, Accept & Download */}
            <div className="lg:col-span-6">
              <IncomingFilesPreview
                connectionState={connectionState}
                incomingFiles={incomingFiles}
                savedFiles={savedFiles}
                progress={progress}
                statusMessage={statusMessage}
                onAcceptAndDownload={() => controllerRef.current?.acceptAndDownload()}
                onCancelTransfer={() => controllerRef.current?.cancelTransfer()}
                onResetToIdle={handleClear}
                onRetryConnect={attemptConnect}
              />
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
