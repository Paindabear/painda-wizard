import { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import type { InstallProgressEvent, InstallResult, RuntimeConfig } from '../types';
import type { InstallOpts } from '../App';

interface Props {
  config: RuntimeConfig;
  /** Pre-resolved install path (from Options or Maintenance "Reinstall"). */
  installPath?: string;
  /** Full install opts from OptionsPage. May be null when entering via
   *  Maintenance "Reinstall" — in that case we fall back to defaults. */
  installOpts?: InstallOpts | null;
  /** Called with the install result so App can hand it to Finish. */
  onResult: (result: InstallResult) => void;
  onDone: () => void;
}

const PHASE_LABEL: Record<InstallProgressEvent['phase'], string> = {
  extract: 'Dateien werden entpackt',
  shortcuts: 'Verknüpfungen werden angelegt',
  registry: 'System wird konfiguriert',
  finalize: 'Letzte Schritte',
  done: 'Fertig',
  error: 'Fehler',
};

export function ProgressPage({
  config,
  installPath: installPathProp,
  installOpts,
  onResult,
  onDone,
}: Props) {
  const [progress, setProgress] = useState<InstallProgressEvent>({ phase: 'extract', percent: 0 });
  const [error, setError] = useState<string | null>(null);
  const startedRef = useRef(false);

  // Smooth animated number for the percent display
  const target = useMotionValue(0);
  const smooth = useSpring(target, { stiffness: 120, damping: 24, mass: 0.6 });
  const display = useTransform(smooth, v => Math.round(v));
  const [displayText, setDisplayText] = useState('0');
  useEffect(() => {
    const unsub = display.on('change', v => setDisplayText(String(v)));
    return unsub;
  }, [display]);
  useEffect(() => {
    target.set(progress.percent);
  }, [progress.percent, target]);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const off = window.paindaAPI.onProgress(setProgress);

    // Prefer the opts the user confirmed on the Options page. When the
    // user instead came in via Maintenance "Reinstall", installOpts is
    // null and we use the resolved path with default shortcut choices.
    const fallbackPath = config.pages.options.defaultPath
      .replace(/\$\{appId\}/g, config.app.id)
      .replace(/\$\{appName\}/g, config.app.name);
    const opts = installOpts
      ? { ...installOpts, installPath: installPathProp ?? installOpts.installPath }
      : {
          installPath: installPathProp ?? fallbackPath,
          shortcuts: { desktop: true, startMenu: true },
        };

    window.paindaAPI.install(opts).then((res: InstallResult) => {
      if (res.success) {
        onResult(res);
        setTimeout(onDone, 700);
      } else {
        setError(res.error || 'Unknown error');
      }
    });

    return off;
  }, [config, onDone, installPathProp, installOpts, onResult]);

  const r = 96;
  const c = 2 * Math.PI * r;
  const dash = useTransform(smooth, v => c - (c * v) / 100);

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-8">
      {error ? (
        <ErrorView error={error} />
      ) : (
        <>
          {/* Animated progress ring */}
          <div className="relative">
            <motion.div
              className="absolute inset-0 rounded-full blur-3xl"
              style={{ background: 'var(--color-brand)' }}
              animate={{ opacity: [0.25, 0.55, 0.25], scale: [0.9, 1.1, 0.9] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
            />
            <svg className="relative -rotate-90" width="240" height="240" viewBox="-120 -120 240 240">
              <circle r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
              <motion.circle
                r={r}
                fill="none"
                stroke="var(--color-brand)"
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={c}
                style={{ strokeDashoffset: dash }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <motion.div className="text-5xl font-semibold tabular-nums tracking-tight">
                {displayText}
                <span className="text-2xl text-white/40">%</span>
              </motion.div>
              <div className="mt-1 text-[11px] uppercase tracking-wider text-white/40">
                installiert
              </div>
            </div>
          </div>

          {/* Phase label */}
          <motion.div
            key={progress.phase}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-8 text-[13px] text-white/70"
          >
            {progress.message || PHASE_LABEL[progress.phase]}
          </motion.div>

          {/* Particle dots */}
          <div className="mt-3 flex gap-1.5">
            {[0, 1, 2].map(i => (
              <motion.span
                key={i}
                className="size-1.5 rounded-full bg-white/40"
                animate={{ opacity: [0.2, 1, 0.2], scale: [0.8, 1.2, 0.8] }}
                transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.18 }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ErrorView({ error }: { error: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="text-center"
    >
      <div className="size-16 rounded-full bg-red-500/15 border border-red-500/40 flex items-center justify-center mx-auto mb-4 text-red-400 text-2xl">
        ✕
      </div>
      <div className="text-base font-medium">Installation fehlgeschlagen</div>
      <div className="mt-2 text-[12.5px] text-white/50 max-w-sm">{error}</div>
    </motion.div>
  );
}
