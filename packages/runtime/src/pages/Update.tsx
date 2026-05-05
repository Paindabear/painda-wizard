import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useSpring, useMotionValue, useTransform } from 'framer-motion';
import type { InstallProgressEvent, InstallResult, RuntimeConfig } from '../types';

interface Props {
  config: RuntimeConfig;
  installPath: string;
  /** Called with the install result so App can hand it to Finish. */
  onResult: (result: InstallResult) => void;
  onDone: () => void;
}

// ─── Grid constants ────────────────────────────────────────────────────────
const COLS = 10;
const ROWS = 5;
const TOTAL = COLS * ROWS; // 50 blocks

/**
 * Build order: bottom-to-top, left-to-right within each row.
 * Returns an array where buildOrder[i] = the flat block index that fills at position i.
 */
const BUILD_ORDER: number[] = (() => {
  const order: number[] = [];
  for (let row = ROWS - 1; row >= 0; row--) {
    for (let col = 0; col < COLS; col++) {
      order.push(row * COLS + col);
    }
  }
  return order;
})();

// Pre-compute: for each flat block index, its fill position (0 = first to fill)
const FILL_RANK: number[] = new Array(TOTAL);
BUILD_ORDER.forEach((blockIdx, rank) => { FILL_RANK[blockIdx] = rank; });

// ─── Phase messages ────────────────────────────────────────────────────────
const PHASE_MSG: Partial<Record<InstallProgressEvent['phase'], string>> = {
  extract:   'Dateien werden kopiert…',
  shortcuts: 'Verknüpfungen werden angelegt…',
  registry:  'System wird konfiguriert…',
  finalize:  'Update wird abgeschlossen…',
  done:      'Update erfolgreich',
  error:     'Fehler beim Update',
};

// ─── Single block ──────────────────────────────────────────────────────────
function Block({ filled, active, rank }: { filled: boolean; active: boolean; rank: number }) {
  return (
    <motion.div
      className="rounded-md"
      style={{ aspectRatio: '1' }}
      animate={
        active
          ? {
              scale: [1, 1.18, 1.05],
              boxShadow: [
                '0 0 0px 0px var(--color-brand)',
                '0 0 18px 4px var(--color-brand)',
                '0 0 10px 2px var(--color-brand)',
              ],
              backgroundColor: 'var(--color-brand)',
            }
          : filled
          ? {
              scale: 1,
              backgroundColor: 'var(--color-brand)',
              boxShadow: '0 2px 8px -2px rgba(0,0,0,0.5)',
              opacity: 1,
            }
          : {
              scale: 1,
              backgroundColor: 'rgba(255,255,255,0.05)',
              boxShadow: 'none',
              opacity: 0.6,
            }
      }
      initial={{
        scale: 0.4,
        opacity: 0,
        y: 20,
      }}
      whileInView={{ scale: 1, opacity: filled ? 1 : 0.6, y: 0 }}
      transition={
        active
          ? { duration: 0.3, repeat: Infinity, repeatType: 'mirror' }
          : filled
          ? {
              type: 'spring',
              stiffness: 520,
              damping: 22,
              delay: rank * 0.012, // stagger by build rank
            }
          : { duration: 0 }
      }
    />
  );
}

// ─── The animated counter ──────────────────────────────────────────────────
function PercentCounter({ value }: { value: number }) {
  const mv = useMotionValue(0);
  const spring = useSpring(mv, { stiffness: 80, damping: 20 });
  const display = useTransform(spring, v => Math.round(v));
  const [text, setText] = useState('0');

  useEffect(() => { mv.set(value); }, [value, mv]);
  useEffect(() => display.on('change', v => setText(String(v))), [display]);

  return (
    <span className="tabular-nums">
      {text}
      <span className="text-lg text-white/40 ml-0.5">%</span>
    </span>
  );
}

