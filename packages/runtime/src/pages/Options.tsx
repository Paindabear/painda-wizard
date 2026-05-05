import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { FolderOpen, Monitor, MousePointer2 } from 'lucide-react';
import { Header, Footer } from './License';
import { Button } from '../components/Button';
import type { RuntimeConfig } from '../types';

interface Props {
  config: RuntimeConfig;
  onBack: () => void;
  /** Called with the resolved install path so App can check existing installation. */
  onNext: (resolvedInstallPath: string) => void;
}

export function OptionsPage({ config, onBack, onNext }: Props) {
  const [installPath, setInstallPath] = useState<string>('');
  const [desktop, setDesktop] = useState(config.pages.options.desktopShortcut);
  const [startMenu, setStartMenu] = useState(config.pages.options.startMenuShortcut);

  useEffect(() => {
    // Resolve ALL path tokens (${LOCALAPPDATA}, ${appId}, …) via main process —
    // renderer has no access to environment variables.
    window.paindaAPI.resolveInstallPath(config.pages.options.defaultPath)
      .then(setInstallPath)
      .catch(() => setInstallPath(config.pages.options.defaultPath));
  }, [config]);

  const choosePath = async () => {
    const chosen = await window.paindaAPI.chooseInstallPath(installPath);
    if (chosen) setInstallPath(chosen);
  };

  const handleNext = () => {
    sessionStorage.setItem('painda:install-opts', JSON.stringify({
      installPath,
      shortcuts: { desktop, startMenu },
    }));
    onNext(installPath);
  };

  return (
    <div className="flex-1 flex flex-col gap-4 min-h-0">
      <Header title="Optionen" subtitle="Wo soll die App installiert werden?" />

      <div className="flex-1 space-y-3 overflow-y-auto painda-scroll min-h-0">
        {/* Install path */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="rounded-xl border border-white/10 bg-white/[0.02] p-4"
        >
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-white/50 mb-2">
            <FolderOpen size={12} />
            Installations-Verzeichnis
          </div>
          <div className="flex gap-2">
            <input
              value={installPath}
              onChange={(e) => setInstallPath(e.target.value)}
              readOnly={!config.pages.options.allowChangeInstallPath}
              className="flex-1 bg-black/20 border border-white/10 rounded-md px-3 h-9 text-[12.5px] font-mono text-white/85 focus:outline-none focus:border-white/25"
            />
            {config.pages.options.allowChangeInstallPath && (
              <Button variant="outline" size="sm" onClick={choosePath}>
                Ändern
              </Button>
            )}
          </div>
        </motion.div>

        {/* Shortcuts */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="rounded-xl border border-white/10 bg-white/[0.02] p-4"
        >
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-white/50 mb-3">
            <MousePointer2 size={12} />
            Verknüpfungen
          </div>
          <div className="space-y-2">
            <Toggle
              checked={desktop}
              onChange={setDesktop}
              icon={<Monitor size={13} />}
              label="Desktop-Verknüpfung erstellen"
            />
            <Toggle
              checked={startMenu}
              onChange={setStartMenu}
              icon={<MousePointer2 size={13} />}
              label="Startmenü-Eintrag erstellen"
            />
          </div>
        </motion.div>
      </div>

      <Footer onBack={onBack} onNext={handleNext} canProceed={!!installPath} nextLabel="Installieren" />
    </div>
  );
}

function Toggle({ checked, onChange, label, icon }: { checked: boolean; onChange: (v: boolean) => void; label: string; icon: React.ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-3 px-2 py-2 rounded-md hover:bg-white/[0.02] cursor-pointer">
      <div className="flex items-center gap-2 text-[13px] text-white/85">
        <span className="text-white/40">{icon}</span>
        {label}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="relative w-9 h-5 rounded-full transition-colors"
        style={{ backgroundColor: checked ? 'var(--color-brand)' : 'rgba(255,255,255,0.12)' }}
      >
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 500, damping: 30 }}
          className="absolute top-0.5 size-4 rounded-full bg-white shadow-md"
          style={{ left: checked ? 'auto' : '2px', right: checked ? '2px' : 'auto' }}
        />
      </button>
    </label>
  );
}
