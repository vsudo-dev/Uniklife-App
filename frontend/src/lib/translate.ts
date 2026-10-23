/* ---------------------------------------------------------------------------
   Post translation — Instagram / X style.

   Detects script/language of free-text posts and translates into the viewer's
   locale (en | te | hi). Server route proxies Google Translate (gtx) so the
   browser never hits CORS walls; MyMemory is a client fallback.
--------------------------------------------------------------------------- */

import type { NativeLangId } from "./i18n";

export type DetectedLang =
  | "en"
  | "te"
  | "hi"
  | "ta"
  | "kn"
  | "ml"
  | "gu"
  | "bn"
  | "pa"
  | "ur"
  | "or"
  | "mr"
  | "unknown";

const SCRIPT_RULES: { id: DetectedLang; re: RegExp }[] = [
  { id: "te", re: /[\u0C00-\u0C7F]/ },
  { id: "ta", re: /[\u0B80-\u0BFF]/ },
  { id: "kn", re: /[\u0C80-\u0CFF]/ },
  { id: "ml", re: /[\u0D00-\u0D7F]/ },
  { id: "hi", re: /[\u0900-\u097F]/ }, // Devanagari covers hi / mr / ne
  { id: "gu", re: /[\u0A80-\u0AFF]/ },
  { id: "bn", re: /[\u0980-\u09FF]/ },
  { id: "pa", re: /[\u0A00-\u0A7F]/ },
  { id: "or", re: /[\u0B00-\u0B7F]/ },
  { id: "ur", re: /[\u0600-\u06FF]/ },
];

/** Human names for source languages (English labels used in UI). */
export const SOURCE_LANG_LABEL: Record<DetectedLang, string> = {
  en: "English",
  te: "Telugu",
  hi: "Hindi",
  ta: "Tamil",
  kn: "Kannada",
  ml: "Malayalam",
  gu: "Gujarati",
  bn: "Bengali",
  pa: "Punjabi",
  ur: "Urdu",
  or: "Odia",
  mr: "Marathi",
  unknown: "another language",
};

/** Native / short labels shown next to “See translation”. */
export const SOURCE_LANG_NATIVE: Partial<Record<DetectedLang, string>> = {
  en: "English",
  te: "తెలుగు",
  hi: "हिन्दी",
  ta: "தமிழ்",
  kn: "ಕನ್ನಡ",
  ml: "മലയാളം",
  gu: "ગુજરાતી",
  bn: "বাংলা",
  pa: "ਪੰਜਾਬੀ",
  ur: "اردو",
  or: "ଓଡ଼ିଆ",
};

/* Keys hold the full source text, so an unbounded map grew for the whole tab
   session as someone scrolled and translated posts. Capped, oldest first. */
const CACHE_MAX = 300;
const cache = new Map<string, string>();
function remember(key: string, value: string) {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

function cacheKey(text: string, target: string, source: string) {
  return `${source}|${target}|${text}`;
}

/**
 * Heuristic language detection from Unicode scripts.
 * Latin-heavy text (with few Indic chars) is treated as English.
 */
export function detectLang(text: string): DetectedLang {
  const sample = text.slice(0, 800);
  if (!sample.trim()) return "unknown";

  let best: DetectedLang | null = null;
  let bestCount = 0;
  for (const rule of SCRIPT_RULES) {
    const m = sample.match(new RegExp(rule.re.source, "g"));
    const n = m?.length ?? 0;
    if (n > bestCount) {
      bestCount = n;
      best = rule.id;
    }
  }

  const latin = (sample.match(/[A-Za-z]/g) ?? []).length;
  // Prefer Indic script when it clearly dominates; otherwise Latin → English.
  if (best && bestCount >= 3 && bestCount >= latin * 0.35) return best;
  if (latin >= 3) return "en";
  if (best && bestCount > 0) return best;
  return "unknown";
}

export function needsTranslation(text: string, target: NativeLangId | string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 2) return false;
  const source = detectLang(trimmed);
  if (source === "unknown") {
    // Unknown non-empty text: still offer translate if it isn't pure numbers/emoji.
    return /[A-Za-z\u0080-\uFFFF]/.test(trimmed);
  }
  return source !== target;
}

/** Map locale / detected codes to translate API language codes. */
export function toApiLang(code: string): string {
  if (code === "unknown") return "auto";
  if (code === "or") return "or";
  if (code === "mr") return "mr";
  return code;
}

