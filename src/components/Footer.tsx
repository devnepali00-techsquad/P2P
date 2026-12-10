import { Logo } from './Logo';

interface FooterProps {
  onNavigate: (sectionId: string) => void;
}

const FOOTER_LINKS = [
  { label: 'Home', id: 'home' },
  { label: 'Send Files', id: 'send' },
  { label: 'Receive Files', id: 'receive' },
  { label: 'How It Works', id: 'how-it-works' },
];

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="bg-[#F8FAFC] py-12 dark:bg-[#09090B]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-8 border-b border-[#E5E7EB] pb-8 md:flex-row md:items-center dark:border-[#27272A]">
          <div>
            <a
              href="#home"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('home');
              }}
              className="inline-flex rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#635BFF] dark:focus-visible:outline-[#8B80FF]"
            >
              <Logo />
            </a>
            <p className="mt-2.5 text-sm text-[#64748B] dark:text-[#A1A1AA]">
              Share Files. Simply. Securely.
            </p>
          </div>

          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-6 gap-y-2">
            {FOOTER_LINKS.map((link) => (
              <a
                key={link.id}
                href={`#${link.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(link.id);
                }}
                className="text-sm font-medium text-[#64748B] transition-colors hover:text-[#111827] whitespace-nowrap shrink-0 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
              >
                {link.label}
              </a>
            ))}
          </nav>
        </div>

        <div className="mt-6 flex flex-col justify-between gap-3 text-xs text-[#64748B] sm:flex-row sm:items-center dark:text-[#A1A1AA]">
          <p>© {new Date().getFullYear()} DropLink. All rights reserved.</p>
          <p>Private. Fast. Peer-to-Peer.</p>
        </div>
      </div>
    </footer>
  );
}
