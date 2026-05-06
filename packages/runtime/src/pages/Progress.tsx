import { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { X } from 'lucide-react';
import type { InstallProgressEvent, InstallResult, RuntimeConfig } from '../types';
import type { InstallOpts } from '../App';
import { Button } from '../components/Button';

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
  /** Called when the user successfully cancels — App routes back to Welcome. */
  onCancelled?: () => void;
}

const PHASE_LABEL: Record<InstallProgressEvent['phase'], string> = {
  extract: 'Dateien werden entpackt',
  shortcuts: 'Verknüpfungen werden angelegt',
  registry: 'System wird konfiguriert',
  finalize: 'Letzte Schritte',
  done: 'Fertig',
  error: 'Fehler',
  cancelled: 'Abgebrochen',
};

export function ProgressPage({
  config,
  installPath: installPathProp,
  installOpts,
  onResult,
  onDone,
  onCancelled,
}: Props) {
  const [progress, setProgress] = useState<InstallProgressEvent>({ phase: 'extract', percent: 0 });
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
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
      } else if (res.cancelled) {
        // Rollback complete — let App route us back to Welcome.
        onCancelled?.();
      } else {
        setError(res.error || 'Unknown error');
      }
    });

    return off;
  }, [config, onDone, installPathProp, installOpts, onResult, onCancelled]);

  /** UI cancel button → ask main process to abort the install. */
  async function handleCancel() {
    setCancelling(true);
    setConfirmCancel(false);
    try {
      await window.paindaAPI.cancelInstall();
      // Don't navigate away ourselves — onCancelled fires once rollback finishes.
    } catch {
      setCancelling(false);
    }
  }

  // Cancel is only meaningful while the install is still running.
  // Hide it once we transition to done/error/cancelled.
  const canCancel =
    !error &&
    progress.phase !== 'done' &&
    progress.phase !== 'error' &&
    progress.phase !== 'cancelled' &&
    !cancelling;

  const r = 96;
  const c = 2 * Math.PI * r;
  const dash = useTransform(smooth, v => c - (c * v) / 100);

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-8">
      {error ? (
        <ErrorView error={error} />
      ) : (
        <>
          {/* Progress ring — single thin stroke. No glow, no idle motion. */}
          <div className="relative">
            <svg className="relative -rotate-90" width="208" height="208" viewBox="-104 -104 208 208">
              <circle r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="3" />
              <motion.circle
                r={r}
                fill="none"
                stroke="var(--color-brand)"
                strokeWidth="3"
                strokeLinecap="butt"
                strokeDasharray={c}
                style={{ strokeDashoffset: dash }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <div className="text-[44px] font-medium tabular-nums tracking-tighter leading-none">
                {displayText}
                <span className="text-[20px] text-white/30 ml-px">%</span>
              </div>
            </div>
          </div>

          {/* Phase label — quiet, no animation chrome */}
          <motion.div
            key={progress.phase}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2 }}
            className="mt-7 text-[12px] text-white/55 tracking-tight max-w-[420px] text-center"
          >
            {progress.message || PHASE_LABEL[progress.phase]}
          </motion.div>

          {/* Cancel control */}
          <div className="mt-6 h-8 flex items-center">
            {canCancel && !confirmCancel && (
              <button
                onClick={() => setConfirmCancel(true)}
                className="text-[11px] text-white/35 hover:text-white/75 transition-colors flex items-center gap-1.5 tracking-tight"
              >
                <X size={11} />
                Abbrechen
              </button>
            )}
            {confirmCancel && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.15 }}
                className="flex items-center gap-2"
              >
                <span className="text-[11.5px] text-white/65">Wirklich abbrechen?</span>
                <Button onClick={handleCancel} variant="danger" size="sm">
                  Ja, abbrechen
                </Button>
                <Button onClick={() => setConfirmCancel(false)} variant="ghost" size="sm">
                  Weiter
                </Button>
              </motion.div>
            )}
            {cancelling && (
              <span className="text-[11.5px] text-white/45">Rollback läuft…</span>
            )}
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
