/* video-meta — duration (and title) for an LMS lesson video link.
   POST { url }  (caller must be signed-in staff holding learning.view)
   → { ok, seconds?, title?, provider, error? }

   Providers with a public duration source:
     youtube     watch page → "lengthSeconds" / itemprop=duration (ISO-8601)
     vimeo       vimeo.com/api/oembed.json → duration
     wistia      fast.wistia.com/oembed → duration
     dailymotion api.dailymotion.com/video/{id}?fields=duration,title
     loom        loom.com/v1/oembed → duration (when Loom includes it)
     hls (.m3u8) playlist (first variant if master) → sum of #EXTINF
   Everything else (Google Drive, unknown embeds) → ok:false with a hint.

   SSRF: https only; provider fetches go only to a fixed host allowlist;
   .m3u8 may be any https host on port 443 but every hop's resolved IPs must be
   public (no private/loopback/link-local/CGNAT/ULA). Redirects are followed by
   hand (max 3) and re-validated. 5s timeout, 2MB body cap.

   Parsers mirror frontend/src/lib/video-duration-parse.ts (unit-tested there). */

import { json, preflight } from "../_shared/cors.ts";
import { callerUser, hasStaffPermission } from "../_shared/staff.ts";

// ---------- pure parsers (mirror of frontend/src/lib/video-duration-parse.ts) ----------
type MetaProvider = "youtube" | "vimeo" | "wistia" | "dailymotion" | "loom" | "gdrive" | "hls" | "file" | "unknown";

function iso8601ToSeconds(iso: string): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(iso.trim());
  if (!m) return 0;
  const [, d, h, mi, s] = m;
  return Math.round(Number(d || 0) * 86400 + Number(h || 0) * 3600 + Number(mi || 0) * 60 + Number(s || 0));
}
function sumExtinf(playlist: string): number {
  let total = 0;
  for (const m of playlist.matchAll(/#EXTINF:\s*([\d.]+)/g)) total += Number(m[1]) || 0;
  return Math.round(total);
}
function firstVariantUri(playlist: string, base: string): string | null {
  const lines = playlist.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith("#EXT-X-STREAM-INF")) {
      for (let j = i + 1; j < lines.length; j++) {
        const l = lines[j].trim();
        if (l && !l.startsWith("#")) return new URL(l, base).toString();
      }
    }
  }
  return null;
}
function parseVideoUrl(raw: string): { provider: MetaProvider; id?: string } {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { provider: "unknown" };
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  const path = u.pathname;
  if (host === "youtu.be") {
    const id = path.split("/")[1];
    return id ? { provider: "youtube", id } : { provider: "youtube" };
  }
  if (host === "youtube.com" || host === "music.youtube.com" || host === "youtube-nocookie.com") {
    const v = u.searchParams.get("v");
    if (v) return { provider: "youtube", id: v };
    const m = /^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{6,})/.exec(path);
    return m ? { provider: "youtube", id: m[1] } : { provider: "youtube" };
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const m = /\/(?:video\/)?(\d+)/.exec(path);
    return m ? { provider: "vimeo", id: m[1] } : { provider: "vimeo" };
  }
  if (host === "wi.st" || host.endsWith("wistia.com") || host.endsWith("wistia.net")) {
    const m = /\/(?:medias|embed\/iframe|embed\/medias|iframe)\/([A-Za-z0-9]+)/.exec(path) ||
      (host === "wi.st" ? /\/(?:medias\/)?([A-Za-z0-9]+)/.exec(path) : null);
    return m ? { provider: "wistia", id: m[1] } : { provider: "wistia" };
  }
  if (host === "dai.ly") {
    const id = path.split("/")[1];
    return id ? { provider: "dailymotion", id } : { provider: "dailymotion" };
  }
  if (host === "dailymotion.com" || host === "geo.dailymotion.com") {
    const m = /\/(?:embed\/)?video\/([A-Za-z0-9]+)/.exec(path);
    const id = m?.[1] ?? u.searchParams.get("video") ?? undefined;
    return id ? { provider: "dailymotion", id } : { provider: "dailymotion" };
  }
  if (host === "loom.com") {
    const m = /\/(?:share|embed)\/([A-Za-z0-9]+)/.exec(path);
    return m ? { provider: "loom", id: m[1] } : { provider: "loom" };
  }
  if (host === "drive.google.com" || host === "docs.google.com") return { provider: "gdrive" };
  if (/\.m3u8$/i.test(path)) return { provider: "hls" };
  if (/\.(mp4|webm|mov|m4v|ogg)$/i.test(path)) return { provider: "file" };
  return { provider: "unknown" };
}
const LABEL: Record<MetaProvider, string> = {
  youtube: "YouTube", vimeo: "Vimeo", wistia: "Wistia", dailymotion: "Dailymotion", loom: "Loom",
  gdrive: "Google Drive", hls: "HLS stream", file: "video file", unknown: "this link",
};

