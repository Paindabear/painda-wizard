import { motion } from 'framer-motion';
import type { Step } from '../types';

interface StepIndicatorProps {
  steps: Step[];
  current: Step;
}

export function StepIndicator({ steps, current }: StepIndicatorProps) {
  const idx = steps.indexOf(current);
  return (
    <div className="flex items-center gap-1.5 mt-2">
      {steps.map((s, i) => {
        const isPast = i < idx;
        const isActive = i === idx;
        return (
          <div key={s} className="flex-1 h-1 rounded-full bg-white/8 overflow-hidden">
            <motion.div
              className="h-full rounded-full"
              style={{ background: 'var(--color-brand)' }}
              initial={false}
              animate={{
                width: isPast ? '100%' : isActive ? '60%' : '0%',
                opacity: isActive ? [0.7, 1, 0.7] : 1,
              }}
              transition={{
                width: { type: 'spring', stiffness: 200, damping: 30 },
                opacity: isActive ? { duration: 1.6, repeat: Infinity, ease: 'easeInOut' } : { duration: 0 },
              }}
            />
          </div>
        );
      })}
    </div>
  );
}
