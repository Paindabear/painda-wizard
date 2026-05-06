import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import type { RuntimeConfig } from '../types';

interface Props {
  config: RuntimeConfig;
  onNext: () => void;
}

const STAGGER = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.1 } },
};
const ITEM = {
  hidden: { opacity: 0, y: 6 },
  show:   { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] as const } },
};

export function WelcomePage({ config, onNext }: Props) {
  const welcomeText = config.pages.welcome.title || `${config.app.name}`;
  const subtitle = config.pages.welcome.subtitle ||
    `Diese Anwendung wird auf deinem Computer installiert.`;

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
        className="flex-1 flex flex-col justify-center px-2"
      >
        {/* Logo — calm, square, no rotation entrance, no pulsing glow */}
        <motion.div variants={ITEM} className="mb-8">
          {logoSrc ? (
            <img
              src={logoSrc}
              alt=""
              className="size-12 rounded-md object-contain"
              draggable={false}
            />
          ) : (
            <div
              className="size-12 rounded-md flex items-center justify-center text-white text-xl font-medium"
              style={{ backgroundColor: 'var(--color-brand)' }}
            >
              {config.app.name[0]}
            </div>
          )}
        </motion.div>

        {/* Title */}
        <motion.h1
          variants={ITEM}
          className="text-[28px] font-medium tracking-tight leading-tight"
        >
          {welcomeText}
        </motion.h1>

        {/* Subtitle */}
        <motion.p
          variants={ITEM}
          className="mt-2 text-[13px] text-white/55 max-w-md leading-relaxed"
        >
          {subtitle}
        </motion.p>

        {/* Optional tagline — left rule + plain text, no pill, no sparkle */}
        {config.app.tagline && (
          <motion.div
            variants={ITEM}
            className="mt-5 pl-3 text-[12px] text-white/50 leading-snug"
            style={{ borderLeft: '1px solid rgba(255,255,255,0.12)' }}
          >
            {config.app.tagline}
          </motion.div>
        )}

        {/* Meta row — version + publisher, monospace numerals */}
        <motion.div
          variants={ITEM}
          className="mt-8 flex items-center gap-3 text-[11px] text-white/35 tracking-wide"
        >
          <span className="tabular-nums">v{config.app.version}</span>
          {config.app.publisher && config.app.publisher !== 'Unknown Publisher' && (
            <>
              <span className="text-white/15">·</span>
              <span>{config.app.publisher}</span>
            </>
          )}
        </motion.div>
      </motion.div>

      {/* Bottom navigation */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.4, duration: 0.3 }}
        className="flex justify-end pt-4"
      >
        <Button onClick={onNext}>
          Loslegen
          <ArrowRight size={13} />
        </Button>
      </motion.div>
    </div>
  );
}
