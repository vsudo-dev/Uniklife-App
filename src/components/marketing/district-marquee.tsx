/**
 * The districts, moving.
 *
 * A graphic and a fact at the same time. The argument this page makes is that
 * the network is organised by district rather than by nothing in particular, so
 * the strongest ornament available is the district list itself — a reader from
 * Nizamabad or Kakinada watches their own place go past, which no abstract
 * pattern could do.
 *
 * The list is duplicated inline and the track is translated by exactly -50%,
 * so the loop closes on itself with no visible seam. `aria-hidden` on the
 * second copy: it is the same words twice, and a screen reader should hear
 * them once.
 *
 * Server component. It pauses on hover, and holds still entirely under
 * prefers-reduced-motion.
 */

import { MapPin } from "@/components/ui/icons";

const DISTRICTS = [
  "Hyderabad", "Visakhapatnam", "Warangal", "Vijayawada", "Karimnagar",
  "Guntur", "Nizamabad", "Kakinada", "Khammam", "Rajahmundry",
  "Tirupati", "Nellore", "Anakapalli", "Kurnool", "Ramagundam",
  "Mahbubnagar", "Suryapet", "Eluru", "Ongole", "Adilabad",
];

function Track({ hidden }: { hidden?: boolean }) {
  return (
    <span className="flex shrink-0 items-center" aria-hidden={hidden || undefined}>
      <span className="lp-marquee-label"><MapPin /> Local business communities</span>
      {DISTRICTS.map((d) => (
        <span key={d} className="flex items-center">
          <span className="px-4 text-[13px] font-semibold whitespace-nowrap text-ink-2">
            {d}
          </span>
          <span className="size-1 rounded-full bg-market/60" aria-hidden />
        </span>
      ))}
    </span>
  );
}

export function DistrictMarquee() {
  return (
    <section
      className="lp-marquee-mask overflow-hidden border-y border-line bg-card-2/40 py-3"
      aria-label="Districts with active communities"
    >
      <div className="lp-marquee">
        <Track />
        <Track hidden />
      </div>
    </section>
  );
}
