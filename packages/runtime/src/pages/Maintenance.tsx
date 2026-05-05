import { motion, AnimatePresence } from 'framer-motion';
import { RefreshCw, Wrench, Trash2, Loader2 } from 'lucide-react';
import { useState } from 'react';
import type { RuntimeConfig } from '../types';

interface Props {
  config: RuntimeConfig;
  installPath: string;
  onReinstall: () => void;  // proceed to normal install flow (overwrite)
  onDone: () => void;       // navigate to finish after uninstall
}

type Action = 'reinstall' | 'repair' | 'uninstall' | null;

const ITEM = {
  hidden: { opacity: 0, y: 14, filter: 'blur(6px)' },
  show:   { opacity: 1, y: 0,  filter: 'blur(0px)', transition: { type: 'spring' as const, stiffness: 220, damping: 22 } },
};

const STAGGER = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07, delayChildren: 0.1 } },
};

export function MaintenancePage({ config, installPath, onReinstall, onDone }: Props) {
  const [busy, setBusy] = useState<Action>(null);
  const [error, setError] = useState<string | null>(null);
  const [uninstallDone, setUninstallDone] = useState(false);

  async function handleUninstall() {
    setBusy('uninstall');
    setError(null);
    const res = await window.paindaAPI.uninstall(installPath);
    if (res.success) {
      setUninstallDone(true);
      setTimeout(onDone, 1200);
    } else {
      setError(res.error ?? 'Deinstallation fehlgeschlagen');
    }
    setBusy(null);
  }

  const options = [
    {
      id: 'reinstall' as const,
      icon: RefreshCw,
      label: 'Neu installieren',
      sub: 'Alle Dateien werden überschrieben',
      color: 'text-blue-400',
      bg: 'hover:bg-blue-500/10 border-blue-500/20 hover:border-blue-500/50',
      action: () => { setBusy('reinstall'); onReinstall(); },
    },
    {
      id: 'repair' as const,
      icon: Wrench,
      label: 'Reparieren',
      sub: 'Beschädigte oder fehlende Dateien wiederherstellen',
      color: 'text-amber-400',
      bg: 'hover:bg-amber-500/10 border-amber-500/20 hover:border-amber-500/50',
      action: () => { setBusy('repair'); onReinstall(); },
    },
    {
      id: 'uninstall' as const,
      icon: Trash2,
      label: 'Deinstallieren',
      sub: `${config.app.name} vollständig entfernen`,
      color: 'text-red-400',
      bg: 'hover:bg-red-500/10 border-red-500/20 hover:border-red-500/50',
      action: handleUninstall,
    },
  ];

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-8">
      <AnimatePresence mode="wait">
        {uninstallDone ? (
          <motion.div
            key="done"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-center"
          >
            <motion.div
              className="size-16 rounded-full bg-green-500/15 border border-green-500/40 flex items-center justify-center mx-auto mb-4 text-green-400 text-2xl"
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 20 }}
            >
              ✓
            </motion.div>
            <div className="text-base font-medium">{config.app.name} wurde deinstalliert</div>
          </motion.div>
        ) : (
          <motion.div key="options" variants={STAGGER} initial="hidden" animate="show" className="w-full max-w-sm">
            <motion.div variants={ITEM} className="text-center mb-7">
              <div className="text-[11px] uppercase tracking-wider text-white/40 mb-1">
                Bereits installiert in
              </div>
              <div className="text-xs text-white/60 font-mono break-all">{installPath}</div>
            </motion.div>

            <div className="space-y-3">
              {options.map(opt => (
                <motion.button
                  key={opt.id}
                  variants={ITEM}
                  onClick={opt.action}
                  disabled={busy !== null}
                  className={`w-full flex items-center gap-4 px-4 py-3.5 rounded-xl border bg-white/[0.03] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${opt.bg}`}
                  whileHover={{ scale: busy ? 1 : 1.015 }}
                  whileTap={{ scale: busy ? 1 : 0.985 }}
                >
                  <div className={`shrink-0 size-9 rounded-lg bg-white/5 flex items-center justify-center ${opt.color}`}>
                    {busy === opt.id
                      ? <Loader2 size={18} className="animate-spin" />
                      : <opt.icon size={18} />
                    }
                  </div>
                  <div className="text-left">
                    <div className="text-sm font-medium">{opt.label}</div>
                    <div className="text-[11.5px] text-white/45 mt-0.5">{opt.sub}</div>
                  </div>
                </motion.button>
              ))}
            </div>

            {error && (
              <motion.div
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                className="mt-4 text-xs text-red-400 text-center"
              >
                {error}
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
