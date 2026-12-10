import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  ImageUp,
  Keyboard,
  QrCode,
  RefreshCw,
  ScanLine,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { extractTransferCodeFromInput, isValidTransferCode } from '../utils/formatters';

interface QrCodeScannerProps {
  disabled?: boolean;
  onCodeScanned: (formattedCode: string) => void;
  onFallbackToManual: () => void;
}

type ScannerStatus =
  | 'idle'
  | 'starting'
  | 'scanning'
  | 'permission_denied'
  | 'no_camera'
  | 'error';

export function QrCodeScanner({
  disabled = false,
  onCodeScanned,
  onFallbackToManual,
}: QrCodeScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const activeScanRef = useRef(false);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [status, setStatus] = useState<ScannerStatus>('idle');
  const [statusNote, setStatusNote] = useState<string>('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);

  const stopCameraStream = useCallback(() => {
    activeScanRef.current = false;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop failures
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, [stopCameraStream]);

  const handleDecodedPayload = useCallback(
    (rawValue: string): boolean => {
      const formatted = extractTransferCodeFromInput(rawValue);
      if (!isValidTransferCode(formatted)) {
        return false;
      }
      stopCameraStream();
      setScannerOpen(false);
      setStatus('idle');
      setStatusNote(`Scanned code ${formatted}`);
      onCodeScanned(formatted);
      return true;
    },
    [onCodeScanned, stopCameraStream],
  );

  const startCameraScan = useCallback(
    async (requestedFacing: 'environment' | 'user') => {
      stopCameraStream();

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setStatus('no_camera');
        setStatusNote(
          'Live camera access requires HTTPS and a compatible browser. Upload a QR image or enter the 8-character code manually.',
        );
        return;
      }

      setStatus('starting');
      setStatusNote('Requesting camera permission...');

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: requestedFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        streamRef.current = stream;

        if (navigator.mediaDevices.enumerateDevices) {
          try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const videoInputs = devices.filter((d) => d.kind === 'videoinput');
            setHasMultipleCameras(videoInputs.length > 1);
          } catch {
            // Ignore enumerateDevices errors
          }
        }

        const videoEl = videoRef.current;
        if (!videoEl) {
          stopCameraStream();
          return;
        }

        videoEl.srcObject = stream;
        await videoEl.play();

        activeScanRef.current = true;
        setStatus('scanning');
        setStatusNote('Point your camera at a DropLink QR code.');

        type BarcodeDetectorCtor = new (opts: { formats: string[] }) => {
          detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
        };
        const NativeBarcodeDetector = (
          window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }
        ).BarcodeDetector;
        const detector = NativeBarcodeDetector
          ? new NativeBarcodeDetector({ formats: ['qr_code'] })
          : null;

        let lastScanTimestamp = 0;

        const scanFrame = async (timestamp: number) => {
          if (!activeScanRef.current) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;

          if (
            video &&
            canvas &&
            video.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA &&
            video.videoWidth > 0 &&
            video.videoHeight > 0 &&
            timestamp - lastScanTimestamp >= 140
          ) {
            lastScanTimestamp = timestamp;

            if (detector) {
              try {
                const results = await detector.detect(video);
                for (const item of results) {
                  if (item.rawValue && handleDecodedPayload(item.rawValue)) {
                    return;
                  }
                }
              } catch {
                // Fall through to jsQR
              }
            }

            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              const targetWidth = Math.min(640, video.videoWidth);
              const scale = targetWidth / video.videoWidth;
              const targetHeight = Math.max(1, Math.round(video.videoHeight * scale));

              if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
                canvas.width = targetWidth;
                canvas.height = targetHeight;
              }

              ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
              const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
              const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (decoded?.data && handleDecodedPayload(decoded.data)) {
                return;
              }
            }
          }

          if (activeScanRef.current) {
            rafRef.current = window.requestAnimationFrame((ts) => {
              void scanFrame(ts);
            });
          }
        };

        rafRef.current = window.requestAnimationFrame((ts) => {
          void scanFrame(ts);
        });
      } catch (err) {
        stopCameraStream();
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setStatus('permission_denied');
          setStatusNote(
            'Camera permission was denied. Allow camera access in browser settings, upload a QR image, or enter the code manually.',
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setStatus('no_camera');
          setStatusNote(
            'No camera detected on this device. Upload a QR image or use manual code entry.',
          );
        } else {
          setStatus('error');
          setStatusNote(
            'Unable to start camera preview. Another app may be using the camera.',
          );
        }
      }
    },
    [handleDecodedPayload, stopCameraStream],
  );

  const handleToggleScanner = () => {
    if (disabled) return;
    if (scannerOpen) {
      stopCameraStream();
      setScannerOpen(false);
      setStatus('idle');
      return;
    }
    setScannerOpen(true);
    setStatusNote('');
    void startCameraScan(facingMode);
  };

  const handleSwitchCamera = () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    void startCameraScan(nextFacing);
  };

  const handleScanImageFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const imageUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = canvasRef.current ?? document.createElement('canvas');
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          setStatus('error');
          setStatusNote('Unable to read QR image in this browser.');
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (!decoded?.data || !handleDecodedPayload(decoded.data)) {
          setScannerOpen(true);
          setStatus('error');
          setStatusNote('No valid DropLink 8-character transfer code was found in that image.');
        }
      } finally {
        URL.revokeObjectURL(imageUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(imageUrl);
      setStatus('error');
      setStatusNote('Selected image could not be decoded.');
    };
    img.src = imageUrl;
  };

  const handleUseManualEntry = () => {
    stopCameraStream();
    setScannerOpen(false);
    setStatus('idle');
    onFallbackToManual();
  };

  return (
    <div className="flex flex-col justify-between rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-5 sm:p-6 dark:border-[#27272A] dark:bg-[#18181B]">
      <canvas ref={canvasRef} className="hidden" />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        onChange={handleScanImageFile}
        className="sr-only"
        aria-label="Scan QR code from an image file"
      />

      <div>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]">
              QR Code Scanner
            </h3>
            <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#A1A1AA]">
              Scan with camera or upload a QR image
            </p>
          </div>
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] text-[#64748B] dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA]">
            <QrCode className="h-4 w-4" strokeWidth={1.8} />
          </span>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] dark:border-[#27272A] dark:bg-[#09090B]">
          <AnimatePresence mode="wait">
            {!scannerOpen ? (
              <motion.div
                key="qr-closed"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="flex min-h-[168px] flex-col items-center justify-center p-5 text-center"
              >
                <div className="relative flex h-14 w-14 items-center justify-center rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] text-[#635BFF] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#8B80FF]">
                  <Camera className="h-6 w-6" strokeWidth={1.6} />
                </div>
                <p className="mt-3 max-w-[260px] text-xs leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                  {statusNote ||
                    "Scan a sender's DropLink QR code to auto-fill and connect instantly, or enter the code above."}
                </p>
              </motion.div>
            ) : (
              <motion.div
                key="qr-open"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="relative flex min-h-[220px] flex-col items-center justify-center"
              >
                {/* Live camera video element stays mounted whenever scannerOpen is true */}
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className={`h-[220px] w-full object-cover ${
                    status === 'scanning' ? 'block' : 'hidden'
                  }`}
                />

                {status === 'scanning' && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex items-center justify-center"
                  >
                    <div className="relative h-36 w-36 rounded-xl border border-white/40 shadow-[0_0_0_9999px_rgba(9,9,11,0.38)]">
                      <span className="absolute -top-0.5 -left-0.5 h-4 w-4 rounded-tl-md border-t-2 border-l-2 border-[#8B80FF]" />
                      <span className="absolute -top-0.5 -right-0.5 h-4 w-4 rounded-tr-md border-t-2 border-r-2 border-[#8B80FF]" />
                      <span className="absolute -bottom-0.5 -left-0.5 h-4 w-4 rounded-bl-md border-b-2 border-l-2 border-[#8B80FF]" />
                      <span className="absolute -right-0.5 -bottom-0.5 h-4 w-4 rounded-br-md border-r-2 border-b-2 border-[#8B80FF]" />
                    </div>
                  </div>
                )}

                {status === 'scanning' && hasMultipleCameras && (
                  <button
                    type="button"
                    onClick={handleSwitchCamera}
                    aria-label="Switch camera"
                    className="absolute top-2.5 right-2.5 inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/20 bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-xs hover:bg-black/80"
                  >
                    <RefreshCw className="h-3.5 w-3.5" strokeWidth={2} />
                    <span>Flip</span>
                  </button>
                )}

                {status !== 'scanning' && (
                  <div className="flex flex-col items-center justify-center p-5 text-center">
                    <span
                      className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border bg-[#FFFFFF] dark:bg-[#18181B] ${
                        status === 'starting'
                          ? 'border-[#635BFF]/35 text-[#635BFF] dark:border-[#8B80FF]/35 dark:text-[#8B80FF]'
                          : 'border-amber-500/35 text-amber-600 dark:border-amber-400/35 dark:text-amber-400'
                      }`}
                    >
                      {status === 'starting' ? (
                        <Camera className="h-5 w-5" strokeWidth={1.8} />
                      ) : (
                        <AlertCircle className="h-5 w-5" strokeWidth={2} />
                      )}
                    </span>
                    <p className="mt-3 max-w-[270px] text-xs leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                      {statusNote}
                    </p>
                    {status === 'starting' && (
                      <div className="mt-3 h-1 w-32 overflow-hidden rounded-full bg-[#E5E7EB] dark:bg-[#27272A]">
                        <motion.div
                          initial={{ x: '-100%' }}
                          animate={{ x: '200%' }}
                          transition={{
                            repeat: Infinity,
                            duration: 1.2,
                            ease: [0.4, 0, 0.2, 1],
                          }}
                          className="h-full w-1/2 rounded-full bg-[#635BFF] dark:bg-[#8B80FF]"
                        />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={handleUseManualEntry}
                      className="mt-3 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-1.5 text-xs font-medium text-[#111827] transition-colors hover:border-[#635BFF]/50 hover:text-[#635BFF] whitespace-nowrap dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-[#8B80FF]/50 dark:hover:text-[#8B80FF]"
                    >
                      <Keyboard className="h-3.5 w-3.5" strokeWidth={1.8} />
                      <span>Use Manual Code Entry</span>
                    </button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <motion.button
          type="button"
          disabled={disabled}
          onClick={handleToggleScanner}
          whileHover={!disabled ? { scale: 1.01 } : undefined}
          whileTap={!disabled ? { scale: 0.99 } : undefined}
          transition={{ duration: 0.15 }}
          className="inline-flex flex-1 min-h-[42px] items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-2.5 text-sm font-medium text-[#111827] transition-colors hover:border-[#635BFF]/50 hover:text-[#635BFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#635BFF] disabled:pointer-events-none disabled:opacity-45 whitespace-nowrap dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:hover:border-[#8B80FF]/50 dark:hover:text-[#8B80FF] dark:focus-visible:outline-[#8B80FF]"
        >
          {scannerOpen ? (
            <>
              <X className="h-4 w-4" strokeWidth={1.8} />
              <span>Stop Camera</span>
            </>
          ) : (
            <>
              <ScanLine className="h-4 w-4" strokeWidth={1.8} />
              <span>Scan with Camera</span>
            </>
          )}
        </motion.button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => imageInputRef.current?.click()}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-2.5 text-xs font-medium text-[#64748B] transition-colors hover:border-[#635BFF]/50 hover:text-[#111827] disabled:pointer-events-none disabled:opacity-45 whitespace-nowrap dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:border-[#8B80FF]/50 dark:hover:text-[#FAFAFA]"
        >
          <ImageUp className="h-4 w-4" strokeWidth={1.8} />
          <span>QR Image</span>
        </button>
      </div>
    </div>
  );
}
