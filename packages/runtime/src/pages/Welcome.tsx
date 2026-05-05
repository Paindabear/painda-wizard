import { motion } from 'framer-motion';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import type { RuntimeConfig } from '../types';

interface Props {
  config: RuntimeConfig;
  onNext: () => void;
}

const STAGGER = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08, delayChildren: 0.15 } },
};
const ITEM = {
  hidden: { opacity: 0, y: 14, filter: 'blur(6px)' },
  show:   { opacity: 1, y: 0,  filter: 'blur(0px)', transition: { type: 'spring' as const, stiffness: 240, damping: 24 } },
};

export function WelcomePage({ config, onNext }: Props) {
  const welcomeText = config.pages.welcome.title || `Willkommen bei ${config.app.name}`;
  const subtitle = config.pages.welcome.subtitle || `Diese Anwendung wird auf deinem Computer installiert.`;

  const [logoSrc, setLogoSrc] = useState<string | null>(null);
  useEffect(() => {
    if (config.branding.logo) {
      window.paindaAPI.readLogoDataUrl().then(setLogoSrc).catch(() => setLogoSrc(null));
    }
  }, [config.branding.logo]);

  return (
    <div className="flex-1 flex flex-col">
      <motion.div
        variants={STAGGER}
        initial="hidden"
        animate="show"
        className="flex-1 flex flex-col items-center justify-center text-center px-8"
      >
        {/* Logo */}
        <motion.div variants={ITEM} className="relative mb-8">
          <motion.div
            className="absolute inset-0 rounded-3xl blur-2xl opacity-60"
            style={{ background: 'var(--color-brand)' }}
            animate={{ scale: [1, 1.2, 1], opacity: [0.4, 0.7, 0.4] }}
            transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
          />
          {logoSrc ? (
            <motion.img
              src={logoSrc}
              alt=""
              className="relative size-24 rounded-3xl shadow-2xl object-contain"
              initial={{ rotate: -8, scale: 0.7 }}
              animate={{ rotate: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 180, damping: 14, delay: 0.2 }}
            />
          ) : (
            <div
              className="relative size-24 rounded-3xl shadow-2xl flex items-center justify-center text-white text-3xl font-bold"
              style={{ backgroundColor: 'var(--color-brand)' }}
            >
              {config.app.name[0]}
            </div>
          )}
        </motion.div>

        <motion.h1 variants={ITEM} className="text-3xl font-semibold tracking-tight">
          {welcomeText}
        </motion.h1>

        <motion.p variants={ITEM} className="mt-3 text-sm text-white/60 max-w-md leading-relaxed">
          {subtitle}
        </motion.p>

        {config.app.tagline && (
          <motion.div
            variants={ITEM}
            className="mt-6 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] text-white/70"
          >
            <Sparkles size={11} className="text-amber-300" />
            {config.app.tagline}
          </motion.div>
        )}

        <motion.div variants={ITEM} className="mt-3 text-[11px] text-white/40 tracking-wide uppercase">
          Version {config.app.version}
          {config.app.publisher && config.app.publisher !== 'Unknown Publisher' && (
            <> · {config.app.publisher}</>
          )}
        </motion.div>
      </motion.div>

      {/* Bottom navigation */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.7 }}
        className="flex justify-end pt-4"
      >
        <Button magnetic onClick={onNext}>
          Loslegen
          <ArrowRight size={14} />
        </Button>
      </motion.div>
    </div>
  );
}
