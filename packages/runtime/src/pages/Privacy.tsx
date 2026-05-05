import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Header, Footer } from './License';
import type { RuntimeConfig } from '../types';

interface Props {
  config: RuntimeConfig;
  onBack: () => void;
  onNext: () => void;
}

export function PrivacyPage({ onBack, onNext }: Props) {
  const [text, setText] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.paindaAPI.readAsset('privacy')
      .then((t) => {
        if (!t || t.trim().length === 0) {
          setLoadError('Datenschutztext konnte nicht geladen werden.');
        } else {
          setText(t);
        }
      })
      .catch((e: unknown) => {
        setLoadError((e as Error)?.message ?? 'Fehler beim Laden des Datenschutztextes.');
      });
  }, []);

  return (
    <div className="flex-1 flex flex-col gap-4 min-h-0">
      <Header
        title="Datenschutz"
        subtitle="Wie wir mit deinen Daten umgehen."
      />

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="relative flex-1 min-h-0 rounded-xl border border-white/10 bg-white/[0.02] overflow-hidden"
      >
        <div
          ref={scrollRef}
          className="painda-scroll absolute inset-0 overflow-y-auto p-5 text-[12.5px] leading-relaxed text-white/75 whitespace-pre-wrap font-mono"
        >
          {loadError ? (
            <span className="text-red-400/80">{loadError}</span>
          ) : (text || 'Loading…')}
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-6 bg-gradient-to-b from-neutral-950/80 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-neutral-950/80 to-transparent" />
      </motion.div>

      <Footer onBack={onBack} onNext={onNext} canProceed nextLabel="Verstanden" />
    </div>
  );
}
