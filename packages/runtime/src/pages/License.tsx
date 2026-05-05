import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, FileText } from 'lucide-react';
import { Button } from '../components/Button';
import type { RuntimeConfig } from '../types';

interface Props {
  config: RuntimeConfig;
  onBack: () => void;
  onNext: () => void;
}

export function LicensePage({ config, onBack, onNext }: Props) {
  const [text, setText] = useState<string>('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [scrolledToBottom, setScrolledToBottom] = useState(!config.pages.license?.mustScroll);
  const [accepted, setAccepted] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.paindaAPI.readAsset('license')
      .then((t) => {
        if (!t || t.trim().length === 0) {
          setLoadError('Lizenztext konnte nicht geladen werden.');
          setText('');
          // Empty/missing license file shouldn't trap the user on this
          // page — let them proceed instead of waiting for "Loading…".
          setScrolledToBottom(true);
        } else {
          setText(t);
        }
      })
      .catch((e: unknown) => {
        setLoadError((e as Error)?.message ?? 'Fehler beim Laden der Lizenz.');
        setScrolledToBottom(true);
      });
  }, []);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const reached = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    if (reached) setScrolledToBottom(true);
  };

  const canProceed = scrolledToBottom && accepted;

  return (
    <div className="flex-1 flex flex-col gap-4 min-h-0">
      <Header
        title="Nutzungsbedingungen"
        subtitle={`Bitte lese die Bedingungen für ${config.app.name} aufmerksam.`}
      />

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="relative flex-1 min-h-0 rounded-xl border border-white/10 bg-white/[0.02] overflow-hidden"
      >
        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="painda-scroll absolute inset-0 overflow-y-auto p-5 text-[12.5px] leading-relaxed text-white/75 whitespace-pre-wrap font-mono"
        >
          {loadError ? (
            <span className="text-red-400/80">{loadError}</span>
          ) : (text || 'Loading…')}
        </div>
        {/* Fade out top + bottom */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-6 bg-gradient-to-b from-neutral-950/80 to-transparent" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-neutral-950/80 to-transparent" />
      </motion.div>

      <motion.label
        initial={{ opacity: 0 }}
        animate={{ opacity: scrolledToBottom ? 1 : 0.4 }}
        className="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-white/10 bg-white/[0.02] cursor-pointer select-none"
      >
        <input
          type="checkbox"
          disabled={!scrolledToBottom}
          checked={accepted}
          onChange={(e) => setAccepted(e.target.checked)}
          className="sr-only peer"
        />
        <span
          className="relative size-4 rounded border border-white/20 peer-checked:border-transparent transition-all flex items-center justify-center"
          style={{ backgroundColor: accepted ? 'var(--color-brand)' : 'transparent' }}
        >
          {accepted && (
            <motion.svg
              initial={{ scale: 0, rotate: -45 }}
              animate={{ scale: 1, rotate: 0 }}
              viewBox="0 0 16 16"
              className="size-3 text-white"
            >
              <path d="M3 8l3 3 7-7" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </motion.svg>
          )}
        </span>
        <span className="text-[12.5px] text-white/80">
          Ich akzeptiere die Nutzungsbedingungen
          {config.pages.license?.mustScroll && !scrolledToBottom && (
            <span className="ml-2 text-[10.5px] text-white/40">(bitte erst durchscrollen)</span>
          )}
        </span>
      </motion.label>

      <Footer onBack={onBack} onNext={onNext} canProceed={canProceed} nextLabel="Akzeptieren" />
    </div>
  );
}

export function Header({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      className="shrink-0"
    >
      <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-white/40">
        <FileText size={11} />
        Schritt
      </div>
      <h2 className="mt-1 text-xl font-semibold tracking-tight">{title}</h2>
      {subtitle && <p className="mt-1 text-[12.5px] text-white/50">{subtitle}</p>}
    </motion.div>
  );
}

export function Footer({
  onBack, onNext, canProceed, nextLabel = 'Weiter',
}: { onBack?: () => void; onNext: () => void; canProceed: boolean; nextLabel?: string }) {
  return (
    <div className="flex justify-between items-center pt-1">
      {onBack ? (
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft size={14} />
          Zurück
        </Button>
      ) : <span />}
      <Button magnetic onClick={onNext} disabled={!canProceed}>
        {nextLabel}
        <ArrowRight size={14} />
      </Button>
    </div>
  );
}
