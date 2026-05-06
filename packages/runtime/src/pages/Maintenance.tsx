import { motion, AnimatePresence } from 'framer-motion';
import { RefreshCw, Wrench, Trash2, Loader2, Check, ChevronRight } from 'lucide-react';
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
  hidden: { opacity: 0, y: 6 },
  show:   { opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] as const } },
};
const STAGGER = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04, delayChildren: 0.05 } },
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
      setTimeout(onDone, 900);
    } else {
      setError(res.error ?? 'Deinstallation fehlgeschlagen');
    }
    setBusy(null);
  }

  // No coloured borders — the row choice is conveyed by typography
  // and a single icon. "Destructive" gets a tone shift, not a stripe.
  const options: Array<{
    id: NonNullable<Action>;
    icon: typeof RefreshCw;
    label: string;
    sub: string;
    destructive?: boolean;
    action: () => void;
  }> = [
    {
      id: 'reinstall',
      icon: RefreshCw,
      label: 'Neu installieren',
      sub: 'Alle Dateien werden überschrieben',
      action: () => { setBusy('reinstall'); onReinstall(); },
    },
    {
      id: 'repair',
      icon: Wrench,
      label: 'Reparieren',
      sub: 'Fehlende Dateien wiederherstellen',
      action: () => { setBusy('repair'); onReinstall(); },
    },
    {
      id: 'uninstall',
      icon: Trash2,
      label: 'Deinstallieren',
      sub: `${config.app.name} entfernen`,
      destructive: true,
      action: handleUninstall,
    },
  ];

  return (
    <div className="flex-1 flex flex-col px-2">
      <AnimatePresence mode="wait">
        {uninstallDone ? (
          <motion.div
            key="done"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex-1 flex flex-col justify-center"
          >
            <div className="size-10 rounded-md flex items-center justify-center mb-4"
                 style={{ backgroundColor: 'rgba(34,197,94,0.10)', border: '1px solid rgba(34,197,94,0.25)' }}>
              <Check size={18} className="text-emerald-300" />
            </div>
            <div className="text-[18px] font-medium tracking-tight">
              {config.app.name} wurde deinstalliert
            </div>
            <div className="mt-1 text-[12px] text-white/45">
              Alle Verknüpfungen und Registry-Einträge wurden entfernt.
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="options"
            variants={STAGGER}
            initial="hidden"
            animate="show"
            exit={{ opacity: 0 }}
            className="flex-1 flex flex-col justify-center"
          >
            <motion.div variants={ITEM} className="mb-1">
              <div className="text-[10.5px] uppercase tracking-[0.14em] text-white/35 mb-1">
                Bereits installiert
              </div>
              <div className="text-[12px] text-white/55 font-mono break-all leading-snug">
                {installPath}
              </div>
            </motion.div>

            <motion.div variants={ITEM} className="mt-7">
              <ul className="divide-y" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
                {options.map((opt) => (
                  <li key={opt.id} style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
                    <button
                      onClick={opt.action}
                      disabled={busy !== null}
                      className={[
                        'group w-full flex items-center gap-4 py-3.5',
                        'transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
                        'hover:bg-white/[0.02]',
                        opt.destructive ? 'text-red-200/85 hover:text-red-100' : 'text-white/80 hover:text-white',
                      ].join(' ')}
                    >
                      <div
                        className="shrink-0 size-9 rounded-md flex items-center justify-center"
                        style={{
                          backgroundColor: opt.destructive
                            ? 'rgba(239,68,68,0.06)'
                            : 'rgba(255,255,255,0.04)',
                          border: '1px solid rgba(255,255,255,0.06)',
                        }}
                      >
                        {busy === opt.id
                          ? <Loader2 size={15} className="animate-spin" />
                          : <opt.icon size={15} />
                        }
                      </div>
                      <div className="flex-1 text-left">
                        <div className="text-[13px] font-medium tracking-tight">{opt.label}</div>
                        <div className="text-[11.5px] text-white/40 mt-0.5">{opt.sub}</div>
                      </div>
                      <ChevronRight
                        size={14}
                        className="text-white/15 group-hover:text-white/45 transition-colors"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </motion.div>

            {error && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="mt-4 text-[12px] text-red-300/85"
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
