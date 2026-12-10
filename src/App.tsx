import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, MotionConfig } from 'motion/react';
import { Features } from './components/Features';
import { Footer } from './components/Footer';
import { Hero } from './components/Hero';
import { HowItWorks } from './components/HowItWorks';
import { Navbar } from './components/Navbar';
import { ReceiveFiles } from './components/ReceiveFiles';
import { SendFiles } from './components/SendFiles';
import { useTheme } from './hooks/useTheme';

const TRACKED_SECTIONS = ['home', 'send', 'receive', 'how-it-works'];

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [highlightedSection, setHighlightedSection] = useState<'send' | 'receive' | null>(null);
  const [activeSection, setActiveSection] = useState<string>('home');
  const highlightTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;

    const elements = TRACKED_SECTIONS.map((id) => document.getElementById(id)).filter(
      (el): el is HTMLElement => Boolean(el),
    );
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id);
        }
      },
      {
        rootMargin: '-28% 0px -52% 0px',
        threshold: [0.1, 0.25, 0.5],
      },
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const scrollToSection = useCallback((sectionId: string) => {
    setActiveSection(sectionId);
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
          activeSection={activeSection}
          onToggleTheme={toggleTheme}
          onNavigate={scrollToSection}
        />

        <motion.main
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        >
          <Hero onSelectAction={(target) => scrollToSection(target)} />
          <SendFiles isHighlighted={highlightedSection === 'send'} />
          <ReceiveFiles isHighlighted={highlightedSection === 'receive'} />
          <HowItWorks />
          <Features />
        </motion.main>

        <Footer onNavigate={scrollToSection} />
      </div>
    </MotionConfig>
  );
}
