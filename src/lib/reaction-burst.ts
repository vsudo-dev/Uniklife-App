/**
 * Particle-burst geometry for the reaction button.
 *
 * Kept as data rather than baked into either platform's component, because web
 * animates it with CSS custom properties and mobile animates it with Reanimated —
 * two renderers, one formula. If the spray only lived in the web CSS the two would
 * drift the first time either was touched.
 *
 * Every value is re-randomised per press, which is the point: a fixed spray reads
 * as a canned asset after two taps.
 */

/** Base throw distance in px. Mobile scales this by its own icon size. */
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
 * The ring keeps the burst balanced (random angles clump and leave gaps), while
 * the per-particle jitter on angle, magnitude, duration, delay and size stops it
 * looking mechanical.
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

/**
 * Write a seeded particle onto a DOM node as CSS custom properties.
 *
 * Web only — the burst keyframes read these. Mobile has no CSS variables and
 * drives the same numbers through Reanimated shared values instead.
 */
export function applyBurstToElement(el: HTMLElement, p: BurstParticle): void {
  const s = el.style;
  s.setProperty("--px", `${p.dx}px`);
  s.setProperty("--py", `${p.dy}px`);
  s.setProperty("--pdur", `calc(var(--ub-react-particle-dur) * ${p.durScale})`);
  s.setProperty("--pdelay", `${p.delay}ms`);
  s.setProperty("--p-end-scale", String(p.endScale));
  s.setProperty("--psize", String(p.sizeScale));
}