// ---------- safe fetch ----------
const ALLOW_HOSTS = new Set([
  "www.youtube.com",
  "vimeo.com",
  "fast.wistia.com",
  "api.dailymotion.com",
  "www.loom.com",
]);
const TIMEOUT_MS = 5000;
const MAX_BYTES = 2 * 1024 * 1024;
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

function isPrivateIp(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (v.includes(":")) {
    if (v === "::" || v === "::1") return true;
    if (v.startsWith("fc") || v.startsWith("fd")) return true; // ULA
    if (/^fe[89ab]/.test(v)) return true; // link-local
    const mapped = /::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
    if (mapped) return isPrivateIp(mapped[1]);
    return false;
  }
  const p = v.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

async function assertPublicHost(host: string): Promise<void> {
  const h = host.replace(/^\[|\]$/g, "");
  if (/^[\d.]+$/.test(h) || h.includes(":")) {
    if (isPrivateIp(h)) throw new Error("Address not allowed");
    return;
  }
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h.endsWith(".local")) {
    throw new Error("Address not allowed");
  }
  const ips: string[] = [];
  for (const t of ["A", "AAAA"] as const) {
    try {
      ips.push(...(await Deno.resolveDns(h, t)));
    } catch { /* no record of this type */ }
  }
  if (!ips.length) throw new Error("Host did not resolve");
  if (ips.some(isPrivateIp)) throw new Error("Address not allowed");
}

async function checkUrl(url: string, anyPublicHost: boolean): Promise<URL> {
  const u = new URL(url);
  if (u.protocol !== "https:") throw new Error("Only https links are supported");
  if (u.port && u.port !== "443") throw new Error("Non-standard ports are not allowed");
  if (u.username || u.password) throw new Error("Credentials in URL not allowed");
  if (anyPublicHost) await assertPublicHost(u.hostname);
  else if (!ALLOW_HOSTS.has(u.hostname.toLowerCase())) throw new Error("Host not allowed");
  return u;
}

async function safeFetchText(url: string, opts: { anyPublicHost?: boolean; headers?: Record<string, string> } = {}) {
  let current = url;
  for (let hop = 0; hop < 4; hop++) {
    await checkUrl(current, !!opts.anyPublicHost);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(current, {
        redirect: "manual",
        signal: ctrl.signal,
        headers: { "User-Agent": UA, "Accept-Language": "en", ...(opts.headers ?? {}) },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        await res.body?.cancel();
        if (!loc) throw new Error("Bad redirect");
        current = new URL(loc, current).toString();
        continue;
      }
      if (!res.ok) {
        await res.body?.cancel();
        throw new Error(`HTTP ${res.status}`);
      }
      const reader = res.body?.getReader();
      if (!reader) return "";
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) {
          await reader.cancel();
          throw new Error("Response too large");
        }
        chunks.push(value);
      }
      const all = new Uint8Array(size);
      let off = 0;
      for (const c of chunks) {
        all.set(c, off);
        off += c.byteLength;
      }
      return { text: new TextDecoder().decode(all), finalUrl: current };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("Too many redirects");
}

async function fetchText(url: string, anyPublicHost = false): Promise<{ text: string; finalUrl: string }> {
  const r = await safeFetchText(url, { anyPublicHost });
  return typeof r === "string" ? { text: r, finalUrl: url } : r;
}
async function fetchJson(url: string): Promise<Record<string, unknown>> {
  return JSON.parse((await fetchText(url)).text);
}

