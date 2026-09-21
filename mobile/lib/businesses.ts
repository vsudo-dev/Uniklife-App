import { currentUserId } from "@/lib/auth-cache";
import { supabase } from "@/lib/supabase";

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

export type DirectoryBusiness = {
  id: string;
  name: string;
  category: string;
  city: string;
  /** Administrative district — what the directory browses by. */
  district?: string;
  response: string;
  years: number;
  gst: boolean;
  exporter: boolean;
  verified: boolean;
  blurb: string;
  lat: number;
  lng: number;
  ownerId?: string;
  slug?: string;
  logoUrl?: string;
  coverUrl?: string;
  isOwn?: boolean;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  trustScore?: number;
  industry?: string;
  businessType?: string;
  status?: string;
  published?: boolean;
  /** ISO timestamp for freshness ranking / “Updated” labels */
  updatedAt?: string;
  createdAt?: string;
  /** Parsed weekly opening hours (jsonb column) — powers Open-now on the map. */
  hours?: BusinessHours;
};

/* ----------------------------- opening hours ----------------------------- */

export type DayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export type DayHours = { open: string; close: string; closed: boolean };
export type BusinessHours = Record<DayKey, DayHours> & { note?: string };

const DAY_KEYS: DayKey[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export function parseBusinessHours(raw: unknown): BusinessHours | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const out = {} as BusinessHours;
  let any = false;
  for (const k of DAY_KEYS) {
    const d = o[k];
    if (d && typeof d === "object" && !Array.isArray(d)) {
      const row = d as Record<string, unknown>;
      out[k] = {
        open: typeof row.open === "string" ? row.open : "09:00",
        close: typeof row.close === "string" ? row.close : "18:00",
        closed: row.closed === true,
      };
      any = true;
    } else {
      out[k] = { open: "09:00", close: "18:00", closed: false };
    }
  }
  if (typeof o.note === "string") out.note = o.note;
  return any ? out : undefined;
}

