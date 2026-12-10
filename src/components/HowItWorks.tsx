import { Download, Files, KeyRound } from 'lucide-react';
import { motion } from 'motion/react';

const STEPS = [
  {
    number: '01',
    title: 'Select Files.',
    description:
      'Drag and drop documents, photos, archives, or media directly from your device without creating an account.',
    icon: Files,
  },
  {
    number: '02',
    title: 'Generate Code.',
    description:
      'Create a short one-time transfer code and scannable QR handoff to pair your browser with the recipient.',
    icon: KeyRound,
  },
  {
    number: '03',
    title: 'Download Anywhere.',
    description:
      'Your recipient enters the code on their phone, tablet, or desktop to stream files directly device-to-device.',
    icon: Download,
  },
];

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="scroll-mt-16 border-b border-[#E5E7EB] bg-[#F8FAFC] py-16 sm:py-20 lg:py-24 dark:border-[#27272A] dark:bg-[#09090B]"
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
            03 · Workflow
          </p>
          <h2 className="font-display mt-2 text-balance text-2xl font-bold tracking-tight text-[#111827] sm:text-3xl dark:text-[#FAFAFA]">
            How It Works
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-[#64748B] sm:text-base dark:text-[#A1A1AA] dark:tracking-[0.005em]">
            Three straightforward steps designed to move files between devices without intermediate cloud folders or sign-in screens.
          </p>
        </motion.div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <motion.article
                key={step.number}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-50px' }}
                transition={{
                  duration: 0.36,
                  delay: index * 0.06,
                  ease: [0.16, 1, 0.3, 1],
                }}
                whileHover={{ y: -2 }}
                className="flex flex-col justify-between rounded-2xl border border-[#E5E7EB] bg-[#FFFFFF] p-6 shadow-xs transition-colors duration-150 hover:border-[#635BFF]/40 sm:p-7 dark:border-[#27272A] dark:bg-[#18181B] dark:hover:border-[#8B80FF]/40"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] text-[#635BFF] dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#8B80FF]">
                      <Icon className="h-5 w-5" strokeWidth={1.8} />
                    </span>
                    <span className="font-mono text-xs font-medium text-[#64748B] tabular-nums dark:text-[#A1A1AA]">
                      {step.number}
                    </span>
                  </div>

                  <h3 className="font-display mt-6 text-lg font-semibold tracking-tight text-[#111827] dark:text-[#FAFAFA]">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#64748B] dark:text-[#A1A1AA]">
                    {step.description}
                  </p>
                </div>
              </motion.article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
