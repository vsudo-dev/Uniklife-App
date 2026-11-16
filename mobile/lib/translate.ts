/* ---------------------------------------------------------------------------
   Post translation — native mirror of the web frontend/src/lib/translate.ts.

   Detects the script/language of free-text posts and translates into the
   viewer's chosen language. React Native has no CORS wall, so we call Google's
   gtx endpoint directly, with MyMemory as a fallback. Only runs when the user
   taps Translate — never auto-runs on feed load.
--------------------------------------------------------------------------- */
import type { NativeLangId } from "@/lib/i18n";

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
  { id: "te", re: /[ఀ-౿]/ },
  { id: "ta", re: /[஀-௿]/ },
  { id: "kn", re: /[ಀ-೿]/ },
  { id: "ml", re: /[ഀ-ൿ]/ },
  { id: "hi", re: /[ऀ-ॿ]/ }, // Devanagari covers hi / mr / ne
  { id: "gu", re: /[઀-૿]/ },
  { id: "bn", re: /[ঀ-৿]/ },
  { id: "pa", re: /[਀-੿]/ },
  { id: "or", re: /[଀-୿]/ },
  { id: "ur", re: /[؀-ۿ]/ },
];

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

/**
 * Translation memo.
 *
 * Bounded: the key embeds the FULL source text, so an unbounded map grew by
 * roughly twice the length of every post and message the user ever translated
 * and never shrank. 300 entries covers repeat views of a feed session.
 */
const MAX_TRANSLATIONS = 300;
const cache = new Map<string, string>();

function cacheKey(text: string, target: string, source: string) {
  return `${source}|${target}|${text}`;
}

/** Insert with LRU eviction (Map keeps insertion order; first key is coldest). */
function remember(key: string, value: string): void {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > MAX_TRANSLATIONS) {
    const oldest = cache.keys().next();
    if (oldest.done) break;
    cache.delete(oldest.value);
  }
}

/**
 * Drop all memoised translations.
 *
 * Called on sign-out — these are translations of the previous account's posts
 * and messages.
 */
export function clearTranslationCache(): void {
  cache.clear();
}

/** Heuristic language detection from Unicode scripts. */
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
    return /[A-Za-z-￿]/.test(trimmed);
  }
  return source !== target;
}

export function toApiLang(code: string): string {
  if (code === "unknown") return "auto";
  return code;
}

export type TranslateResult = {
  text: string;
  source: DetectedLang;
  target: NativeLangId | string;
  provider: "google" | "mymemory" | "cache";
};

/**
 * Translate post body into the viewer's chosen language.
 * Prefer Google gtx (direct — RN has no CORS), fall back to MyMemory.
 */
export async function translatePost(
  text: string,
  target: NativeLangId | string,
  opts?: { source?: DetectedLang; signal?: AbortSignal },
): Promise<TranslateResult> {
  const source = opts?.source ?? detectLang(text);
  const key = cacheKey(text, target, source);
  const hit = cache.get(key);
  if (hit) return { text: hit, source, target, provider: "cache" };

  if (source === target) {
    remember(key, text);
    return { text, source, target, provider: "cache" };
  }

  try {
    const viaGoogle = await translateViaGoogle(text, target, source, opts?.signal);
    if (viaGoogle) {
      remember(key, viaGoogle);
      return { text: viaGoogle, source, target, provider: "google" };
    }
  } catch {
    /* fall through to MyMemory */
  }

  const viaMm = await translateViaMyMemory(text, target, source, opts?.signal);
  remember(key, viaMm);
  return { text: viaMm, source, target, provider: "mymemory" };
}

async function translateViaGoogle(
  text: string,
  target: NativeLangId | string,
  source: DetectedLang,
  signal?: AbortSignal,
): Promise<string | null> {
  const chunks = chunkText(text, 900);
  const out: string[] = [];
  const sl = source === "unknown" ? "auto" : toApiLang(source);
  const tl = toApiLang(target);

  for (const chunk of chunks) {
    const url =
      `https://translate.googleapis.com/translate_a/single?client=gtx` +
      `&sl=${encodeURIComponent(sl)}` +
      `&tl=${encodeURIComponent(tl)}` +
      `&dt=t&q=${encodeURIComponent(chunk)}`;
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
    const joined = (data[0] as unknown[])
      .map((row) => (Array.isArray(row) ? String(row[0] ?? "") : ""))
      .join("");
    out.push(joined);
  }
  const result = out.join("");
  return result.trim() ? result : null;
}

async function translateViaMyMemory(
  text: string,
  target: NativeLangId | string,
  source: DetectedLang,
  signal?: AbortSignal,
): Promise<string> {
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
    if (!t || data.responseStatus !== 200) throw new Error("Translation unavailable");
    if (/PLEASE SELECT TWO DISTINCT/i.test(t)) out.push(chunk);
    else out.push(t);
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
