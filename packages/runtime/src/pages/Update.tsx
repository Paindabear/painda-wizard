import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useSpring, useMotionValue, useTransform } from 'framer-motion';
import { Check } from 'lucide-react';
import type { InstallProgressEvent, InstallResult, RuntimeConfig } from '../types';

interface Props {
  config: RuntimeConfig;
  installPath: string;
  /** Called with the install result so App can hand it to Finish. */
  onResult: (result: InstallResult) => void;
  onDone: () => void;
}

// ─── Grid constants ────────────────────────────────────────────────────────
// 16×4 = 64 cells looks more like a precise progress matrix than a chunky
// game-of-life. Smaller cells, no glow, fills bottom-up left-to-right.
const COLS = 16;
const ROWS = 4;
const TOTAL = COLS * ROWS;

const BUILD_ORDER: number[] = (() => {
  const order: number[] = [];
  for (let row = ROWS - 1; row >= 0; row--) {
    for (let col = 0; col < COLS; col++) {
      order.push(row * COLS + col);
    }
  }
  return order;
})();
const FILL_RANK: number[] = new Array(TOTAL);
BUILD_ORDER.forEach((blockIdx, rank) => {
  FILL_RANK[blockIdx] = rank;
});

const PHASE_MSG: Partial<Record<InstallProgressEvent['phase'], string>> = {
  extract:   'Dateien werden kopiert',
  shortcuts: 'Verknüpfungen werden angelegt',
  registry:  'System wird konfiguriert',
  finalize:  'Update wird abgeschlossen',
  done:      'Update erfolgreich',
  error:     'Fehler beim Update',
  cancelled: 'Abgebrochen',
};

/**
 * Single matrix cell. Fades to brand colour when its rank is reached;
 * the active leading cell is slightly brighter, no glow / no scale.
 */
function Cell({ filled, active }: { filled: boolean; active: boolean }) {
  return (
    <motion.div
      style={{ aspectRatio: '1' }}
      className="rounded-[2px]"
      animate={{
        backgroundColor: active
          ? 'var(--color-brand)'
          : filled
            ? 'var(--color-brand)'
            : 'rgba(255,255,255,0.05)',
        opacity: active ? 1 : filled ? 0.85 : 1,
      }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
    />
  );
}

function PercentCounter({ value }: { value: number }) {
  const mv = useMotionValue(0);
  const spring = useSpring(mv, { stiffness: 90, damping: 22 });
  const display = useTransform(spring, (v) => Math.round(v));
  const [text, setText] = useState('0');

  useEffect(() => { mv.set(value); }, [value, mv]);
  useEffect(() => display.on('change', (v) => setText(String(v))), [display]);

  return (
    <span className="tabular-nums">
      {text}
      <span className="text-[20px] text-white/30 ml-px">%</span>
    </span>
  );
}

export function UpdatePage({ config, installPath, onResult, onDone }: Props) {
  const [progress, setProgress] = useState<InstallProgressEvent>({ phase: 'extract', percent: 0 });
  const [error, setError] = useState<string | null>(null);
  const startedRef = useRef(false);

  const filledCount = Math.round((progress.percent / 100) * TOTAL);
  const activeRank  = filledCount < TOTAL ? filledCount : -1;
  const activeIdx   = activeRank >= 0 ? BUILD_ORDER[activeRank] : -1;

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const off = window.paindaAPI.onProgress(setProgress);

    const run = async () => {
      const check = await window.paindaAPI.checkUpdateVersion();
      if (!check.ok && check.isDowngrade) {
        setError(
          `Downgrade abgelehnt: installiert ${check.installed}, ` +
          `dieses Paket ist ${check.target}. ` +
          `Falls beabsichtigt: Installer mit --painda-allow-downgrade neu starten.`,
        );
        return;
      }

      const opts = {
        installPath,
        shortcuts: { desktop: true, startMenu: true },
      };

      const res: InstallResult = await window.paindaAPI.install(opts);
      if (res.success) {
        onResult(res);
        setTimeout(onDone, 1100);
      } else {
        setError(res.error ?? 'Unbekannter Fehler');
      }
    };
    run();

    return off;
  }, [installPath, onDone, onResult]);

  const isDone  = progress.phase === 'done';
  const isError = progress.phase === 'error' || error !== null;

  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-7 px-4 select-none">
      {/* ── Status header — small eyebrow above the matrix ───────────── */}
      <div className="text-[10.5px] uppercase tracking-[0.14em] text-white/35">
        {config.app.name} · Update auf v{config.app.version}
      </div>

      {/* ── Matrix grid ─────────────────────────────────────────────── */}
      <div
        className="grid gap-[3px] w-full max-w-[480px]"
        style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)` }}
      >
        {Array.from({ length: TOTAL }, (_, i) => {
          const rank   = FILL_RANK[i]!;
          const filled = rank < filledCount;
          const active = i === activeIdx;
          return <Cell key={i} filled={filled} active={active} />;
        })}
      </div>

      {/* ── Percent + phase ─────────────────────────────────────────── */}
      <div className="flex flex-col items-center gap-1.5">
        <div className="text-[40px] font-medium tracking-tighter leading-none">
          <PercentCounter value={progress.percent} />
        </div>
        <AnimatePresence mode="wait">
          <motion.div
            key={progress.phase + (error ?? '')}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className={`text-[12px] tracking-tight ${isError ? 'text-red-300/85' : 'text-white/50'} max-w-[420px] text-center`}
          >
            {isError
              ? (error ?? PHASE_MSG.error)
              : (PHASE_MSG[progress.phase] ?? progress.message ?? '')}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* ── Done state: small inline confirm, no full-screen overlay ── */}
      <AnimatePresence>
        {isDone && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="flex items-center gap-2 text-[12px] text-white/70 tracking-tight"
          >
            <div
              className="size-4 rounded-sm flex items-center justify-center"
              style={{ backgroundColor: 'var(--color-brand)' }}
            >
              <Check size={11} strokeWidth={3} className="text-white" />
            </div>
            {config.app.name} wird gestartet…
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
