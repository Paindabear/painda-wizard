import { useState } from 'react';
import { motion } from 'framer-motion';
import { Check, ExternalLink, AlertTriangle } from 'lucide-react';
import { Button } from '../components/Button';
import type { InstallResult, RuntimeConfig } from '../types';

interface Props {
  config: RuntimeConfig;
  result: InstallResult | null;
}

const STAGGER = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.06 } },
};
const ITEM = {
  hidden: { opacity: 0, y: 6 },
  show:   { opacity: 1, y: 0, transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1] as const } },
};

/**
 * Finish page — sober and quick. The install is done; this is a
 * confirmation, not a celebration. Confetti was deliberately removed
 * with the 2026 design pass — most installs are routine, the
 * over-the-top reaction was wearing thin on repeat use.
 */
export function FinishPage({ config, result }: Props) {
  const [launch, setLaunch] = useState(config.pages.finish.runApp);

  const handleClose = async () => {
    if (launch && result?.exePath) {
      await window.paindaAPI.launchApp(result.exePath);
    }
    await window.paindaAPI.close();
  };

  return (
    <div className="flex-1 flex flex-col">
      <motion.div
        variants={STAGGER}
        initial="hidden"
        animate="show"
        className="flex-1 flex flex-col justify-center px-2"
      >
        {/* Status row — small icon + label, no oversized circle */}
        <motion.div variants={ITEM} className="flex items-center gap-2 mb-5">
          <div
            className="size-5 rounded-sm flex items-center justify-center"
            style={{ backgroundColor: 'var(--color-brand)' }}
          >
            <Check size={12} strokeWidth={3} className="text-white" />
          </div>
          <span className="text-[11px] uppercase tracking-[0.12em] text-white/55">
            Installation abgeschlossen
          </span>
        </motion.div>

        <motion.h2 variants={ITEM} className="text-[24px] font-medium tracking-tight leading-tight">
          {config.app.name}
        </motion.h2>
        <motion.p variants={ITEM} className="mt-1 text-[13px] text-white/55 max-w-md leading-relaxed">
          Version {config.app.version} wurde erfolgreich installiert.
        </motion.p>

        {/* Post-install hook warning, if any */}
        {result?.postInstallWarning && (
          <motion.div
            variants={ITEM}
            className="mt-5 max-w-md flex items-start gap-2 px-3 py-2 rounded-md text-[11.5px] text-amber-200/90"
            style={{
              backgroundColor: 'rgba(245,158,11,0.06)',
              border: '1px solid rgba(245,158,11,0.18)',
            }}
          >
            <AlertTriangle size={13} className="mt-px shrink-0 text-amber-300/85" />
            <div>
              Der Post-Install-Hook wurde mit Exit-Code{' '}
              <span className="font-mono">{result.postInstallWarning.exitCode ?? 'n/a'}</span> beendet.
              {result.postInstallWarning.stderr && (
                <div className="mt-1 font-mono text-[10.5px] text-amber-200/70 whitespace-pre-wrap break-all">
                  {result.postInstallWarning.stderr}
                </div>
              )}
            </div>
          </motion.div>
        )}

        {/* Optional consumer links — quiet text rows, not pill buttons */}
        {config.pages.finish.links && config.pages.finish.links.length > 0 && (
          <motion.div variants={ITEM} className="mt-6 space-y-1.5">
            {config.pages.finish.links.map((link, i) => (
              <button
                key={i}
                onClick={() => window.paindaAPI.openUrl(link.url)}
                className="flex items-center gap-1.5 text-[12px] text-white/55 hover:text-white transition-colors"
              >
                {link.label}
                <ExternalLink size={11} className="text-white/30" />
              </button>
            ))}
          </motion.div>
        )}

        {/* Run-app checkbox — flat, no peer pill */}
        {config.pages.finish.runApp && (
          <motion.label
            variants={ITEM}
            className="mt-7 inline-flex items-center gap-2 text-[12.5px] text-white/70 cursor-pointer select-none w-fit"
          >
            <input
              type="checkbox"
              checked={launch}
              onChange={(e) => setLaunch(e.target.checked)}
              className="sr-only"
            />
            <span
              className="relative size-4 rounded-sm transition-colors flex items-center justify-center"
              style={{
                backgroundColor: launch ? 'var(--color-brand)' : 'transparent',
                border: '1px solid ' + (launch ? 'transparent' : 'rgba(255,255,255,0.18)'),
              }}
            >
              {launch && <Check size={11} className="text-white" strokeWidth={3} />}
            </span>
            {config.app.name} jetzt starten
          </motion.label>
        )}
      </motion.div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.4, duration: 0.3 }}
        className="flex justify-end pt-4"
      >
        <Button onClick={handleClose}>
          {launch ? 'Starten' : 'Schließen'}
        </Button>
      </motion.div>
    </div>
  );
}
