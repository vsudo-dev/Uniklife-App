import { toast } from "./store";

/** App default theme for first-time visitors (no localStorage choice yet). */
export const DEFAULT_THEME: "light" | "dark" = "light";

/** Status bar / browser chrome colors — match app surfaces, not OS preference. */
export const THEME_CHROME = {
  light: {
    themeColor: "#ffffff",
    background: "#f5f5f7",
    colorScheme: "light" as const,
  },
  dark: {
    themeColor: "#0c0c0e",
    background: "#000000",
    colorScheme: "dark" as const,
  },
};

function ensureThemeMeta(name: string, content: string) {
  if (typeof document === "undefined") return;
  let el = document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute("name", name);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

/** Apply theme to DOM + status bar (PWA / mobile chrome). */
export function applyTheme(next: "light" | "dark", opts?: { silent?: boolean }) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", next);
  document.documentElement.style.colorScheme = next;

  const chrome = THEME_CHROME[next];
  ensureThemeMeta("theme-color", chrome.themeColor);
  ensureThemeMeta("msapplication-navbutton-color", chrome.themeColor);
  // iOS: default opaque black status text on light; light content on dark
  ensureThemeMeta(
    "apple-mobile-web-app-status-bar-style",
    next === "dark" ? "black-translucent" : "default",
  );

  try {
    localStorage.setItem("ub-theme", next);
  } catch {
    /* private mode */
  }

  if (!opts?.silent) {
    toast(next === "dark" ? "Dark mode" : "Light mode", "info");
  }
}

/* Flip and persist the theme; used by the toggle, palette and keyboard shortcut. */
export function flipTheme() {
  if (typeof document === "undefined") return;
  const attr = document.documentElement.getAttribute("data-theme");
  const current = attr === "dark" ? "dark" : "light";
  applyTheme(current === "dark" ? "light" : "dark");
}

export function getTheme(): "light" | "dark" {
  if (typeof document === "undefined") return DEFAULT_THEME;
  const attr = document.documentElement.getAttribute("data-theme");
  return attr === "dark" ? "dark" : "light";
}

/** Call once on client boot to sync meta tags with saved theme. */
export function syncThemeChrome() {
  applyTheme(getTheme(), { silent: true });
}
