import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, ExternalLink, Rocket } from 'lucide-react';
import { Button } from '../components/Button';
import { Confetti } from '../components/Confetti';
import type { InstallResult, RuntimeConfig } from '../types';

interface Props {
  config: RuntimeConfig;
}

export function FinishPage({ config }: Props) {
  const [launch, setLaunch] = useState(config.pages.finish.runApp);
  const [result, setResult] = useState<InstallResult | null>(null);

  useEffect(() => {
    const raw = sessionStorage.getItem('painda:install-result');
    if (raw) setResult(JSON.parse(raw));
  }, []);

  const handleClose = async () => {
    if (launch && result?.exePath) {
      await window.paindaAPI.launchApp(result.exePath);
    }
    await window.paindaAPI.close();
  };

  return (
    <div className="flex-1 flex flex-col">
      <Confetti />

      <motion.div
        initial="hidden"
        animate="show"
        variants={{ hidden: {}, show: { transition: { staggerChildren: 0.08 } } }}
        className="flex-1 flex flex-col items-center justify-center text-center px-6"
      >
        {/* Big check */}
        <motion.div
          variants={{
            hidden: { scale: 0, rotate: -45, opacity: 0 },
            show: { scale: 1, rotate: 0, opacity: 1, transition: { type: 'spring', stiffness: 220, damping: 16 } },
          }}
          className="relative mb-6"
        >
          <motion.div
            className="absolute inset-0 rounded-full blur-2xl"
            style={{ background: 'var(--color-brand)' }}
            animate={{ scale: [1, 1.3, 1], opacity: [0.4, 0.7, 0.4] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          />
          <div
            className="relative size-20 rounded-full flex items-center justify-center text-white shadow-2xl"
            style={{ backgroundColor: 'var(--color-brand)' }}
          >
            <Check size={36} strokeWidth={3} />
          </div>
        </motion.div>

        <motion.h2
          variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
          className="text-2xl font-semibold tracking-tight"
        >
          Fertig — viel Spaß!
        </motion.h2>
        <motion.p
          variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
          className="mt-2 text-[13px] text-white/60 max-w-md"
        >
          {config.app.name} {config.app.version} wurde erfolgreich installiert.
        </motion.p>

        {/* Optional links */}
        {config.pages.finish.links && config.pages.finish.links.length > 0 && (
          <motion.div
            variants={{ hidden: { opacity: 0 }, show: { opacity: 1 } }}
            className="mt-6 flex flex-wrap justify-center gap-2"
          >
            {config.pages.finish.links.map((link, i) => (
              <button
                key={i}
                onClick={() => window.paindaAPI.openUrl(link.url)}
                className="px-3 py-1.5 rounded-md text-[12px] text-white/70 hover:text-white border border-white/10 hover:border-white/20 transition-colors inline-flex items-center gap-1.5"
              >
                {link.label}
                <ExternalLink size={11} />
              </button>
            ))}
          </motion.div>
        )}

        {config.pages.finish.runApp && (
          <motion.label
            variants={{ hidden: { opacity: 0 }, show: { opacity: 1 } }}
            className="mt-8 inline-flex items-center gap-2 text-[12.5px] text-white/70 cursor-pointer select-none"
          >
            <input
              type="checkbox"
              checked={launch}
              onChange={(e) => setLaunch(e.target.checked)}
              className="sr-only peer"
            />
            <span
              className="relative size-4 rounded border border-white/20 transition-colors flex items-center justify-center"
              style={{ backgroundColor: launch ? 'var(--color-brand)' : 'transparent' }}
            >
              {launch && <Check size={11} className="text-white" strokeWidth={3} />}
            </span>
            {config.app.name} jetzt starten
          </motion.label>
        )}
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.4 }}
        className="flex justify-end pt-4"
      >
        <Button magnetic onClick={handleClose}>
          {launch ? <><Rocket size={14} /> Starten</> : 'Schließen'}
        </Button>
      </motion.div>
    </div>
  );
}