export type TranslateResult = {
  text: string;
  source: DetectedLang;
  target: NativeLangId | string;
  provider: "google" | "mymemory" | "cache";
};

/**
 * Translate post body into the viewer's primary (native) language.
 * Prefer `/api/translate` (server proxy). Fall back to MyMemory from the client.
 * Call only when the user taps Translate — never auto-run on feed load.
 */
export async function translatePost(
  text: string,
  target: NativeLangId | string,
  opts?: { source?: DetectedLang; signal?: AbortSignal },
): Promise<TranslateResult> {
  const source = opts?.source ?? detectLang(text);
  const key = cacheKey(text, target, source);
  const hit = cache.get(key);
  if (hit) {
    return { text: hit, source, target, provider: "cache" };
  }

  // Same language — no network.
  if (source === target) {
    remember(key, text);
    return { text, source, target, provider: "cache" };
  }

  try {
    const viaApi = await translateViaAppApi(text, target, source, opts?.signal);
    if (viaApi) {
      remember(key, viaApi);
      return { text: viaApi, source, target, provider: "google" };
    }
  } catch {
    /* fall through */
  }

  const viaMm = await translateViaMyMemory(text, target, source, opts?.signal);
  remember(key, viaMm);
  return { text: viaMm, source, target, provider: "mymemory" };
}

async function translateViaAppApi(
  text: string,
  target: NativeLangId | string,
  source: DetectedLang,
  signal?: AbortSignal,
): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const res = await fetch("/api/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      target,
      source: source === "unknown" ? "auto" : source,
    }),
    signal,
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { text?: string };
  return data.text?.trim() ? data.text : null;
}

async function translateViaMyMemory(
  text: string,
  target: NativeLangId | string,
  source: DetectedLang,
  signal?: AbortSignal,
): Promise<string> {
  // MyMemory has a ~500 char practical limit per request — chunk long posts.
  const chunks = chunkText(text, 450);
  const out: string[] = [];
  const sl = source === "unknown" ? "Autodetect" : toApiLang(source);
  const tl = toApiLang(target);

  for (const chunk of chunks) {
    const url =
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}` +
      `&langpair=${encodeURIComponent(`${sl}|${tl}`)}`;
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error("Translation unavailable");
    const data = (await res.json()) as {
      responseData?: { translatedText?: string };
      responseStatus?: number;
    };
    const t = data.responseData?.translatedText?.trim();
    if (!t || data.responseStatus !== 200) {
      throw new Error("Translation unavailable");
    }
    // MyMemory sometimes echoes "PLEASE SELECT TWO DISTINCT LANGUAGES"
    if (/PLEASE SELECT TWO DISTINCT/i.test(t)) {
      out.push(chunk);
    } else {
      out.push(t);
    }
  }
  return out.join("");
}

function chunkText(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const parts: string[] = [];
  let rest = text;
  while (rest.length > max) {
    let cut = rest.lastIndexOf(" ", max);
    if (cut < max * 0.5) cut = max;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}

/** Server-side Google gtx translation (no API key). */
export async function translateWithGoogle(
  text: string,
  target: string,
  source: string = "auto",
): Promise<string> {
  const chunks = chunkText(text, 900);
  const out: string[] = [];
  for (const chunk of chunks) {
    const url =
      `https://translate.googleapis.com/translate_a/single?client=gtx` +
      `&sl=${encodeURIComponent(source)}` +
      `&tl=${encodeURIComponent(target)}` +
      `&dt=t&q=${encodeURIComponent(chunk)}`;
    // Hard timeout so a slow/hung upstream can't pin a server worker open
    // (resource-exhaustion / DoS guard). Host is hardcoded above — no SSRF.
    const res = await fetch(url, {
      headers: { "User-Agent": "Uniklife/1.0" },
      next: { revalidate: 0 },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Google translate HTTP ${res.status}`);
    const data = (await res.json()) as unknown;
    // Shape: [ [ [translated, original, ...], ... ], null, detectedLang ]
    if (!Array.isArray(data) || !Array.isArray(data[0])) {
      throw new Error("Unexpected translate response");
    }
    const joined = (data[0] as unknown[])
      .map((row) => (Array.isArray(row) ? String(row[0] ?? "") : ""))
      .join("");
    out.push(joined);
  }
  return out.join("");
}
