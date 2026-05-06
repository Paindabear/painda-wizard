import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { cn } from '../lib/cn';

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onAnimationStart' | 'onDragStart' | 'onDragEnd' | 'onDrag' | 'children'> {
  variant?: 'primary' | 'ghost' | 'outline' | 'danger';
  size?: 'sm' | 'md';
  /**
   * Deprecated. The "magnetic hover" effect was removed in the 2026
   * design pass — it read as fidgety, not refined. Prop kept for source
   * compat so callers don't break.
   */
  magnetic?: boolean;
  children?: ReactNode;
}

/**
 * Restrained, square-shouldered control. No glow, no scale-on-hover,
 * no cursor-tracking. State is communicated through colour and a 1 px
 * stroke, not motion. Press feedback is a 60 ms scale dip — that's it.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', className, children, ...rest },
  ref,
) {
  const sizes = size === 'sm' ? 'h-8 px-3 text-[12px]' : 'h-9 px-4 text-[12.5px]';

  // Variants are deliberately quiet. Brand colour appears only on the
  // primary CTA; everything else uses the neutral scale so the eye
  // knows where to look.
  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'text-white font-medium border border-transparent ' +
      // Brand background lives in inline style so it picks up --color-brand.
      'hover:brightness-[1.08] active:brightness-95',
    ghost:
      'text-white/55 hover:text-white border border-transparent hover:bg-white/[0.04]',
    outline:
      'text-white/80 border border-white/10 hover:border-white/20 hover:bg-white/[0.03]',
    danger:
      'text-red-200 border border-red-500/25 hover:border-red-500/45 hover:bg-red-500/[0.08]',
  };

  return (
    <motion.button
      ref={ref as React.Ref<HTMLButtonElement>}
      whileTap={{ scale: 0.98 }}
      transition={{ type: 'spring', stiffness: 600, damping: 30 }}
      style={variant === 'primary' ? { backgroundColor: 'var(--color-brand)' } : undefined}
      className={cn(
        'no-drag relative inline-flex items-center justify-center gap-1.5 rounded-md',
        'transition-colors select-none tracking-tight',
        'focus:outline-none focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0a0c]',
        'disabled:opacity-40 disabled:pointer-events-none',
        sizes,
        variants[variant],
        className,
      )}
      {...(rest as React.ComponentProps<typeof motion.button>)}
    >
      {children}
    </motion.button>
  );
});
