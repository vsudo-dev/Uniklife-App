import { toast } from "./store";

export type FontId = "geist" | "poppins" | "urbanist";

/** App default font for first-time visitors (no localStorage choice yet). */
export const DEFAULT_FONT: FontId = "geist";

export const FONT_OPTIONS: { id: FontId; label: string; fontFamily: string }[] = [
  { id: "geist", label: "Default", fontFamily: "var(--font-geist-sans)" },
  { id: "poppins", label: "Poppins", fontFamily: "var(--font-poppins)" },
  { id: "urbanist", label: "Urbanist", fontFamily: "var(--font-urbanist)" },
];

function isFontId(v: string | null): v is FontId {
  return v === "geist" || v === "poppins" || v === "urbanist";
}

export function getFont(): FontId {
  if (typeof document === "undefined") return DEFAULT_FONT;
  const attr = document.documentElement.getAttribute("data-font");
  return isFontId(attr) ? attr : DEFAULT_FONT;
}

/** Apply + persist the chosen font style. Mirrors applyTheme in ./theme. */
export function applyFont(next: FontId, opts?: { silent?: boolean }) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const current = getFont();

  if (current !== next) {
    root.setAttribute("data-font", next);
  }

  try {
    if (localStorage.getItem("ub-font") !== next) {
      localStorage.setItem("ub-font", next);
    }
  } catch {
    /* private mode */
  }

  if (!opts?.silent) {
    const label = FONT_OPTIONS.find((f) => f.id === next)?.label ?? next;
    toast(`Font · ${label}`, "info");
  }
}
