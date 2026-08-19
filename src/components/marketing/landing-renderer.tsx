/**
 * One renderer, two callers.
 *
 * `src/app/page.tsx` renders the PUBLISHED layout through this on the server.
 * The admin builder renders the DRAFT through the very same component on the
 * client, so its preview is the page rather than an impression of it — there is
 * no second implementation to drift out of step, and "it looked fine in the
 * preview" cannot become a bug report.
 *
 * That dual use is why nothing here is server-only: no data fetching, no
 * `next/headers`, no secrets. It takes a layout and returns markup.
 *
 * The page's outer chrome — `<HomeGate>`, `<Reveal>` and the `<main>` wrapper —
 * deliberately stays in the page. Those are properties of the route (redirect
 * signed-in members, drive the scroll animation), not of any block, and putting
 * them here would run them inside the admin preview too.
 */

import { Fragment } from "react";
import {
  CinematicHero,
  EditorialBand,
  NetworkFlow,
  OwnerNeeds,
} from "@/components/marketing/cinematic-sections";
import { DistrictMarquee } from "@/components/marketing/district-marquee";
import { FeatureBlock, StatStrip, featureSectionFrom } from "@/components/marketing/landing-sections";
import { WhyUnikbiz } from "@/components/marketing/why-unikbiz";
import { DealFlow, PricingTeaser, TrustLadder } from "@/components/marketing/conversion-sections";
import {
  ClosingCta,
  FooterNav,
  MobileShowcase,
  SupportTrio,
} from "@/components/marketing/landing-blocks";
import { blockRuns, visibleBlocks, type LandingBlock, type LandingLayout } from "@/lib/landing";

export function renderBlock(block: LandingBlock, index: number, siteName: string) {
  switch (block.type) {
    case "hero":
      return <CinematicHero key={block.id} c={block.content} />;
    case "why":
      return <WhyUnikbiz key={block.id} c={block.content} />;
    case "dealFlow":
      return <DealFlow key={block.id} c={block.content} />;
    case "trustLadder":
      return <TrustLadder key={block.id} c={block.content} />;
    case "networkFlow":
      return <NetworkFlow key={block.id} c={block.content} />;
    case "districts":
      return <DistrictMarquee key={block.id} />;
    case "stats":
      return <StatStrip key={block.id} c={block.content} />;
    case "editorial":
      return <EditorialBand key={block.id} c={block.content} />;
    case "ownerNeeds":
      return <OwnerNeeds key={block.id} c={block.content} />;
    case "feature":
      return (
        <FeatureBlock key={block.id} s={featureSectionFrom(block.content)} index={index} />
      );
    case "supportTrio":
      return <SupportTrio key={block.id} c={block.content} />;
    case "mobile":
      return <MobileShowcase key={block.id} c={block.content} />;
    case "pricingTeaser":
      return <PricingTeaser key={block.id} c={block.content} />;
    case "closing":
      return <ClosingCta key={block.id} c={block.content} />;
    case "footerNav":
      return <FooterNav key={block.id} c={block.content} siteName={siteName} />;
  }
}

/**
 * Optionally wrap each block on its way into the page.
 *
 * This exists for the admin canvas, which needs somewhere to hang a hit target,
 * a selection outline and a drag handle over each section. It is a render prop
 * rather than an `editing` flag so that the PUBLIC PATH IS UNCHANGED BY
 * CONSTRUCTION: with no `wrap` passed the default is identity, and the DOM the
 * homepage emits is exactly what it emitted before the canvas existed. An
 * `if (editing)` branch inside this component would have put admin-only markup
 * one typo away from the page whose whole job is to rank.
 */
export type BlockWrapper = (
  block: LandingBlock,
  node: React.ReactNode,
  position: number,
) => React.ReactNode;

export function LandingRenderer({
  layout,
  siteName,
  wrap,
}: {
  layout: LandingLayout;
  siteName: string;
  wrap?: BlockWrapper;
}) {
  const blocks = visibleBlocks(layout);

  // Feature sections carry a visible "01, 02, 03" index, counted across the
  // feature blocks alone — a numbering that skipped to 05 because a stat strip
  // sat between two of them would look like a missing section. Counted over the
  // whole page in order, so it survives reordering.
  let featureIndex = 0;
  // Position in the LAYOUT's block list, not in the visible list — the canvas
  // reorders against the stored array, which still contains hidden blocks, so a
  // visible-only index would move the wrong one.
  const positionOf = new Map(layout.blocks.map((b, i) => [b.id, i]));
  const render = (b: LandingBlock) => {
    const node = renderBlock(b, b.type === "feature" ? featureIndex++ : 0, siteName);
    return wrap ? wrap(b, node, positionOf.get(b.id) ?? 0) : node;
  };

  // One <main> around the lot. Two would be an accessibility error, and closing
  // and reopening it around each full-bleed section is exactly what produced
  // two. It carries no width of its own; the column class sits on each centred
  // run, which is also where `overflow-x-clip` has to be — clipping the whole
  // page would create a containing block the full-bleed sections do not expect.
  return (
    <main>
      {blockRuns(blocks).map((run, i) =>
        run.bleed ? (
          // A Fragment, not a wrapper with `display: contents` — a full-bleed
          // run needs no element at all, and the one that is not emitted cannot
          // interfere with the accessibility tree or the 3D scroll.
          <Fragment key={i}>{run.items.map(render)}</Fragment>
        ) : (
          <div
            key={i}
            className="mx-auto w-full max-w-6xl overflow-x-clip px-4 sm:px-6"
          >
            {run.items.map(render)}
          </div>
        ),
      )}
    </main>
  );
}
