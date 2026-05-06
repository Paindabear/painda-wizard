import { Minus, X } from 'lucide-react';
import type { Step } from '../types';

const STEP_LABELS: Record<Step, string> = {
  welcome: 'Willkommen',
  license: 'Nutzungsbedingungen',
  privacy: 'Datenschutz',
  options: 'Optionen',
  maintenance: 'Wartung',
  progress: 'Installation',
  update: 'Update',
  'app-running': 'App schließen',
  finish: 'Fertig',
};

interface ChromeProps {
  appName: string;
  step: Step;
}

/**
 * Frameless titlebar. Two-tier label:
 *   "Setup"  — small, all-caps, low-contrast (the role)
 *   appName  — slightly stronger (the subject)
 *   step     — current location, mono dot separator
 *
 * Drag region covers the whole row except the two control buttons.
 * Window controls are square (no pill, no fill on hover except close).
 */
export function Chrome({ appName, step }: ChromeProps) {
  return (
    <div className="drag absolute top-0 left-0 right-0 h-9 flex items-center justify-between pl-4 pr-1.5 z-50 select-none">
      <div className="flex items-baseline gap-2 min-w-0">
        <span className="text-[10px] uppercase tracking-[0.14em] text-white/30 shrink-0">
          Setup
        </span>
        <span className="text-[11.5px] text-white/65 truncate tracking-tight">
          {appName}
        </span>
        <span className="text-white/15 shrink-0">·</span>
        <span className="text-[10.5px] uppercase tracking-[0.12em] text-white/35 shrink-0">
          {STEP_LABELS[step]}
        </span>
      </div>
      <div className="flex items-center no-drag">
        <button
          aria-label="Minimieren"
          onClick={() => window.paindaAPI.minimize()}
          className="size-7 rounded-sm flex items-center justify-center text-white/35 hover:text-white/80 hover:bg-white/[0.05] transition-colors"
        >
          <Minus size={13} strokeWidth={2} />
        </button>
        <button
          aria-label="Schließen"
          onClick={() => window.paindaAPI.cancel()}
          className="size-7 rounded-sm flex items-center justify-center text-white/35 hover:text-white hover:bg-red-500/85 transition-colors"
        >
          <X size={13} strokeWidth={2} />
        </button>
      </div>
    </div>
  );
}
