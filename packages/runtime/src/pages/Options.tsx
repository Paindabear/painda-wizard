import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Header, Footer } from './License';
import { Button } from '../components/Button';
import type { RuntimeConfig } from '../types';
import type { InstallOpts } from '../App';

interface Props {
  config: RuntimeConfig;
  onBack: () => void;
  /** Called with the chosen install path + shortcut prefs. App routes to
   *  Maintenance (if already installed) or Progress next. */
  onNext: (opts: InstallOpts) => void;
}

const STAGGER = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.06 } },
};
const ITEM = {
  hidden: { opacity: 0, y: 6 },
  show:   { opacity: 1, y: 0, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] as const } },
};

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
    onNext({ installPath, shortcuts: { desktop, startMenu } });
  };

  return (
    <div className="flex-1 flex flex-col gap-5 min-h-0">
      <Header title="Optionen" subtitle="Installationspfad und Verknüpfungen festlegen." />

      <motion.div
        variants={STAGGER}
        initial="hidden"
        animate="show"
        className="flex-1 space-y-5 overflow-y-auto painda-scroll min-h-0"
      >
        {/* Install path */}
        <motion.div variants={ITEM}>
          <Label>Installations-Verzeichnis</Label>
          <div className="mt-2 flex gap-2">
            <input
              value={installPath}
              onChange={(e) => setInstallPath(e.target.value)}
              readOnly={!config.pages.options.allowChangeInstallPath}
              spellCheck={false}
              className="flex-1 rounded-md px-3 h-9 text-[12px] font-mono text-white/85 transition-colors focus:outline-none"
              style={{
                backgroundColor: 'rgba(255,255,255,0.02)',
                border: '1px solid rgba(255,255,255,0.08)',
              }}
              onFocus={(e) => (e.currentTarget.style.borderColor = 'rgba(255,255,255,0.18)')}
              onBlur={(e) => (e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)')}
            />
            {config.pages.options.allowChangeInstallPath && (
              <Button variant="outline" size="sm" onClick={choosePath}>
                Ändern
              </Button>
            )}
          </div>
        </motion.div>

        {/* Shortcuts */}
        <motion.div variants={ITEM}>
          <Label>Verknüpfungen</Label>
          <div className="mt-2 divide-y" style={{ borderColor: 'rgba(255,255,255,0.05)' }}>
            <ToggleRow
              checked={desktop}
              onChange={setDesktop}
              label="Desktop-Verknüpfung erstellen"
            />
            <ToggleRow
              checked={startMenu}
              onChange={setStartMenu}
              label="Startmenü-Eintrag erstellen"
            />
          </div>
        </motion.div>
      </motion.div>

      <Footer onBack={onBack} onNext={handleNext} canProceed={!!installPath} nextLabel="Installieren" />
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[10.5px] uppercase tracking-[0.14em] text-white/35">
      {children}
    </div>
  );
}

/**
 * Quiet checkbox row — square box, not a pill switch. Less noise per
 * line so the install path stays the visual focus.
 */
function ToggleRow({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <label
      className="flex items-center justify-between gap-3 py-2.5 cursor-pointer select-none group"
    >
      <span className="text-[12.5px] text-white/80 tracking-tight">{label}</span>
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="relative size-4 rounded-sm transition-colors flex items-center justify-center shrink-0"
        style={{
          backgroundColor: checked ? 'var(--color-brand)' : 'transparent',
          border: '1px solid ' + (checked ? 'transparent' : 'rgba(255,255,255,0.18)'),
        }}
      >
        {checked && (
          <svg viewBox="0 0 16 16" className="size-3 text-white">
            <path d="M3 8l3 3 7-7" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>
    </label>
  );
}
