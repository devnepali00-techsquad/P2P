import { useCallback, useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { Features } from './components/Features';
import { Footer } from './components/Footer';
import { Hero } from './components/Hero';
import { HowItWorks } from './components/HowItWorks';
import { Navbar } from './components/Navbar';
import { ReceiveFiles } from './components/ReceiveFiles';
import { SendFiles } from './components/SendFiles';
import { useTheme } from './hooks/useTheme';

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [highlightedSection, setHighlightedSection] = useState<'send' | 'receive' | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const scrollToSection = useCallback((sectionId: string) => {
    const element = document.getElementById(sectionId);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    if (sectionId === 'send' || sectionId === 'receive') {
      setHighlightedSection(sectionId);
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedSection(null);
      }, 1400);
    }
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F8FAFC] text-[#111827] transition-colors duration-200 dark:bg-[#09090B] dark:text-[#FAFAFA]">
        <Navbar
          theme={theme}
          onToggleTheme={toggleTheme}
          onNavigate={scrollToSection}
        />

        <main>
          <Hero onSelectAction={(target) => scrollToSection(target)} />
          <SendFiles isHighlighted={highlightedSection === 'send'} />
          <ReceiveFiles isHighlighted={highlightedSection === 'receive'} />
          <HowItWorks />
          <Features />
        </main>

        <Footer onNavigate={scrollToSection} />
      </div>
    </MotionConfig>
  );
}
