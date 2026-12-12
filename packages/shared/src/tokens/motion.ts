/**
 * Motion (design brief section 5.7). Motion explains, confirms or celebrates; it never blocks.
 * Always respect "Reduce Motion": swap movement for a short fade or nothing.
 */
export const motion = {
  /** Durations in ms. */
  duration: {
    fast: 120,
    base: 220,
    slow: 380,
    celebrateMin: 1200,
    celebrateMax: 1800,
  },
  /** Cubic-bezier control points [x1, y1, x2, y2]. */
  easing: {
    /** Entrances (ease-out). */
    enter: [0, 0, 0.2, 1],
    /** Exits (ease-in). */
    exit: [0.4, 0, 1, 1],
    /** Moves between two places (ease-in-out). */
    move: [0.4, 0, 0.2, 1],
  },
  /** Gentle spring for rewards and the cart bar. */
  spring: {
    damping: 18,
    stiffness: 180,
    mass: 1,
  },
} as const;

export type DurationToken = keyof typeof motion.duration;
export type EasingToken = keyof typeof motion.easing;
