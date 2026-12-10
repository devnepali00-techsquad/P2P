import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ThemeMode } from '../types/transfer';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';

interface NavbarProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onNavigate: (sectionId: string) => void;
}

const NAV_LINKS = [
  { label: 'Home', id: 'home' },
  { label: 'Send Files', id: 'send' },
  { label: 'Receive Files', id: 'receive' },
  { label: 'How It Works', id: 'how-it-works' },
];

export function Navbar({ theme, onToggleTheme, onNavigate }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLinkClick = (id: string) => {
    setMobileOpen(false);
    onNavigate(id);
  };

  return (
    <header className="sticky top-0 z-50 border-b border-[#E5E7EB]/80 bg-[#F8FAFC]/85 backdrop-blur-md transition-colors duration-200 dark:border-[#27272A]/80 dark:bg-[#09090B]/85">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand wordmark */}
        <a
          href="#home"
          onClick={(e) => {
            e.preventDefault();
            handleLinkClick('home');
          }}
          className="whitespace-nowrap shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#635BFF] dark:focus-visible:outline-[#8B80FF]"
        >
          <Logo />
        </a>

        {/* Zone 2: Single-line text navigation */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
          {NAV_LINKS.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={(e) => {
                e.preventDefault();
                handleLinkClick(item.id);
              }}
              className="group relative py-1 text-sm font-medium text-[#64748B] transition-colors duration-150 hover:text-[#111827] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#635BFF] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA] dark:focus-visible:outline-[#8B80FF]"
            >
              {item.label}
              <span
                aria-hidden="true"
                className="absolute inset-x-0 -bottom-0.5 h-px origin-left scale-x-0 bg-[#635BFF] transition-transform duration-200 group-hover:scale-x-100 dark:bg-[#8B80FF]"
              />
            </a>
          ))}
        </nav>

        {/* Zone 3: Theme Toggle + Mobile Menu Trigger */}
        <div className="flex items-center gap-2.5 shrink-0">
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#FFFFFF] text-[#111827] transition-colors hover:border-[#635BFF]/40 md:hidden dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.nav
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            aria-label="Mobile navigation"
            className="border-t border-[#E5E7EB] bg-[#FFFFFF] px-4 py-3 md:hidden dark:border-[#27272A] dark:bg-[#18181B]"
          >
            <div className="flex flex-col gap-1">
              {NAV_LINKS.map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    handleLinkClick(item.id);
                  }}
                  className="flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-[#111827] transition-colors hover:bg-[#F8FAFC] hover:text-[#635BFF] dark:text-[#FAFAFA] dark:hover:bg-[#09090B] dark:hover:text-[#8B80FF]"
                >
                  {item.label}
                </a>
              ))}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}
