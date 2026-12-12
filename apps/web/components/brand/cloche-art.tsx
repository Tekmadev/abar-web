import { cn } from '@/lib/cn';

/** The three steam curls, each with the delay that staggers its animation. */
const STEAM = [
  { d: 'M92 50 c-9 -8 9 -14 0 -22 c-9 -8 9 -14 0 -22', delay: '0s' },
  { d: 'M120 44 c-9 -8 9 -14 0 -22 c-9 -8 9 -14 0 -22', delay: '1.2s' },
  { d: 'M148 50 c-9 -8 9 -14 0 -22 c-9 -8 9 -14 0 -22', delay: '2.4s' },
] as const;

/**
 * Spot illustration for the opening-soon page: a covered dish on a plate with steam rising.
 * Decorative only. Colors are theme tokens; the steam rests still when motion is reduced.
 */
export function ClocheArt({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 240 190"
      aria-hidden="true"
      focusable="false"
      className={cn('h-auto overflow-visible', className)}
    >
      {STEAM.map(({ d, delay }) => (
        <path
          key={d}
          d={d}
          fill="none"
          strokeWidth="6"
          strokeLinecap="round"
          className="stroke-brand opacity-40 [transform-box:fill-box] motion-safe:animate-steam"
          style={{ animationDelay: delay }}
        />
      ))}
      <ellipse cx="120" cy="178" rx="84" ry="7" className="fill-sunken" />
      <path d="M40 150 A80 80 0 0 1 200 150 Z" className="fill-brand" />
      <path
        d="M64 132 A58 58 0 0 1 96 88"
        fill="none"
        strokeWidth="7"
        strokeLinecap="round"
        className="stroke-on-brand opacity-30"
      />
      <rect x="114" y="62" width="12" height="10" rx="3" className="fill-brand" />
      <circle cx="120" cy="60" r="10" className="fill-brand" />
      <rect
        x="18"
        y="148"
        width="204"
        height="14"
        rx="7"
        className="fill-surface stroke-line"
        strokeWidth="2"
      />
      <rect x="70" y="162" width="100" height="8" rx="4" className="fill-line" />
    </svg>
  );
}
