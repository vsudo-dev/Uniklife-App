"use client";

/**
 * The fallback half of the scroll animation.
 *
 * Where the browser supports `animation-timeline: view()` the CSS drives
 * everything off scroll position and this does nothing that matters. Where it
 * does not — Safari and Firefox at time of writing — this adds `.is-in` once
 * as each element arrives, and the same keyframes play as a plain animation.
 *
 * One observer for the whole page rather than one per element, and each
 * element is unobserved the moment it fires: these animations play once, so
 * anything still being watched afterwards is pure cost.
 *
 * Nothing here gates content. Every word on the landing page is in the
 * server-rendered HTML and visible without JavaScript — the animation only
 * decides how it arrives. That is not a detail: the whole reason this page
 * exists is that Googlebot could not see a homepage, and "content that appears
 * after a client-side observer fires" would be the same mistake wearing a
 * different hat.
 */

import { useEffect } from "react";

export function Reveal() {
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;

    /* If the browser drives these off the scroll timeline, the class is
       redundant — leave it alone rather than fighting the CSS. */
    const scrollDriven =
      typeof CSS !== "undefined" &&
      CSS.supports?.("animation-timeline: view()");
    if (scrollDriven) return;

    const targets = document.querySelectorAll<HTMLElement>(".lp-rise, .lp-tilt");
    if (!targets.length) return;

    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add("is-in");
          obs.unobserve(e.target);
        }
      },
      /* Fires a little before the element is fully on screen, so the motion is
         underway by the time it is being looked at. */
      { rootMargin: "0px 0px -12% 0px", threshold: 0.08 },
    );

    for (const t of targets) obs.observe(t);
    return () => obs.disconnect();
  }, []);

  return null;
}
