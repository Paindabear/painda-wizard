import { motion } from 'framer-motion';

interface BackgroundProps {
  theme: 'light' | 'dark' | 'auto';
}

/**
 * Animated mesh-gradient background. Three large blurred blobs move
 * slowly in opposite directions; pure CSS, no canvas, no perf cost.
 *
 * Uses the brand color via the --color-brand CSS variable, so it
 * follows the consumer's branding automatically.
 */
export function Background({}: BackgroundProps) {
  return (
    <div className="absolute inset-0 -z-10 overflow-hidden pointer-events-none">
      {/* Base */}
      <div className="absolute inset-0 bg-neutral-950" />

      {/* Subtle grid texture */}
      <div
        className="absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px),' +
            'linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)',
          backgroundSize: '32px 32px',
        }}
      />

      {/* Animated blobs */}
      <motion.div
        className="absolute -top-40 -left-40 w-[520px] h-[520px] rounded-full blur-[120px] opacity-40"
        style={{ backgroundColor: 'var(--color-brand)' }}
        animate={{
          x: [0, 60, -30, 0],
          y: [0, -40, 50, 0],
          scale: [1, 1.15, 0.95, 1],
        }}
        transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className="absolute top-1/2 -right-40 w-[460px] h-[460px] rounded-full blur-[120px] opacity-30"
        style={{ backgroundColor: 'var(--color-accent, #8b5cf6)' }}
        animate={{
          x: [0, -50, 30, 0],
          y: [0, 60, -30, 0],
          scale: [1, 0.9, 1.1, 1],
        }}
        transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className="absolute -bottom-40 left-1/3 w-[400px] h-[400px] rounded-full blur-[120px] opacity-25"
        style={{ backgroundColor: '#ec4899' }}
        animate={{
          x: [0, 40, -50, 0],
          y: [0, -30, 40, 0],
          scale: [1, 1.1, 0.95, 1],
        }}
        transition={{ duration: 26, repeat: Infinity, ease: 'easeInOut' }}
      />

      {/* Vignette */}
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/30" />

      {/* Top-down glass shimmer */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 100% 60% at 50% 0%, rgba(255,255,255,0.06), transparent 60%)',
        }}
      />
    </div>
  );
}
