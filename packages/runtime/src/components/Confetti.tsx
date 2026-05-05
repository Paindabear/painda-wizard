import { useMemo } from 'react';
import { motion } from 'framer-motion';

/**
 * Lightweight confetti burst rendered with motion divs — 60 small
 * coloured rectangles fired from the centre with random angle/distance.
 * No canvas, no library, no perf cost.
 */
export function Confetti({ count = 60 }: { count?: number }) {
  const pieces = useMemo(() => {
    return Array.from({ length: count }).map((_, i) => {
      const angle = (Math.random() * 2 - 1) * Math.PI;
      const distance = 220 + Math.random() * 180;
      const dx = Math.cos(angle) * distance;
      const dy = Math.sin(angle) * distance - 60;
      const rotation = (Math.random() * 720 - 360);
      const colors = ['#4f46e5', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#a855f7'];
      const color = colors[i % colors.length];
      const w = 6 + Math.random() * 6;
      const h = 8 + Math.random() * 10;
      const delay = Math.random() * 0.15;
      return { dx, dy, rotation, color, w, h, delay };
    });
  }, [count]);

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden">
      <div className="absolute top-1/2 left-1/2">
        {pieces.map((p, i) => (
          <motion.div
            key={i}
            initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }}
            animate={{ x: p.dx, y: p.dy, opacity: 0, rotate: p.rotation }}
            transition={{ duration: 1.6, delay: p.delay, ease: [0.16, 1, 0.3, 1] }}
            style={{
              position: 'absolute',
              width: p.w,
              height: p.h,
              backgroundColor: p.color,
              borderRadius: 1,
              left: -p.w / 2,
              top: -p.h / 2,
            }}
          />
        ))}
      </div>
    </div>
  );
}
