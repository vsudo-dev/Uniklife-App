"use client";

import { useEffect, useRef } from "react";

/* A faint, drifting watermark with the viewer's own email, drawn over secure
   lesson video. It is a deterrent: a leaked recording points back to the account
   that made it. It cannot be unbreakable in a browser — someone with developer
   tools can always delete a DOM node — so it defends itself in the ways the page
   can:
     • it is created and styled imperatively, with !important inline styles, so a
       stray stylesheet can't hide it;
     • if it is removed, hidden or restyled, a MutationObserver (plus a 2 s
       sweep) puts it straight back;
     • it moves every 20 s so it can't be cropped out of one fixed corner.
   It sits INSIDE the player element, so it stays visible in fullscreen. */

const STYLE: Record<string, string> = {
  position: "absolute",
  "z-index": "2147483000",
  "pointer-events": "none",
  "user-select": "none",
  "-webkit-user-select": "none",
  "font-family": "system-ui, -apple-system, Segoe UI, sans-serif",
  "font-size": "13px",
  "font-weight": "600",
  "white-space": "nowrap",
  color: "#ffffff",
  "text-shadow": "0 0 3px rgba(0,0,0,.9)",
  opacity: "0.15",
  visibility: "visible",
  display: "block",
  transition: "top 1.2s ease, left 1.2s ease",
};

export function SecureWatermark({ text }: { text: string }) {
  const hostRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const host = hostRef.current?.parentElement; // the hidden placeholder only locates the player element
    if (!host || !text) return;

    let mark: HTMLDivElement | null = null;
    let obs: MutationObserver | null = null;
    const watch = (el: HTMLElement) =>
      obs?.observe(el, { attributes: true, childList: true, characterData: true, subtree: true });
    let top = 12;
    let left = 12;
    let dead = false;

    const apply = (el: HTMLElement) => {
      for (const [k, v] of Object.entries(STYLE)) el.style.setProperty(k, v, "important");
      el.style.setProperty("top", `${top}%`, "important");
      el.style.setProperty("left", `${left}%`, "important");
    };

    const build = () => {
      mark = document.createElement("div");
      mark.setAttribute("aria-hidden", "true");
      mark.dataset.wm = "1";
      mark.textContent = text;
      apply(mark);
      host.appendChild(mark);
      watch(mark);
    };

    const intact = () =>
      !!mark &&
      mark.isConnected &&
      mark.parentElement === host &&
      mark.textContent === text &&
      mark.style.getPropertyValue("display") === "block" &&
      mark.style.getPropertyValue("visibility") === "visible" &&
      mark.style.getPropertyValue("opacity") === STYLE.opacity;

    const heal = () => {
      if (dead) return;
      if (!intact()) {
        mark?.remove();
        build();
      }
    };

    const move = () => {
      // Keep it inside the frame with room for its own width.
      top = 8 + Math.random() * 78;
      left = 4 + Math.random() * 52;
      if (mark) {
        mark.style.setProperty("top", `${top}%`, "important");
        mark.style.setProperty("left", `${left}%`, "important");
      }
    };

    obs = new MutationObserver(heal);
    obs.observe(host, { childList: true });
    build();
    const sweep = window.setInterval(heal, 2000);
    const mover = window.setInterval(move, 20000);

    return () => {
      dead = true;
      obs?.disconnect();
      window.clearInterval(sweep);
      window.clearInterval(mover);
      mark?.remove();
    };
  }, [text]);

  // Rendered only to find the parent element; it removes itself immediately.
  return <span ref={hostRef} hidden />;
}
