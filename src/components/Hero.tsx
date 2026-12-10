import { ArrowRight, ArrowUpRight, Download, Lock, Send } from 'lucide-react';
import { motion } from 'motion/react';

interface HeroProps {
  onSelectAction: (target: 'send' | 'receive') => void;
}

export function Hero({ onSelectAction }: HeroProps) {
  return (
    <section
      id="home"
      className="relative overflow-hidden border-b border-[#E5E7EB] bg-[#F8FAFC] pt-14 pb-20 sm:pt-20 sm:pb-24 lg:pt-24 lg:pb-28 dark:border-[#27272A] dark:bg-[#09090B]"
    >
      {/* Subtle hairline grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(#E5E7EB_1px,transparent_1px)] [background-size:28px_28px] opacity-55 dark:bg-[radial-gradient(#27272A_1px,transparent_1px)] dark:opacity-50"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#F8FAFC] to-transparent dark:from-[#09090B]"
      />

      <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-14">
          {/* Primary Hero Copy & Actions */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-7"
          >
            <div className="mb-5 flex items-center gap-2 text-xs font-medium text-[#64748B] dark:text-[#A1A1AA]">
              <Lock className="h-3.5 w-3.5 text-[#635BFF] dark:text-[#8B80FF]" strokeWidth={2} />
              <span>Private. Fast. Peer-to-Peer.</span>
            </div>

            <h1 className="font-display text-balance text-[clamp(2.25rem,4.5vw,3.75rem)] font-bold leading-[1.08] tracking-tight text-[#111827] dark:text-[#FAFAFA]">
              Share Files.{' '}
              <span className="text-[#635BFF] dark:text-[#8B80FF]">Simply.</span>{' '}
              Securely.
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#64748B] sm:text-lg dark:text-[#A1A1AA]">
              Transfer files directly between devices. No accounts, no complicated setup. Just share and go.
            </p>

            {/* Primary Action Cards */}
            <div className="mt-9 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <motion.button
                type="button"
                onClick={() => onSelectAction('send')}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.99 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="group flex flex-col justify-between rounded-xl border border-[#635BFF] bg-[#635BFF] p-5 text-left text-white shadow-sm transition-colors hover:bg-[#544CE8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#635BFF] dark:border-[#8B80FF] dark:bg-[#8B80FF] dark:text-[#09090B] dark:hover:bg-[#9B91FF] dark:focus-visible:outline-[#8B80FF]"
              >
                <div className="flex w-full items-center justify-between">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-white/15 dark:bg-[#09090B]/12">
                    <Send className="h-[18px] w-[18px]" strokeWidth={2} />
                  </span>
                  <ArrowUpRight
                    className="h-5 w-5 opacity-80 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    strokeWidth={2}
                  />
                </div>
                <div className="mt-5">
                  <div className="font-display text-base font-semibold whitespace-nowrap">
                    Send Files
                  </div>
                  <p className="mt-1 text-sm text-white/85 dark:text-[#09090B]/80">
                    Select files and prepare a direct share code
                  </p>
                </div>
              </motion.button>

              <motion.button
                type="button"
                onClick={() => onSelectAction('receive')}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.99 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="group flex flex-col justify-between rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] p-5 text-left text-[#111827] shadow-xs transition-colors hover:border-[#635BFF]/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#635BFF] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-[#8B80FF]/50 dark:focus-visible:outline-[#8B80FF]"
              >
                <div className="flex w-full items-center justify-between">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] text-[#111827] dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]">
                    <Download className="h-[18px] w-[18px]" strokeWidth={2} />
                  </span>
                  <ArrowRight
                    className="h-5 w-5 text-[#64748B] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[#635BFF] dark:text-[#A1A1AA] dark:group-hover:text-[#8B80FF]"
                    strokeWidth={2}
                  />
                </div>
                <div className="mt-5">
                  <div className="font-display text-base font-semibold whitespace-nowrap">
                    Receive Files
                  </div>
                  <p className="mt-1 text-sm text-[#64748B] dark:text-[#A1A1AA]">
                    Enter an 8-character code or scan a QR handoff
                  </p>
                </div>
              </motion.button>
            </div>
          </motion.div>

          {/* Architectural Direct-Transfer Preview Schematic */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.48, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-5"
          >
            <div className="rounded-2xl border border-[#E5E7EB] bg-[#FFFFFF] p-6 shadow-sm dark:border-[#27272A] dark:bg-[#18181B]">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-4 dark:border-[#27272A]">
                <div>
                  <p className="font-display text-sm font-semibold text-[#111827] dark:text-[#FAFAFA]">
                    Direct Device Bridge
                  </p>
                  <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#A1A1AA]">
                    Browser-to-browser channel architecture
                  </p>
                </div>
                <span className="font-mono text-xs font-medium text-[#635BFF] tabular-nums dark:text-[#8B80FF]">
                  P2P
                </span>
              </div>

              {/* Clean architectural flow diagram */}
              <div className="my-7 flex items-center justify-between gap-3">
                <div className="flex flex-1 flex-col items-center rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-4 text-center dark:border-[#27272A] dark:bg-[#09090B]">
                  <span className="font-display text-xs font-semibold text-[#111827] dark:text-[#FAFAFA]">
                    Sender
                  </span>
                  <span className="mt-1 text-[11px] text-[#64748B] dark:text-[#A1A1AA]">
                    Local Files
                  </span>
                </div>

                <div className="flex flex-col items-center gap-1.5 px-1">
                  <div className="flex items-center gap-1">
                    <span className="h-px w-6 bg-[#E5E7EB] dark:bg-[#27272A]" />
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#635BFF]/30 bg-[#635BFF]/10 text-[#635BFF] dark:border-[#8B80FF]/30 dark:bg-[#8B80FF]/15 dark:text-[#8B80FF]">
                      <Lock className="h-3.5 w-3.5" strokeWidth={2} />
                    </span>
                    <span className="h-px w-6 bg-[#E5E7EB] dark:bg-[#27272A]" />
                  </div>
                  <span className="font-mono text-[11px] text-[#64748B] dark:text-[#A1A1AA]">
                    Direct Link
                  </span>
                </div>

                <div className="flex flex-1 flex-col items-center rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-4 text-center dark:border-[#27272A] dark:bg-[#09090B]">
                  <span className="font-display text-xs font-semibold text-[#111827] dark:text-[#FAFAFA]">
                    Receiver
                  </span>
                  <span className="mt-1 text-[11px] text-[#64748B] dark:text-[#A1A1AA]">
                    Instant Save
                  </span>
                </div>
              </div>

              <div className="space-y-2.5 border-t border-[#E5E7EB] pt-4 text-xs text-[#64748B] dark:border-[#27272A] dark:text-[#A1A1AA]">
                <div className="flex items-center justify-between">
                  <span>Cloud intermediate storage</span>
                  <span className="font-medium text-[#111827] dark:text-[#FAFAFA]">None</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Account requirement</span>
                  <span className="font-medium text-[#111827] dark:text-[#FAFAFA]">No sign-up</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Pairing handoff</span>
                  <span className="font-mono font-medium text-[#111827] tabular-nums dark:text-[#FAFAFA]">
                    Code · QR
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
