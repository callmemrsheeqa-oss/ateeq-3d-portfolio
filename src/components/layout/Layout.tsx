import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { motion } from 'motion/react';
import { useDeviceCapabilities } from '../../hooks/useDeviceCapabilities';
import { MuavinWidget } from '../chatbot/MuavinWidget';
import { MathUniverse } from '../three/MathUniverse';
import { Navbar } from './Navbar';
import { Footer } from './Footer';

interface LayoutProps {
  children: React.ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const location = useLocation();
  const { reducedMotion } = useDeviceCapabilities();
  const progressRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const isHome = location.pathname === '/';
  const isAdmin = location.pathname.startsWith('/admin');

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location.pathname]);

  useEffect(() => {
    if (isAdmin || reducedMotion) return;
    let frame = 0;
    const update = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (progressRef.current) progressRef.current.style.transform = `scaleX(${max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0})`;
    };
    const scroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
    const pointer = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !glowRef.current) return;
      glowRef.current.style.transform = `translate3d(${e.clientX}px,${e.clientY}px,0)`;
      glowRef.current.style.opacity = '1';
    };
    const hide = () => { if (glowRef.current) glowRef.current.style.opacity = '0'; };
    update();
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('resize', scroll);
    window.addEventListener('pointermove', pointer, { passive: true });
    document.documentElement.addEventListener('pointerleave', hide);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scroll) : null;
    observer?.observe(document.body);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('resize', scroll);
      window.removeEventListener('pointermove', pointer);
      document.documentElement.removeEventListener('pointerleave', hide);
    };
  }, [isAdmin, reducedMotion, location.pathname]);

  if (isAdmin) {
    return <>{children}</>;
  }

  return (
    <div className="relative min-h-screen bg-[var(--bg-base)] text-[var(--text-primary)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[var(--accent-primary)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--accent-on-primary)]"
      >
        Skip to main content
      </a>

      <MathUniverse showHeroSculpture={isHome} />
      {!reducedMotion && <>
        <div ref={progressRef} className="motion-scroll-progress" aria-hidden="true" />
        <div ref={glowRef} className="motion-cursor-glow" aria-hidden="true" />
      </>}

      <div className="relative z-10 flex min-h-screen flex-col">
        <Navbar />

        <motion.main
          id="main-content"
          key={location.pathname}
          initial={reducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="flex-1"
        >
          {children}
        </motion.main>

        <Footer />
      </div>

      <MuavinWidget />
    </div>
  );
}
