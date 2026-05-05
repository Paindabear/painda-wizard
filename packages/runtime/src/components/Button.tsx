import { forwardRef, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { cn } from '../lib/cn';

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onAnimationStart' | 'onDragStart' | 'onDragEnd' | 'onDrag' | 'children'> {
  variant?: 'primary' | 'ghost' | 'outline';
  size?: 'sm' | 'md';
  /** Magnetic hover — button drifts subtly toward the cursor. */
  magnetic?: boolean;
  children?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', magnetic = false, className, children, ...rest },
  ref,
) {
  const localRef = useRef<HTMLButtonElement>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 300, damping: 22, mass: 0.4 });
  const sy = useSpring(y, { stiffness: 300, damping: 22, mass: 0.4 });
  const tx = useTransform(sx, v => v);
  const ty = useTransform(sy, v => v);

  const onMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!magnetic) return;
    const r = localRef.current?.getBoundingClientRect();
    if (!r) return;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    x.set((e.clientX - cx) * 0.18);
    y.set((e.clientY - cy) * 0.18);
  };
  const onLeave = () => {
    x.set(0);
    y.set(0);
  };

  const sizes = size === 'sm' ? 'h-8 px-3 text-[12px]' : 'h-10 px-5 text-[13px]';

  const variants = {
    primary:
      'text-white font-medium shadow-[0_8px_24px_-8px_var(--color-brand-glow,rgba(99,102,241,0.6))] hover:brightness-110 active:brightness-95',
    ghost:
      'text-white/60 hover:text-white hover:bg-white/5',
    outline:
      'text-white/80 border border-white/15 hover:border-white/30 hover:bg-white/5',
  };

  return (
    <motion.button
      ref={(el) => {
        if (typeof ref === 'function') ref(el);
        else if (ref) ref.current = el;
        localRef.current = el;
      }}
      whileTap={{ scale: 0.97 }}
      whileHover={{ scale: variant === 'primary' ? 1.02 : 1.01 }}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      style={{ x: tx, y: ty, ...(variant === 'primary' && { backgroundColor: 'var(--color-brand)' }) }}
      className={cn(
        'no-drag relative rounded-lg inline-flex items-center justify-center gap-2 transition-colors select-none',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30',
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
