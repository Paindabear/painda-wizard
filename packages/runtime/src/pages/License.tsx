import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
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
          onScroll={onScroll}
          className="painda-scroll absolute inset-0 overflow-y-auto p-5 text-[12px] leading-relaxed text-white/70 whitespace-pre-wrap font-mono"
        >
          {loadError ? (
            <span className="text-red-300/85">{loadError}</span>
          ) : (text || 'Lädt…')}
        </div>
        {/* Edge fades — quieter than before, no harsh black gradient */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-5"
          style={{ background: 'linear-gradient(180deg, #0a0a0c 0%, transparent 100%)' }}
        />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-5"
          style={{ background: 'linear-gradient(0deg, #0a0a0c 0%, transparent 100%)' }}
        />
      </motion.div>

      <motion.label
        initial={{ opacity: 0 }}
        animate={{ opacity: scrolledToBottom ? 1 : 0.45 }}
        className="flex items-center gap-3 px-3 py-2.5 rounded-md cursor-pointer select-none"
        style={{
          backgroundColor: 'rgba(255,255,255,0.015)',
          border: '1px solid rgba(255,255,255,0.06)',
        }}
      >
        <input
          type="checkbox"
          disabled={!scrolledToBottom}
          checked={accepted}
          onChange={(e) => setAccepted(e.target.checked)}
          className="sr-only"
        />
        <span
          className="relative size-4 rounded-sm transition-colors flex items-center justify-center shrink-0"
          style={{
            backgroundColor: accepted ? 'var(--color-brand)' : 'transparent',
            border: '1px solid ' + (accepted ? 'transparent' : 'rgba(255,255,255,0.18)'),
          }}
        >
          {accepted && <Check size={11} className="text-white" strokeWidth={3} />}
        </span>
        <span className="text-[12.5px] text-white/80">
          Ich akzeptiere die Nutzungsbedingungen
          {config.pages.license?.mustScroll && !scrolledToBottom && (
            <span className="ml-2 text-[10.5px] text-white/35">(bitte erst durchscrollen)</span>
          )}
        </span>
      </motion.label>

      <Footer onBack={onBack} onNext={onNext} canProceed={canProceed} nextLabel="Akzeptieren" />
    </div>
  );
}

/**
 * Page header — eyebrow ID + title + subtitle. No icon decoration; the
 * eyebrow line provides the visual anchor without competing for
 * attention.
 */
export function Header({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      className="shrink-0"
    >
      <div className="text-[10.5px] uppercase tracking-[0.14em] text-white/35">
        {title}
      </div>
      {subtitle && (
        <p className="mt-1.5 text-[13px] text-white/65 leading-snug max-w-[460px]">
          {subtitle}
        </p>
      )}
    </motion.div>
  );
}

export function Footer({
  onBack, onNext, canProceed, nextLabel = 'Weiter',
}: { onBack?: () => void; onNext: () => void; canProceed: boolean; nextLabel?: string }) {
  return (
    <div className="flex justify-between items-center pt-1">
      {onBack ? (
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft size={12} />
          Zurück
        </Button>
      ) : <span />}
      <Button onClick={onNext} disabled={!canProceed}>
        {nextLabel}
        <ArrowRight size={13} />
      </Button>
    </div>
  );
}
