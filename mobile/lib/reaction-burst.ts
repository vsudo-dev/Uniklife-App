/**
 * Particle-burst geometry for the reaction button.
 *
 * Deliberately duplicated from frontend/src/lib/reaction-burst.ts rather than shared: the
 * two apps have no common module boundary, and the alternative — reaching into
 * ../src from the Expo bundler — pulls Next-only code into the RN graph.
 *
 * Keep the numbers in step with the web copy. Everything here is pure arithmetic
 * with no platform API, so a drift between the two is always a mistake, never a
 * platform difference. The DOM writer in the web copy has no equivalent here:
 * mobile feeds these values to Reanimated shared values instead of CSS variables.
 */

/** Base throw distance in px. */
export const BURST_DISTANCE = 20;
export const BURST_COUNT = 8;

export type BurstParticle = {
  /** Offset from centre, px. */
  dx: number;
  dy: number;
  /** Multiplier on the base duration. */
  durScale: number;
  /** Stagger, ms. */
  delay: number;
  /** Scale it shrinks to as it fades. */
  endScale: number;
  /** Multiplier on the base dot size. */
  sizeScale: number;
};

/**
 * Eight dots on an even ring, each jittered.
 *
 * The ring keeps the burst balanced — fully random angles clump and leave visible
 * gaps — while per-particle jitter on angle, magnitude, duration, delay and size
 * stops it reading as a canned asset after two taps.
 */
export function seedBurst(
  count = BURST_COUNT,
  distance = BURST_DISTANCE,
): BurstParticle[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (360 / count) * i + (Math.random() * 2 - 1) * 16;
    const mag = distance * (0.68 + Math.random() * 0.5);
    const rad = (angle * Math.PI) / 180;
    return {
      dx: Number((Math.cos(rad) * mag).toFixed(2)),
      dy: Number((Math.sin(rad) * mag).toFixed(2)),
      durScale: Number((0.78 + Math.random() * 0.44).toFixed(3)),
      delay: Math.round(Math.random() * 70),
      endScale: Number((0.35 + Math.random() * 0.4).toFixed(2)),
      sizeScale: Number((0.6 + Math.random() * 0.8).toFixed(2)),
    };
  });
}
