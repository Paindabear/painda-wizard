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
  finish: 'Fertig',
};

interface ChromeProps {
  appName: string;
  step: Step;
}

export function Chrome({ appName, step }: ChromeProps) {
  return (
    <div className="drag absolute top-0 left-0 right-0 h-10 flex items-center justify-between px-4 z-50 select-none">
      <span className="text-[11px] tracking-wide text-white/40 uppercase">
        {appName} · Setup · {STEP_LABELS[step]}
      </span>
      <div className="flex items-center gap-1 no-drag">
        <button
          aria-label="Minimieren"
          onClick={() => window.paindaAPI.minimize()}
          className="size-7 rounded-md flex items-center justify-center text-white/40 hover:text-white/80 hover:bg-white/5 transition-colors"
        >
          <Minus size={14} strokeWidth={2.5} />
        </button>
        <button
          aria-label="Schließen"
          onClick={() => window.paindaAPI.cancel()}
          className="size-7 rounded-md flex items-center justify-center text-white/40 hover:text-white hover:bg-red-500/80 transition-colors"
        >
          <X size={14} strokeWidth={2.5} />
        </button>
      </div>
    </div>
  );
}
