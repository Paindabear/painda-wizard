import { motion } from 'framer-motion';
import { AlertTriangle, RefreshCw, Power, ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import type { RuntimeConfig } from '../types';

interface Props {
  config: RuntimeConfig;
  /** Called once the app is no longer running and we can proceed. */
  onContinue: () => void;
  /** Called if the user wants to bail out instead of closing the app. */
  onBack: () => void;
}

const STAGGER = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04, delayChildren: 0.06 } },
};
const ITEM = {
  hidden: { opacity: 0, y: 6 },
  show:   { opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] as const } },
};

/**
 * Gate page when {@link RuntimeConfig.payload.executable} is detected
 * as currently running. Restrained, factual UI — no glowing icons,
 * no animation theatre. The user is on this page because something is
 * wrong; the page should explain it, not perform.
 */
export function AppRunningPage({ config, onContinue, onBack }: Props) {
  const [pids, setPids] = useState<number[]>([]);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void recheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function recheck() {
    setError(null);
    const r = await window.paindaAPI.checkAppRunning();
    if (!r.running) onContinue();
    else setPids(r.pids);
  }

  async function close() {
    setClosing(true);
    setError(null);
    try {
      const r = await window.paindaAPI.closeApp(5000);
      if (r.killed) {
        onContinue();
        return;
      }
      setError(
        `Konnte ${config.payload.executable} nicht beenden (` +
        `${r.remainingPids.length} Prozess${r.remainingPids.length === 1 ? '' : 'e'} weiterhin aktiv). ` +
        'Bitte schließe die App manuell und klicke „Erneut prüfen".',
      );
      setPids(r.remainingPids);
    } finally {
      setClosing(false);
    }
  }

  return (
    <div className="flex-1 flex flex-col">
      <motion.div
        variants={STAGGER}
        initial="hidden"
        animate="show"
        className="flex-1 flex flex-col justify-center px-2"
      >
        {/* Status row — small icon + label, no large glow */}
        <motion.div variants={ITEM} className="flex items-center gap-2 mb-5">
          <AlertTriangle size={14} className="text-amber-300/80" />
          <span className="text-[11px] uppercase tracking-[0.12em] text-amber-300/80">
            Aktion erforderlich
          </span>
        </motion.div>

        <motion.h1
          variants={ITEM}
          className="text-[24px] font-medium tracking-tight leading-tight"
        >
          {config.app.name} läuft gerade
        </motion.h1>

        <motion.p
          variants={ITEM}
          className="mt-2 text-[13px] text-white/55 max-w-md leading-relaxed"
        >
          Bevor die Installation fortgesetzt werden kann, muss {config.app.name} geschlossen werden.
        </motion.p>

        {pids.length > 0 && (
          <motion.div
            variants={ITEM}
            className="mt-4 text-[11px] text-white/35 font-mono tabular-nums"
          >
            PID {pids.join(', ')}
          </motion.div>
        )}

        {error && (
          <motion.div
            variants={ITEM}
            className="mt-5 max-w-md px-3 py-2 rounded-md text-[12px] text-red-200/90"
            style={{
              backgroundColor: 'rgba(239,68,68,0.06)',
              border: '1px solid rgba(239,68,68,0.18)',
            }}
          >
            {error}
          </motion.div>
        )}
      </motion.div>

      {/* Footer actions */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.3, duration: 0.3 }}
        className="flex justify-between items-center pt-4 gap-2"
      >
        <Button onClick={onBack} variant="ghost" size="sm" disabled={closing}>
          <ArrowLeft size={12} />
          Zurück
        </Button>
        <div className="flex gap-2">
          <Button onClick={recheck} variant="ghost" size="sm" disabled={closing}>
            <RefreshCw size={12} className={closing ? 'animate-spin' : ''} />
            Erneut prüfen
          </Button>
          <Button onClick={close} disabled={closing}>
            <Power size={13} />
            {closing ? 'Beende…' : 'App schließen'}
          </Button>
        </div>
      </motion.div>
    </div>
  );
}
