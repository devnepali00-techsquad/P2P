import { useState } from 'react';
import { Camera, QrCode, ScanLine } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export function QrScannerPlaceholder() {
  const [scannerOpen, setScannerOpen] = useState(false);

  return (
    <div className="flex flex-col justify-between rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-5 sm:p-6 dark:border-[#27272A] dark:bg-[#18181B]">
      <div>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]">
              QR Code Scanner
            </h3>
            <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#A1A1AA]">
              Camera handoff placeholder
            </p>
          </div>
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] text-[#64748B] dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA]">
            <QrCode className="h-4 w-4" strokeWidth={1.8} />
          </span>
        </div>

        {/* Viewfinder Frame */}
        <div className="mt-4 flex min-h-[168px] flex-col items-center justify-center rounded-xl border border-dashed border-[#E5E7EB] bg-[#F8FAFC] p-5 text-center dark:border-[#27272A] dark:bg-[#09090B]">
          <AnimatePresence mode="wait">
            {!scannerOpen ? (
              <motion.div
                key="qr-closed"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="flex flex-col items-center"
              >
                <div className="relative flex h-16 w-16 items-center justify-center rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] text-[#64748B] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA]">
                  <QrCode className="h-7 w-7" strokeWidth={1.5} />
                </div>
                <p className="mt-3 max-w-[240px] text-xs leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                  Scan a sender&apos;s DropLink QR code to populate the session code automatically.
                </p>
              </motion.div>
            ) : (
              <motion.div
                key="qr-open"
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="flex w-full flex-col items-center"
              >
                <div className="relative flex h-24 w-24 items-center justify-center rounded-xl border border-[#635BFF]/40 bg-[#635BFF]/[0.05] text-[#635BFF] dark:border-[#8B80FF]/40 dark:bg-[#8B80FF]/[0.08] dark:text-[#8B80FF]">
                  {/* Corner viewfinder brackets */}
                  <span
                    aria-hidden="true"
                    className="absolute top-2 left-2 h-3 w-3 rounded-tl-sm border-t-2 border-l-2 border-[#635BFF] dark:border-[#8B80FF]"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute top-2 right-2 h-3 w-3 rounded-tr-sm border-t-2 border-r-2 border-[#635BFF] dark:border-[#8B80FF]"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute bottom-2 left-2 h-3 w-3 rounded-bl-sm border-b-2 border-l-2 border-[#635BFF] dark:border-[#8B80FF]"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute right-2 bottom-2 h-3 w-3 rounded-br-sm border-r-2 border-b-2 border-[#635BFF] dark:border-[#8B80FF]"
                  />
                  <Camera className="h-6 w-6" strokeWidth={1.7} />
                </div>
                <p className="mt-3 text-xs font-medium text-[#111827] dark:text-[#FAFAFA]">
                  Camera Scanner Placeholder
                </p>
                <p className="mt-1 max-w-[240px] text-xs leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                  Live camera stream and QR decoding will attach here in Phase 2.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <motion.button
        type="button"
        onClick={() => setScannerOpen((prev) => !prev)}
        whileHover={{ scale: 1.01 }}
        whileTap={{ scale: 0.99 }}
        transition={{ duration: 0.15 }}
        className="mt-4 inline-flex w-full min-h-[42px] items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-2.5 text-sm font-medium text-[#111827] transition-colors hover:border-[#635BFF]/50 hover:text-[#635BFF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#635BFF] whitespace-nowrap dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:hover:border-[#8B80FF]/50 dark:hover:text-[#8B80FF] dark:focus-visible:outline-[#8B80FF]"
      >
        <ScanLine className="h-4 w-4" strokeWidth={1.8} />
        <span>{scannerOpen ? 'Close Scanner Preview' : 'Open QR Scanner'}</span>
      </motion.button>
    </div>
  );
}