function decodeEntities(s: string): string {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

type Meta = { seconds?: number; title?: string };

async function lookup(provider: MetaProvider, id: string | undefined, url: string): Promise<Meta> {
  const enc = encodeURIComponent;
  switch (provider) {
    case "youtube": {
      if (!id || !/^[A-Za-z0-9_-]{6,20}$/.test(id)) throw new Error("Couldn't find the YouTube video id");
      const { text } = await fetchText(`https://www.youtube.com/watch?v=${id}&hl=en`);
      let seconds = Number(/"lengthSeconds":"(\d+)"/.exec(text)?.[1] ?? 0);
      if (!seconds) {
        const iso = /<meta itemprop="duration" content="([^"]+)"/.exec(text)?.[1];
        if (iso) seconds = iso8601ToSeconds(iso);
      }
      const t = /<meta property="og:title" content="([^"]*)"/.exec(text)?.[1];
      return { seconds: seconds || undefined, title: t ? decodeEntities(t) : undefined };
    }
    case "vimeo": {
      const j = await fetchJson(`https://vimeo.com/api/oembed.json?url=${enc(url)}`);
      return { seconds: Number(j.duration) || undefined, title: j.title as string | undefined };
    }
    case "wistia": {
      const target = id ? `https://fast.wistia.net/embed/iframe/${id}` : url;
      const j = await fetchJson(`https://fast.wistia.com/oembed?url=${enc(target)}`);
      return { seconds: Math.round(Number(j.duration)) || undefined, title: j.title as string | undefined };
    }
    case "dailymotion": {
      if (!id || !/^[A-Za-z0-9]+$/.test(id)) throw new Error("Couldn't find the Dailymotion video id");
      const j = await fetchJson(`https://api.dailymotion.com/video/${id}?fields=duration,title`);
      return { seconds: Number(j.duration) || undefined, title: j.title as string | undefined };
    }
    case "loom": {
      const target = id ? `https://www.loom.com/share/${id}` : url;
      const j = await fetchJson(`https://www.loom.com/v1/oembed?url=${enc(target)}`);
      return { seconds: Math.round(Number(j.duration)) || undefined, title: j.title as string | undefined };
    }
    case "hls": {
      let { text, finalUrl } = await fetchText(url, true);
      const variant = firstVariantUri(text, finalUrl);
      if (variant) ({ text } = await fetchText(variant, true));
      return { seconds: sumExtinf(text) || undefined };
    }
    default:
      throw new Error("unsupported");
  }
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);

  const user = await callerUser(req);
  if (!user) return json({ ok: false, error: "Sign in required" }, 401);
  if (!(await hasStaffPermission(user, "learning.view"))) {
    return json({ ok: false, error: "You need the learning.view permission" }, 403);
  }

  let url = "";
  try {
    url = String((await req.json())?.url ?? "").trim();
  } catch {
    return json({ ok: false, error: "Invalid body" }, 400);
  }
  if (!url || url.length > 2048) return json({ ok: false, error: "A video URL is required", provider: "unknown" }, 400);

  const { provider, id } = parseVideoUrl(url);
  const label = LABEL[provider];
  if (!url.toLowerCase().startsWith("https://")) {
    return json({ ok: false, provider, error: "Only https links are supported" });
  }
  if (provider === "gdrive" || provider === "unknown" || provider === "file") {
    return json({ ok: false, provider, error: `Duration isn't available from ${label} — enter it by hand` });
  }
  try {
    const meta = await lookup(provider, id, url);
    if (!meta.seconds) {
      return json({ ok: false, provider, title: meta.title, error: `Duration isn't available from ${label} — enter it by hand` });
    }
    return json({ ok: true, provider, seconds: meta.seconds, title: meta.title });
  } catch (e) {
    const msg = e instanceof Error && e.name === "AbortError" ? "timed out" : (e as Error).message;
    return json({ ok: false, provider, error: `Couldn't read duration from ${label} (${msg}) — enter it by hand` });
  }
});
