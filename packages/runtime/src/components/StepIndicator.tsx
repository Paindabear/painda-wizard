import { motion } from 'framer-motion';
import type { Step } from '../types';

interface StepIndicatorProps {
  steps: Step[];
  current: Step;
}

/**
 * Hairline progress strip — one tile per step, the active tile fills
 * deterministically. Replaces the previous pulsing-ribbon design which
 * read as restless.
 */
export function StepIndicator({ steps, current }: StepIndicatorProps) {
  const idx = steps.indexOf(current);
  return (
    <div className="flex items-center gap-px mt-2">
      {steps.map((s, i) => {
        const isPast = i < idx;
        const isActive = i === idx;
        const fill = isPast ? 1 : isActive ? 0.5 : 0;
        return (
          <div
            key={s}
            className="flex-1 h-px overflow-hidden"
            style={{ backgroundColor: 'rgba(255,255,255,0.08)' }}
          >
            <motion.div
              className="h-full"
              style={{ background: 'var(--color-brand)' }}
              initial={false}
              animate={{ width: `${fill * 100}%` }}
              transition={{ type: 'spring', stiffness: 240, damping: 32 }}
            />
          </div>
        );
      })}
    </div>
  );
}