// ─── Main page ─────────────────────────────────────────────────────────────
export function UpdatePage({ config, installPath, onResult, onDone }: Props) {
  const [progress, setProgress] = useState<InstallProgressEvent>({ phase: 'extract', percent: 0 });
  const [error, setError] = useState<string | null>(null);
  const startedRef = useRef(false);

  const filledCount = Math.round((progress.percent / 100) * TOTAL);
  const activeRank  = filledCount < TOTAL ? filledCount : -1;
  const activeIdx   = activeRank >= 0 ? BUILD_ORDER[activeRank] : -1;

  // ── kick off the install on mount ──
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const off = window.paindaAPI.onProgress(setProgress);

    // Block downgrades unless the launcher passed --painda-allow-downgrade.
    // Without this, an older installer could roll users back over a security
    // patch without them noticing.
    const run = async () => {
      const check = await window.paindaAPI.checkUpdateVersion();
      if (!check.ok && check.isDowngrade) {
        setError(
          `Downgrade wurde abgelehnt: installiert ${check.installed}, ` +
          `dieses Paket ist Version ${check.target}. ` +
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
        setTimeout(onDone, 1600);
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
    <div className="flex-1 flex flex-col items-center justify-center gap-6 px-4 select-none">

      {/* ── Block grid ──────────────────────────────────────────── */}
      <div
        className="grid gap-[6px] w-full max-w-[560px]"
        style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)` }}
      >
        {Array.from({ length: TOTAL }, (_, i) => {
          const rank   = FILL_RANK[i]!;
          const filled = rank < filledCount;
          const active = i === activeIdx;
          return <Block key={i} filled={filled} active={active} rank={rank} />;
        })}
      </div>

      {/* ── Status area ─────────────────────────────────────────── */}
      <div className="flex flex-col items-center gap-2 w-full max-w-[560px]">

        {/* Done overlay: full-row glow sweep */}
        <AnimatePresence>
          {isDone && (
            <motion.div
              key="done-glow"
              className="absolute inset-0 rounded-xl pointer-events-none"
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.18, 0] }}
              transition={{ duration: 1.2, times: [0, 0.3, 1] }}
              style={{ background: 'var(--color-brand)' }}
            />
          )}
        </AnimatePresence>

        {/* Percent + phase label */}
        <div className="flex items-baseline gap-3">
          <span className="text-4xl font-semibold tracking-tight">
            <PercentCounter value={progress.percent} />
          </span>
          <AnimatePresence mode="wait">
            <motion.span
              key={progress.phase}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -5 }}
              className="text-[13px] text-white/50"
            >
              {isError
                ? (error ?? PHASE_MSG.error)
                : (PHASE_MSG[progress.phase] ?? progress.message ?? '')}
            </motion.span>
          </AnimatePresence>
        </div>

        {/* Thin progress bar under the label */}
        <div className="w-full h-[3px] rounded-full bg-white/8 overflow-hidden">
          <motion.div
            className="h-full rounded-full"
            style={{ background: isError ? '#f87171' : 'var(--color-brand)' }}
            animate={{ width: `${progress.percent}%` }}
            transition={{ type: 'spring', stiffness: 60, damping: 18 }}
          />
        </div>

        {/* App name + version */}
        <div className="mt-1 text-[11px] text-white/30 tracking-wider uppercase">
          {config.app.name} · Update auf v{config.app.version}
        </div>
      </div>

      {/* ── Success checkmark ───────────────────────────────────── */}
      <AnimatePresence>
        {isDone && (
          <motion.div
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 300, damping: 18, delay: 0.2 }}
            className="absolute inset-0 flex flex-col items-center justify-center gap-4 pointer-events-none"
            style={{ background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(4px)' }}
          >
            <motion.div
              className="size-20 rounded-full flex items-center justify-center text-4xl"
              style={{ background: 'var(--color-brand)', boxShadow: '0 0 40px 10px var(--color-brand)' }}
              animate={{ scale: [1, 1.08, 1] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
            >
              ✓
            </motion.div>
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="text-lg font-semibold"
            >
              Update erfolgreich
            </motion.div>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.5 }}
              className="text-sm text-white/50"
            >
              {config.app.name} v{config.app.version} wird gestartet…
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
