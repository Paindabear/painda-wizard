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
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.06, duration: 0.3 }}
        className="relative flex-1 min-h-0 rounded-md overflow-hidden"
        style={{
          backgroundColor: 'rgba(255,255,255,0.015)',
          border: '1px solid rgba(255,255,255,0.06)',
        }}
      >
        <div
          ref={scrollRef}
          className="painda-scroll absolute inset-0 overflow-y-auto p-5 text-[12px] leading-relaxed text-white/70 whitespace-pre-wrap font-mono"
        >
          {loadError ? (
            <span className="text-red-300/85">{loadError}</span>
          ) : (text || 'Lädt…')}
        </div>
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-5"
          style={{ background: 'linear-gradient(180deg, #0a0a0c 0%, transparent 100%)' }}
        />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-5"
          style={{ background: 'linear-gradient(0deg, #0a0a0c 0%, transparent 100%)' }}
        />
      </motion.div>

      <Footer onBack={onBack} onNext={onNext} canProceed nextLabel="Verstanden" />
    </div>
  );
}
