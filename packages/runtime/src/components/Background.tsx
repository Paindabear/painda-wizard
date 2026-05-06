interface BackgroundProps {
  theme: 'light' | 'dark' | 'auto';
}

/**
 * Quiet, flat background. The 2023-era "animated mesh-gradient blobs"
 * aesthetic was replaced with a single deep neutral and a fine grain
 * texture so the wizard reads as a serious tool, not a screensaver.
 *
 * The brand color is intentionally reserved for the active CTA + the
 * progress ring — using it in the background dilutes the brand and
 * adds visual noise.
 */
export function Background({}: BackgroundProps) {
  return (
    <div className="absolute inset-0 -z-10 overflow-hidden pointer-events-none">
      {/* Base — deep neutral, slightly warmer than pure black so it
          doesn't look like a power-saving display. */}
      <div className="absolute inset-0" style={{ background: '#0a0a0c' }} />

      {/* Hairline top accent — single 1 px line, brand-tinted, very low
          opacity. Acts as a subtle frame without a visible border. */}
      <div
        className="absolute inset-x-0 top-0 h-px opacity-30"
        style={{ background: 'linear-gradient(90deg, transparent, var(--color-brand), transparent)' }}
      />

      {/* Grain — SVG fractal noise as a data URI. ~3 KB inline, no HTTP,
          works offline. Kept very faint (4 %) so it reads as paper-like
          texture at full-screen, not noisy at thumbnail scale. */}
      <div
        className="absolute inset-0 mix-blend-overlay opacity-[0.04]"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0'/></filter><rect width='180' height='180' filter='url(%23n)'/></svg>\")",
          backgroundSize: '180px 180px',
        }}
      />
    </div>
  );
}
