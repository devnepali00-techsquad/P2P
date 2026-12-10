import {
  FileCheck2,
  Laptop,
  Network,
  ShieldCheck,
  UserX,
  Zap,
} from 'lucide-react';
import { motion } from 'motion/react';

export function Features() {
  return (
    <section
      id="features"
      className="scroll-mt-16 border-b border-[#E5E7EB] bg-[#FFFFFF] py-16 sm:py-20 lg:py-24 dark:border-[#27272A] dark:bg-[#18181B]/45"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
          className="mb-12 max-w-2xl"
        >
          <p className="text-xs font-semibold tracking-wide text-[#635BFF] dark:text-[#8B80FF]">
            04 · Architecture
          </p>
          <h2 className="font-display mt-2 text-balance text-2xl font-bold tracking-tight text-[#111827] sm:text-3xl dark:text-[#FAFAFA]">
            Built for direct transfer
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-[#64748B] sm:text-base dark:text-[#A1A1AA] dark:tracking-[0.005em]">
            Every surface in DropLink is designed around peer-to-peer clarity—minimal friction, strict privacy boundaries, and native browser speed.
          </p>
        </motion.div>

        {/* Asymmetric Bento Grid */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
          {/* Featured Card 1 */}
          <motion.article
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-50px' }}
            transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
            whileHover={{ y: -2 }}
            className="flex flex-col justify-between rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-6 transition-colors duration-150 hover:border-[#635BFF]/40 sm:p-7 md:col-span-7 dark:border-[#27272A] dark:bg-[#09090B] dark:hover:border-[#8B80FF]/40"
          >
            <div>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] text-[#635BFF] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#8B80FF]">
                <Network className="h-5 w-5" strokeWidth={1.8} />
              </span>
              <h3 className="font-display mt-5 text-lg font-semibold tracking-tight text-[#111827] dark:text-[#FAFAFA]">
                Direct Peer-to-Peer Channels
              </h3>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                Files stream directly across WebRTC DataChannels from sender to receiver—never stored on intermediate file servers.
              </p>
            </div>
            <div className="mt-6 border-t border-[#E5E7EB] pt-4 text-xs text-[#64748B] dark:border-[#27272A] dark:text-[#A1A1AA]">
              Zero server-side file retention · Direct browser socket handoff
            </div>
          </motion.article>

          {/* Featured Card 2 */}
          <motion.article
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-50px' }}
            transition={{ duration: 0.36, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
            whileHover={{ y: -2 }}
            className="flex flex-col justify-between rounded-2xl border border-[#E5E7EB] bg-[#FFFFFF] p-6 shadow-xs transition-colors duration-150 hover:border-[#635BFF]/40 sm:p-7 md:col-span-5 dark:border-[#27272A] dark:bg-[#18181B] dark:hover:border-[#8B80FF]/40"
          >
            <div>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] text-[#635BFF] dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#8B80FF]">
                <ShieldCheck className="h-5 w-5" strokeWidth={1.8} />
              </span>
              <h3 className="font-display mt-5 text-lg font-semibold tracking-tight text-[#111827] dark:text-[#FAFAFA]">
                End-to-End Encrypted
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                Peer connections use DTLS transport encryption and explicit sender approval before any bytes leave your browser.
              </p>
            </div>
            <div className="mt-6 border-t border-[#E5E7EB] pt-4 text-xs text-[#64748B] dark:border-[#27272A] dark:text-[#A1A1AA]">
              DTLS transport security · Ephemeral session codes
            </div>
          </motion.article>

          {/* Secondary Row Cards */}
          <motion.article
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-50px' }}
            transition={{ duration: 0.36, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            whileHover={{ y: -2 }}
            className="rounded-2xl border border-[#E5E7EB] bg-[#FFFFFF] p-6 shadow-xs transition-colors duration-150 hover:border-[#635BFF]/40 md:col-span-4 dark:border-[#27272A] dark:bg-[#18181B] dark:hover:border-[#8B80FF]/40"
          >
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] text-[#635BFF] dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#8B80FF]">
              <UserX className="h-5 w-5" strokeWidth={1.8} />
            </span>
            <h3 className="font-display mt-5 text-base font-semibold tracking-tight text-[#111827] dark:text-[#FAFAFA]">
              No Accounts Required
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
              Open DropLink, pick your files, and share a code. No passwords, profiles, or email verification loops.
            </p>
          </motion.article>

          <motion.article
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-50px' }}
            transition={{ duration: 0.36, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
            whileHover={{ y: -2 }}
            className="rounded-2xl border border-[#E5E7EB] bg-[#FFFFFF] p-6 shadow-xs transition-colors duration-150 hover:border-[#635BFF]/40 md:col-span-4 dark:border-[#27272A] dark:bg-[#18181B] dark:hover:border-[#8B80FF]/40"
          >
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] text-[#635BFF] dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#8B80FF]">
              <FileCheck2 className="h-5 w-5" strokeWidth={1.8} />
            </span>
            <h3 className="font-display mt-5 text-base font-semibold tracking-tight text-[#111827] dark:text-[#FAFAFA]">
              Original Quality Intact
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
              Photos, videos, design archives, and raw assets are transmitted byte-for-byte with zero re-compression.
            </p>
          </motion.article>

          <motion.article
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-50px' }}
            transition={{ duration: 0.36, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
            whileHover={{ y: -2 }}
            className="rounded-2xl border border-[#E5E7EB] bg-[#FFFFFF] p-6 shadow-xs transition-colors duration-150 hover:border-[#635BFF]/40 md:col-span-4 dark:border-[#27272A] dark:bg-[#18181B] dark:hover:border-[#8B80FF]/40"
          >
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] text-[#635BFF] dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#8B80FF]">
              <Laptop className="h-5 w-5" strokeWidth={1.8} />
            </span>
            <h3 className="font-display mt-5 text-base font-semibold tracking-tight text-[#111827] dark:text-[#FAFAFA]">
              Any Device, Any Browser
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
              Responsive workflow across desktop, laptop, tablet, and phone—no native app installs required.
            </p>
          </motion.article>

          {/* Full-width bottom strip */}
          <motion.article
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-50px' }}
            transition={{ duration: 0.36, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-6 sm:flex-row sm:items-center md:col-span-12 dark:border-[#27272A] dark:bg-[#09090B]"
          >
            <div className="flex items-start gap-4 sm:items-center">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] text-[#635BFF] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#8B80FF]">
                <Zap className="h-5 w-5" strokeWidth={1.8} />
              </span>
              <div>
                <h3 className="font-display text-base font-semibold tracking-tight text-[#111827] dark:text-[#FAFAFA]">
                  Instant Code &amp; QR Pairing
                </h3>
                <p className="mt-0.5 text-sm text-[#64748B] dark:text-[#A1A1AA]">
                  Keyboard-friendly 8-character codes on desktop, live camera QR scanning on mobile.
                </p>
              </div>
            </div>
            <span className="font-mono text-xs font-medium text-[#64748B] whitespace-nowrap shrink-0 dark:text-[#A1A1AA]">
              WebRTC · DTLS
            </span>
          </motion.article>
        </div>
      </div>
    </section>
  );
}