function parseHm(hm: string): number {
  const [h, m] = hm.split(":").map((x) => Number(x));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

/** Whether the business is open right now (device local time). null = unknown. */
export function isOpenNow(hours?: BusinessHours | null): boolean | null {
  if (!hours) return null;
  const now = new Date();
  const map: DayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const day = map[now.getDay()];
  const mins = now.getHours() * 60 + now.getMinutes();
  const d = hours[day];
  if (!d || d.closed) return false;
  const open = parseHm(d.open);
  const close = parseHm(d.close);
  if (close <= open) return mins >= open || mins < close; // overnight
  return mins >= open && mins < close;
}

export function todayHoursLabel(hours?: BusinessHours | null): string {
  if (!hours) return "";
  const now = new Date();
  const map: DayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const d = hours[map[now.getDay()]];
  if (!d || d.closed) return "Closed today";
  return `${d.open} – ${d.close}`;
}

/* ------------------------------- pin kinds ------------------------------- */

export type PinKind =
  | "manufacturer"
  | "supplier"
  | "distributor"
  | "retailer"
  | "service"
  | "warehouse";

export const KIND_META: Record<PinKind, { label: string; color: string }> = {
  manufacturer: { label: "Manufacturer", color: "#14406E" },
  supplier: { label: "Supplier", color: "#8A6A1F" },
  distributor: { label: "Distributor", color: "#14406E" },
  retailer: { label: "Retailer", color: "#8A6A1F" },
  service: { label: "Service", color: "#14406E" },
  warehouse: { label: "Warehouse", color: "#475569" },
};

export function kindOf(cat: string): PinKind {
  const c = (cat || "").toLowerCase();
  if (/logistic|freight|warehouse|storage/.test(c)) return "warehouse";
  if (/distribut|wholesale|trader/.test(c)) return "distributor";
  if (/packag|engineer|textile|food|manufact|apparel|steel|chemical|pharma/.test(c))
    return "manufacturer";
  if (/decor|retail|store|shop|boutique/.test(c)) return "retailer";
  if (/service|consult|agency|studio|design|market|software|it\b/.test(c)) return "service";
  return "supplier";
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function businessPathSlug(b: Pick<DirectoryBusiness, "slug" | "name" | "id">): string {
  return b.slug || slugify(b.name) || b.id;
}

function numCoord(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (v != null && v !== "") {
    const x = Number(v);
    return Number.isFinite(x) ? x : 0;
  }
  return 0;
}

/** Map a cloud businesses row — always prefer live columns, never mock. */
export function mapBusinessRow(r: Record<string, unknown>, myId?: string | null): DirectoryBusiness {
  const ownerId = s(r.owner_id) || undefined;
  const status = s(r.status, "active") || "active";
  const published = r.published !== false; // null/legacy → treat as visible
  return {
    id: s(r.id) || s(r.slug),
    slug: s(r.slug) || undefined,
    ownerId,
    name: s(r.name),
    category: s(r.category) || s(r.industry) || "Business",
    industry: s(r.industry) || undefined,
    businessType: s(r.business_type) || undefined,
    city: s(r.city, "—"),
    district: s(r.district) || undefined,
    response: s(r.response_time, "—"),
    years: n(r.years),
    gst: r.gst === true,
    exporter: r.exporter === true,
    verified: r.verified === true || r.gst === true,
    blurb: s(r.blurb),
    lat: numCoord(r.lat),
    lng: numCoord(r.lng),
    logoUrl: s(r.logo_url) || undefined,
    coverUrl: s(r.cover_url) || undefined,
    address: s(r.address) || undefined,
    phone: s(r.phone) || undefined,
    email: s(r.email) || undefined,
    website: s(r.website) || undefined,
    trustScore: n(r.trust_score) || n(r.health_score) || undefined,
    status,
    published,
    updatedAt: s(r.updated_at) || undefined,
    createdAt: s(r.created_at) || undefined,
    hours: parseBusinessHours(r.hours),
    isOwn: !!(myId && ownerId && ownerId === myId),
  };
}

export function hasCoords(b: DirectoryBusiness): boolean {
  return (
    Number.isFinite(b.lat) &&
    Number.isFinite(b.lng) &&
    !(b.lat === 0 && b.lng === 0)
  );
}

export function distanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function isVisibleInDirectory(b: DirectoryBusiness, myId?: string | null): boolean {
  if (b.status === "deleted" || b.status === "suspended") return false;
  // Owner always sees their draft / unpublished listing
  if (myId && b.ownerId === myId) return true;
  // Public directory: active + published (legacy rows without published still show)
  if (b.status === "draft") return false;
  return b.published !== false;
}

/**
 * Live directory from cloud — ordered by most recently updated first
 * so edits on web appear immediately (not buried under old high ratings).
 */
export async function fetchDirectoryBusinesses(): Promise<DirectoryBusiness[]> {
  if (!supabase) return [];
  const myId = await currentUserId();

  // Prefer updated_at so tracking/edits surface as the current row
  let res = await supabase
    .from("businesses")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(200);

  if (res.error) {
    res = await supabase
      .from("businesses")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
  }

  if (res.error || !res.data) return [];

  const mapped = res.data.map((r) => mapBusinessRow(r as Record<string, unknown>, myId));
  return mapped.filter((b) => isVisibleInDirectory(b, myId));
}

/** Always hit network for a single business (no stale client cache). */
export async function fetchBusinessByKey(key: string): Promise<DirectoryBusiness | null> {
  if (!supabase || !key) return null;
  const raw = decodeURIComponent(key).trim();
  const myId = await currentUserId();

  const mapOne = (row: Record<string, unknown> | null) =>
    row ? mapBusinessRow(row, myId) : null;

  if (/^[0-9a-f-]{36}$/i.test(raw)) {
    const { data } = await supabase.from("businesses").select("*").eq("id", raw).maybeSingle();
    if (data) return mapOne(data as Record<string, unknown>);
  }

  {
    const { data } = await supabase.from("businesses").select("*").eq("slug", raw).maybeSingle();
    if (data) return mapOne(data as Record<string, unknown>);
  }

  {
    const { data } = await supabase
      .from("businesses")
      .select("*")
      .ilike("slug", `${raw}%`)
      .order("updated_at", { ascending: false })
      .limit(12);
    const rows = data ?? [];
    const best =
      rows.find((r) => s((r as { slug?: string }).slug) === raw) ??
      rows.find((r) => s((r as { slug?: string }).slug).startsWith(`${raw}-`)) ??
      null;
    if (best) return mapOne(best as Record<string, unknown>);
  }

  const guess = raw.replace(/-/g, " ");
  const { data: byName } = await supabase
    .from("businesses")
    .select("*")
    .ilike("name", `%${guess}%`)
    .order("updated_at", { ascending: false })
    .limit(20);

  const hit = (byName ?? []).find((r) => {
    const b = mapBusinessRow(r as Record<string, unknown>, myId);
    return (
      b.id === raw ||
      b.slug === raw ||
      slugify(b.name) === slugify(raw) ||
      b.name.toLowerCase().includes(guess.toLowerCase())
    );
  });
  return hit ? mapOne(hit as Record<string, unknown>) : null;
}

/**
 * Rank: own first, then recency (updated_at), then what was verified.
 * Prevents old high-rated seed rows from burying freshly updated businesses.
 */
export function rankBusinesses(list: DirectoryBusiness[]): DirectoryBusiness[] {
  return [...list].sort((a, b) => {
    if (!!b.isOwn !== !!a.isOwn) return Number(!!b.isOwn) - Number(!!a.isOwn);
    const ta = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
    const tb = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
    if (tb !== ta) return tb - ta;
    const score = (x: DirectoryBusiness) => (x.gst ? 5 : 0) + (x.verified ? 3 : 0);
    return score(b) - score(a);
  });
}

export function filterDirectory(
  list: DirectoryBusiness[],
  query: string,
  filter: string,
): DirectoryBusiness[] {
  const q = query.trim().toLowerCase();
  const filtered = list.filter((b) => {
    const matchesQuery =
      !q ||
      b.name.toLowerCase().includes(q) ||
      (b.category || "").toLowerCase().includes(q) ||
      (b.industry || "").toLowerCase().includes(q) ||
      (b.city || "").toLowerCase().includes(q) ||
      (b.blurb || "").toLowerCase().includes(q) ||
      (b.address || "").toLowerCase().includes(q);
    const matchesFilter =
      filter === "All" ||
      (filter === "Verified" && (b.gst || b.verified)) ||
      (filter === "Exporters" && b.exporter) ||
      (filter === "Mapped" && hasCoords(b));
    return matchesQuery && matchesFilter;
  });
  return rankBusinesses(filtered);
}

export function relativeUpdated(iso?: string): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const mins = Math.round((Date.now() - t) / 60000);
  if (mins < 1) return "Updated just now";
  if (mins < 60) return `Updated ${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `Updated ${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 14) return `Updated ${days}d ago`;
  return `Updated ${new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
}

export type MapPinLite = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  kind: PinKind;
  color: string;
  verified: boolean;
  open: boolean | null;
  logoUrl?: string;
};

/**
 * Rich directory map (leaflet in a WebView) — kind-coloured markers, business
 * logos, a live "you are here" dot, and a dark/standard basemap. Exposes JS
 * hooks (__recenter / __setMode / __select) so the RN chrome can drive it
 * without reloading the page.
 */
export function buildMapHtml(
  pins: MapPinLite[],
  center: { lat: number; lng: number },
  me: { lat: number; lng: number } | null,
  mode: "standard" | "satellite" | "dark",
  selectedId: string | null,
): string {
  const data = JSON.stringify(pins);
  const meJson = me ? JSON.stringify(me) : "null";
  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  html,body,#map{margin:0;height:100%;width:100%;overflow:hidden;background:#E8EEF6}
  .leaflet-container{background:#E8EEF6}

  /* Authentic Google Maps Teardrop Marker Pin */
  .gpin {
    position: relative;
    width: 34px;
    height: 44px;
    filter: drop-shadow(0 4px 6px rgba(15,23,42,0.38));
    transition: transform .2s cubic-bezier(0.34, 1.56, 0.64, 1);
    cursor: pointer;
  }
  .gpin.sel {
    transform: scale(1.22) translateY(-4px);
    filter: drop-shadow(0 7px 14px rgba(15,23,42,0.5));
    z-index: 9999 !important;
  }
  .gpin .pin-head {
    position: absolute;
    top: 0;
    left: 0;
    width: 34px;
    height: 34px;
    border-radius: 50% 50% 50% 0;
    transform: rotate(-45deg);
    background: var(--c);
    border: 2.5px solid #ffffff;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    box-sizing: border-box;
  }
  .gpin .pin-inner {
    width: 21px;
    height: 21px;
    border-radius: 50%;
    transform: rotate(45deg);
    background: #ffffff;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }
  .gpin .pin-inner img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .gpin .pin-initial {
    font-size: 11px;
    font-weight: 900;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    color: var(--c);
    line-height: 1;
  }
  .gpin .v {
    position: absolute;
    right: -2px;
    top: -2px;
    width: 13px;
    height: 13px;
    border-radius: 50%;
    background: #14406E;
    border: 2px solid #ffffff;
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    z-index: 2;
  }
  .gpin .v svg {
    width: 7px;
    height: 7px;
  }

  /* User Location Marker */
  .me {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #14406E;
    border: 3px solid #ffffff;
    box-shadow: 0 0 0 4px rgba(20, 64, 110,.28);
  }
  .me .ring {
    position: absolute;
    left: -11px;
    top: -11px;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: rgba(20, 64, 110,.2);
    animation: pulse 2s ease-out infinite;
  }
  @keyframes pulse {
    0% { transform: scale(.4); opacity: .9; }
    100% { transform: scale(1.6); opacity: 0; }
  .dark-mode .leaflet-tile {
    filter: invert(100%) hue-rotate(180deg) brightness(88%) contrast(90%);
  }
</style>
</head>
<body class="${mode === 'dark' ? 'dark-mode' : ''}">
<div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  var pins = ${data};
  var me = ${meJson};
  var TILES = {
    standard: {
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '&copy; OpenStreetMap contributors'
    },
    satellite: {
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '&copy; OpenStreetMap contributors'
    },
    dark: {
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '&copy; OpenStreetMap contributors'
    }
  };
  var currentMode = '${mode}';
  if (!TILES[currentMode]) currentMode = 'standard';

  var map = L.map('map', { zoomControl: false, attributionControl: false })
    .setView([${center.lat}, ${center.lng}], pins.length === 1 ? 12 : 5);
  var tile = L.tileLayer(TILES[currentMode].url, { maxZoom: 19 }).addTo(map);
  var post = function(o){ if(window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(o)); };

  var markers = {};
  var selId = ${selectedId ? JSON.stringify(selectedId) : "null"};
  var checkSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4"><path d="M20 6L9 17l-5-5"/></svg>';

  function iconFor(p, sel){
    var inner = p.logoUrl
      ? '<img src="' + p.logoUrl + '"/>'
      : '<span class="pin-initial">' + ((p.name || 'B').charAt(0).toUpperCase()) + '</span>';
    var v = p.verified ? '<div class="v">' + checkSvg + '</div>' : '';
    return L.divIcon({
      className: '',
      iconSize: [34, 44],
      iconAnchor: [17, 44],
      html: '<div class="gpin' + (sel ? ' sel' : '') + '" style="--c:' + p.color + '">'
          +   '<div class="pin-head"><div class="pin-inner">' + inner + '</div></div>'
          +   v
          + '</div>'
    });
  }

  var bounds = [];
  pins.forEach(function(p){
    var m = L.marker([p.lat, p.lng], { icon: iconFor(p, p.id === selId) }).addTo(map);
    m.on('click', function(){
      selectPin(p.id, false);
      post({ type: 'select', id: p.id });
    });
    markers[p.id] = { m: m, p: p };
    bounds.push([p.lat, p.lng]);
  });

  if (me) {
    L.marker([me.lat, me.lng], {
      icon: L.divIcon({
        className: '',
        iconSize: [18, 18],
        iconAnchor: [9, 9],
        html: '<div class="me"><div class="ring"></div></div>'
      }),
      interactive: false,
      zIndexOffset: -100
    }).addTo(map);
  }

  if (bounds.length > 1) {
    map.fitBounds(bounds, { padding: [50, 50], maxZoom: 12 });
  } else if (bounds.length === 1) {
    map.setView(bounds[0], 12);
  }

  function selectPin(id, fly){
    Object.keys(markers).forEach(function(k){
      var it = markers[k];
      it.m.setIcon(iconFor(it.p, k === id));
    });
    selId = id;
    if (fly && markers[id]) {
      map.flyTo([markers[id].p.lat, markers[id].p.lng], Math.max(map.getZoom(), 12), { duration: 0.45 });
    }
  }

  window.__recenter = function(lat, lng, zoom){
    map.flyTo([lat, lng], zoom || 11, { duration: 0.5 });
  };
  window.__setMode = function(newMode){
    if (TILES[newMode]) {
      tile.setUrl(TILES[newMode].url);
    }
    if (newMode === 'dark') {
      document.body.classList.add('dark-mode');
    } else {
      document.body.classList.remove('dark-mode');
    }
  };
  window.__select = function(id){
    selectPin(id, true);
  };
  post({ type: 'ready' });
</script>
</body>
</html>`;
}

/**
 * Single-pin picker map for the business location editor.
 *
 * Distinct from `buildMapHtml`, which renders many read-only directory pins.
 * Here there is exactly one draggable marker: tapping the map moves it, and
 * dragging it fine-tunes the position. Both post `{ type:'pin', lat, lng }` so
 * the RN side can reverse-geocode the new spot.
 *
 * `window.__setPin(lat, lng)` lets the RN side push a pin set by GPS or address
 * search back into the map without a reload.
 */
export function buildPinPickerHtml(
  pin: { lat: number; lng: number } | null,
  mode: "standard" | "dark",
): string {
  // No pin yet → frame the whole country so the first tap is easy to aim.
  const start = pin ?? { lat: 20.5937, lng: 78.9629 };
  const zoom = pin ? 15 : 4;
  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  html,body,#map{margin:0;height:100%;width:100%}
  body{background:${mode === "dark" ? "#0C0C0E" : "#E8EEF6"}}
  .leaflet-container{background:${mode === "dark" ? "#0C0C0E" : "#E8EEF6"}}
  .pin{width:34px;height:34px;position:relative}
  .pin .dot{position:absolute;inset:0;border-radius:50% 50% 50% 0;transform:rotate(-45deg);
    background:#8A6A1F;border:3px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.35)}
  .pin .hole{position:absolute;left:11px;top:11px;width:12px;height:12px;border-radius:50%;background:#fff}
  .hint{position:absolute;left:50%;transform:translateX(-50%);bottom:12px;z-index:500;
    font:600 12px -apple-system,system-ui,sans-serif;color:#fff;background:rgba(0,0,0,.62);
    padding:7px 12px;border-radius:999px;pointer-events:none}
</style>
</head>
<body>
<div id="map"></div>
<div class="hint" id="hint">Tap the map to place the pin</div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  var TILES = {
    standard: { url:'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png' },
    dark: { url:'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png' }
  };
  var map = L.map('map', { zoomControl: false, attributionControl: false })
    .setView([${start.lat}, ${start.lng}], ${zoom});
  var tile = L.tileLayer(TILES['${mode}'].url, { maxZoom: 19 }).addTo(map);
  var post = function(o){ if(window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(o)); };
  var icon = L.divIcon({ className:'', iconSize:[34,34], iconAnchor:[17,34],
    html:'<div class="pin"><div class="dot"></div><div class="hole"></div></div>' });
  var marker = ${pin ? "L.marker([" + pin.lat + "," + pin.lng + "], { icon: icon, draggable: true }).addTo(map)" : "null"};
  var hint = document.getElementById('hint');

  function hideHint(){ if (hint) hint.style.display = 'none'; }
  if (marker) hideHint();

  function bind(m){
    m.on('dragend', function(){
      var ll = m.getLatLng();
      post({ type:'pin', lat: ll.lat, lng: ll.lng });
    });
  }
  if (marker) bind(marker);

  function place(lat, lng, silent){
    if (marker) { marker.setLatLng([lat, lng]); }
    else { marker = L.marker([lat, lng], { icon: icon, draggable: true }).addTo(map); bind(marker); }
    hideHint();
    if (!silent) post({ type:'pin', lat: lat, lng: lng });
  }

  map.on('click', function(e){ place(e.latlng.lat, e.latlng.lng, false); });

  // Pushed in from RN after a GPS fix or an address search.
  window.__setPin = function(lat, lng, zoomTo){
    place(lat, lng, true);
    map.flyTo([lat, lng], zoomTo || Math.max(map.getZoom(), 15), { duration:.5 });
  };
  window.__setMode = function(m){ tile.setUrl(TILES[m].url); };
  post({ type:'ready' });
</script>
</body>
</html>`;
}

/* ------------------------------ team roster ------------------------------ */

export type BusinessTeamMember = {
  id: string;
  name: string;
  role: string;
  profileId?: string;
  avatarUrl?: string;
};

/**
 * Real team roster from `business_team`, joined onto profiles for avatars.
 *
 * Added because the business profile rendered a hardcoded list of four invented
 * employees on EVERY business — fabricated people attributed to real companies.
 */
export async function fetchBusinessTeam(businessId: string): Promise<BusinessTeamMember[]> {
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(businessId)) return [];
  const { data: rows } = await supabase
    .from("business_team")
    .select("id, profile_id, name, role")
    .eq("business_id", businessId);
  if (!rows?.length) return [];

  const ids = rows
    .map((r) => (r as { profile_id?: string }).profile_id)
    .filter((v): v is string => typeof v === "string" && v.length > 0);
  let byId = new Map<string, Record<string, unknown>>();
  if (ids.length) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, name, role, avatar_url")
      .in("id", ids);
    byId = new Map(
      (profiles ?? []).map((p) => [
        String((p as { id: string }).id),
        p as Record<string, unknown>,
      ]),
    );
  }

  return rows.map((r) => {
    const row = r as { id: string; profile_id?: string; name?: string; role?: string };
    const p = row.profile_id ? byId.get(row.profile_id) : undefined;
    return {
      id: String(row.id),
      // The row's own name/role win; the linked profile is the fallback.
      name: (row.name && String(row.name)) || (p?.name ? String(p.name) : "Team member"),
      role: (row.role && String(row.role)) || (p?.role ? String(p.role) : ""),
      profileId: row.profile_id,
      avatarUrl: p?.avatar_url ? String(p.avatar_url) : undefined,
    };
  });
}
