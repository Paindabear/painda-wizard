import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import type { InstallResult, RuntimeConfig, Step } from './types';

export interface InstallOpts {
  installPath: string;
  shortcuts: { desktop: boolean; startMenu: boolean };
}
import { Background } from './components/Background';
import { Chrome } from './components/Chrome';
import { StepIndicator } from './components/StepIndicator';
import { WelcomePage } from './pages/Welcome';
import { LicensePage } from './pages/License';
import { PrivacyPage } from './pages/Privacy';
import { OptionsPage } from './pages/Options';
import { MaintenancePage } from './pages/Maintenance';
import { ProgressPage } from './pages/Progress';
import { UpdatePage } from './pages/Update';
import { FinishPage } from './pages/Finish';

export function App() {
  const [config, setConfig] = useState<RuntimeConfig | null>(null);
  const [step, setStep] = useState<Step>('welcome');
  const [history, setHistory] = useState<Step[]>([]);
  // Resolved install path (set by OptionsPage, used by MaintenancePage + ProgressPage)
  const [installPath, setInstallPath] = useState<string>('');
  // Full install options (path + shortcuts) — held in App so a stale
  // sessionStorage entry from a previous run can never leak into a
  // fresh install. Set by OptionsPage, consumed by ProgressPage.
  const [installOpts, setInstallOpts] = useState<InstallOpts | null>(null);
  // Result of the install, populated by Progress/Update pages and
  // displayed by Finish. Same anti-leak rationale as installOpts.
  const [installResult, setInstallResult] = useState<InstallResult | null>(null);

  useEffect(() => {
    window.paindaAPI.getConfig().then(setConfig).catch(console.error);
  }, []);

  // Detect update mode on mount — if the installer was launched with --painda-update,
  // skip all wizard pages and jump straight to the update progress screen.
  useEffect(() => {
    window.paindaAPI.getLaunchMode().then(({ mode, updatePath }) => {
      if (mode === 'update') {
        setInstallPath(updatePath ?? '');
        setStep('update');
      }
    }).catch(console.error);
  }, []);

  // Inject brand color + font as CSS variables so the entire app reacts.
  useEffect(() => {
    if (!config) return;
    const root = document.documentElement;
    root.style.setProperty('--color-brand', config.branding.primaryColor);
    if (config.branding.accentColor) {
      root.style.setProperty('--color-accent', config.branding.accentColor);
    }
    if (config.branding.fontFamily) {
      root.style.setProperty('--painda-font', config.branding.fontFamily);
    }

    // Apply theme: 'auto' follows the OS preference and re-applies on
    // change so the user can flip light/dark while the wizard is open.
    const apply = () => {
      const t = config.branding.theme;
      const isDark = t === 'dark' ||
        (t === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      root.classList.toggle('dark', isDark);
    };
    apply();
    if (config.branding.theme === 'auto') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [config]);

  const steps: Step[] = useMemo(() => {
    if (!config) return ['welcome'];
    const list: Step[] = ['welcome'];
    if (config.pages.license?.enabled) list.push('license');
    if (config.pages.privacy?.enabled) list.push('privacy');
    if (config.pages.options.enabled) list.push('options');
    list.push('progress', 'finish');
    return list;
  }, [config]);

  const goNext = () => {
    setHistory(h => [...h, step]);
    const i = steps.indexOf(step);
    if (i >= 0 && i < steps.length - 1) setStep(steps[i + 1]!);
  };
  const goBack = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1]!;
    setHistory(h => h.slice(0, -1));
    setStep(prev);
  };
  const goTo = (s: Step) => {
    setHistory(h => [...h, step]);
    setStep(s);
  };

  // Called by OptionsPage when user confirms install path + shortcuts.
  // Check if already installed → route to Maintenance or Progress.
  async function handleOptionsNext(opts: InstallOpts) {
    setInstallPath(opts.installPath);
    setInstallOpts(opts);
    const result = await window.paindaAPI.checkInstalled(opts.installPath);
    if (result.installed) {
      goTo('maintenance');
    } else {
      goNext();
    }
  }

  if (!config) {
    return (
      <div className="h-full w-full flex items-center justify-center">
        <motion.div
          className="size-10 rounded-full border-2 border-white/10 border-t-white/60"
          animate={{ rotate: 360 }}
          transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }}
        />
      </div>
    );
  }

  return (
    <MotionConfig transition={{ type: 'spring', stiffness: 280, damping: 32, mass: 0.8 }}>
      <Background theme={config.branding.theme} />
      <Chrome appName={config.app.name} step={step} />

      <main className="absolute inset-0 pt-10 px-10 pb-6 flex flex-col">
        {step !== 'update' && <StepIndicator steps={steps} current={step} />}

        <div className="relative flex-1 mt-6 overflow-hidden">
          <AnimatePresence mode="wait" initial={false}>
            {step === 'welcome' && (
              <PageShell key="welcome">
                <WelcomePage config={config} onNext={goNext} />
              </PageShell>
            )}
            {step === 'license' && (
              <PageShell key="license">
                <LicensePage config={config} onBack={goBack} onNext={goNext} />
              </PageShell>
            )}
            {step === 'privacy' && (
              <PageShell key="privacy">
                <PrivacyPage config={config} onBack={goBack} onNext={goNext} />
              </PageShell>
            )}
            {step === 'options' && (
              <PageShell key="options">
                <OptionsPage config={config} onBack={goBack} onNext={handleOptionsNext} />
              </PageShell>
            )}
            {step === 'maintenance' && (
              <PageShell key="maintenance">
                <MaintenancePage
                  config={config}
                  installPath={installPath}
                  onReinstall={() => goTo('progress')}
                  onDone={() => goTo('finish')}
                />
              </PageShell>
            )}
            {step === 'progress' && (
              <PageShell key="progress">
                <ProgressPage
                  config={config}
                  installPath={installPath}
                  installOpts={installOpts}
                  onResult={setInstallResult}
                  onDone={() => goTo('finish')}
                />
              </PageShell>
            )}
            {step === 'update' && (
              <PageShell key="update">
                <UpdatePage
                  config={config}
                  installPath={installPath}
                  onResult={setInstallResult}
                  onDone={() => goTo('finish')}
                />
              </PageShell>
            )}
            {step === 'finish' && (
              <PageShell key="finish">
                <FinishPage config={config} result={installResult} />
              </PageShell>
            )}
          </AnimatePresence>
        </div>
      </main>
    </MotionConfig>
  );
}

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, x: 24, filter: 'blur(8px)' }}
      animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
      exit={{ opacity: 0, x: -24, filter: 'blur(8px)' }}
      className="absolute inset-0 flex flex-col"
    >
      {children}
    </motion.div>
  );
}
