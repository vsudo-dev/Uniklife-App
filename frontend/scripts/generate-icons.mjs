/**
 * Generates both icon shims from the `reicon` package.
 *
 *   node frontend/scripts/generate-icons.mjs
 *
 * WHY THIS IS A SCRIPT AND NOT 177 EDITS
 *
 * Both platforms funnel every glyph through ONE file that re-exports icons
 * under the names the call sites already use. Changing icon set therefore means
 * regenerating that file: imports, props and size classes everywhere else stay
 * exactly as they were. This is the second set to pass through the arrangement.
 *
 * WHERE THE VOCABULARIES DISAGREE
 *
 * Icon sets are not one-to-one. `MAP` names every substitution explicitly, so
 * the places where we asked for one thing and drew another are a list somebody
 * can read, rather than a surprise in the UI. Anything with no honest
 * equivalent is reported and left to a human.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath as __toPath } from "node:url";
// Paths below are relative to frontend/ — pin the cwd so this runs from anywhere.
process.chdir(__toPath(new URL("..", import.meta.url)));


const ICON_DIR = 'node_modules/reicon-react/icons';

const kebab = (s) =>
  s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').toLowerCase();

/* ── The bank: every reicon glyph, outline and filled ─────────────────────── */
const bank = new Map();
for (const f of fs.readdirSync(ICON_DIR)) {
  if (!f.endsWith('.js')) continue;
  const src = fs.readFileSync(path.join(ICON_DIR, f), 'utf8');
  // Each variant is its own template literal; some glyphs list F before O, so
  // match each one on its own rather than relying on the order.
  const o = src.match(/\bO:\s*`([^`]*)`/);
  const fm = src.match(/\bF:\s*`([^`]*)`/);
  if (!o && !fm) continue;
  bank.set(kebab(f.replace(/\.js$/, '')), {
    O: (o ? o[1] : fm[1]).trim(),
    F: (fm ? fm[1] : o[1]).trim(),
  });
}

/* ── Web: Lucide-named exports ────────────────────────────────────────────── */

const MAP = {
  ArrowLeftRight: 'arrow-swap-horizontal', ArrowUpDown: 'sort-down-up', BadgeCheck: 'verify',
  BarChart3: 'chart-bar', Blocks: 'grid', Bot: 'cpu', CalendarClock: 'calendar',
  Captions: 'subtitles', Cast: 'screen-share', CheckCheck: 'check-read', CheckCircle2: 'check-circle',
  CircleCheck: 'check-circle', CircleHelp: 'help-circle', CloudOff: 'cloud-x',
  Contact: 'user', CornerDownLeft: 'undo', Crosshair: 'crosshairs', Ellipsis: 'more-h',
  ExternalLink: 'arrow-up-right-square', Factory: 'industry', FileArchive: 'file-zip',
  FileAudio: 'music-note', FileImage: 'image', FileSpreadsheet: 'file-text', FileType: 'file-text',
  FileVideo: 'video', GalleryHorizontal: 'images', GalleryHorizontalEnd: 'images', Gem: 'diamonds',
  GitBranch: 'branch-down', GitMerge: 'branch-up', GripVertical: 'more-v-circle', Hash: 'hashtag',
  ImageIcon: 'image', IndianRupee: 'money', Infinity: 'infinite', Info: 'info-circle', KeyRound: 'key',
  Landmark: 'bank', Languages: 'translate', LayoutDashboard: 'layout', LayoutGrid: 'grid',
  LayoutList: 'checklist', LayoutTemplate: 'layout', LifeBuoy: 'lifebuoy', Loader2: 'loader', LogIn: 'login', LogOut: 'logout', Mail: 'envelope',
  MailOpen: 'envelope-open', MailX: 'envelope', MapPin: 'location', MapPinned: 'map',
  Megaphone: 'bullhorn',
  MessageSquare: 'chat-dots', MessageCircle: 'chat-round-dots',
  MessageSquarePlus: 'chat-plus', MessageSquareWarning: 'chat-square',
  MessagesSquare: 'chat-square',
  Minimize2: 'minimize', MonitorSmartphone: 'monitor-phone',
  MoreHorizontal: 'more-h', MousePointerClick: 'mouse', MousePointerSquareDashed: 'object-scan',
  Move: 'expand', Navigation: 'compass', Newspaper: 'document-text',
  PanelRightClose: 'sidebar-right', PanelRightOpen: 'sidebar-left', PartyPopper: 'confetti',
  Pencil: 'edit', PencilLine: 'pen-line', PictureInPicture: 'picture-frame',
  PictureInPicture2: 'picture-frame', PlugZap: 'plug', QrCode: 'qr', RefreshCw: 'refresh',
  RotateCcw: 'rotate-left', RotateCw: 'arrows-rotate', ScrollText: 'document-text',
  Share2: 'share', Shirt: 'tshirt', ShoppingBasket: 'basket-shopping', SkipForward: 'forward',
  Smartphone: 'mobile', Smile: 'emoji-happy', SquareDashed: 'object-scan', SunMoon: 'moon',
  ToggleLeft: 'toggle-off', ToggleRight: 'toggle-on', TrendingDown: 'trend-down',
  TrendingUp: 'trend-up', TriangleAlert: 'alert-triangle', Type: 'text-tool', Undo2: 'undo',
  UserCog: 'security-user', UserPlus: 'user-add', UserRound: 'user', UsersRound: 'group',
  Variable: 'code', Volume1: 'volume-low', Volume2: 'volume-high', Vote: 'revote',
  Webhook: 'link', Workflow: 'graph', Wrench: 'setting', Zap: 'flash',
  ZoomIn: 'search-zoom-in', ZoomOut: 'search-zoom-out',
};

/* The one glyph reicon does not have: an empty ring. Every reicon "circle" is a
   circle around some other mark, and the lesson list needs a bare one for "not
   started". Written out here and nowhere else. */
const HAND_DRAWN = {
  /* A brand mark cannot be substituted. Reicon carries almost no brand glyphs,
     and a generic link icon does not say "LinkedIn" to anybody, so the real
     mark stays. */
  Linkedin:
    '<path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.225 0z" fill="currentColor"/>',
  Circle:
    '<path fill-rule="evenodd" clip-rule="evenodd" d="M12 3.75C7.44365 3.75 3.75 7.44365 3.75 12C3.75 16.5563 7.44365 20.25 12 20.25C16.5563 20.25 20.25 16.5563 20.25 12C20.25 7.44365 16.5563 3.75 12 3.75ZM2.25 12C2.25 6.61522 6.61522 2.25 12 2.25C17.3848 2.25 21.75 6.61522 21.75 12C21.75 17.3848 17.3848 21.75 12 21.75C6.61522 21.75 2.25 17.3848 2.25 12Z" fill="currentColor"/>',
};

/* Filled variants, deliberately limited to the toggled states that need them. */
const FILLED = new Set(['HeartFilled', 'BookmarkFilled', 'ThumbsUpFilled', 'StarFilled']);

/* Exports added beyond the names already in the web shim. */
const EXTRA_WEB = ['Hospital', 'Flask', 'Leaf', 'Airplane', ...FILLED];

export function resolveWeb(names) {
  const out = [];
  const missing = [];
  for (const n of names) {
    if (HAND_DRAWN[n]) {
      out.push([n, 'hand-drawn', { O: HAND_DRAWN[n], F: HAND_DRAWN[n] }]);
      continue;
    }
    // `HeartFilled` and friends draw the base glyph's filled (F) variant, so a
    // saved/liked state can actually fill — a fill-* class cannot, because
    // every path sets its own fill.
    if (FILLED.has(n)) {
      const base = n.replace(/Filled$/, '');
      const want = MAP[base] ?? kebab(base);
      const hit = bank.get(want);
      if (hit) out.push([n, want + ' (filled)', { O: hit.F, F: hit.F }]);
      else missing.push(n);
      continue;
    }
    const want = MAP[n] ?? kebab(n);
    const hit = bank.get(want) ?? bank.get(kebab(n));
    if (hit) out.push([n, want, hit]);
    else missing.push(n);
  }
  return { out, missing };
}

/* ── Mobile: Ionicons-style kebab names ───────────────────────────────────── */

/**
 * Ionicons names carry a variant suffix and a house dialect. Strip the suffix,
 * then try the dialect translations, then give up honestly.
 */
const ION_ALIAS = {
  'checkmark': 'check', 'checkmark-circle': 'check-circle', 'checkmark-done': 'double-check',
  'close': 'x', 'close-circle': 'x-circle', 'ellipsis-horizontal': 'more-h',
  'ellipsis-vertical': 'more-v-circle', 'chevron-back': 'angle-left',
  'chevron-forward': 'angle-right', 'chevron-up': 'angle-up', 'chevron-down': 'angle-down',
  'arrow-back': 'arrow-left', 'arrow-forward': 'arrow-right', 'trash': 'trash-bin',
  'create': 'edit', 'pencil': 'edit', 'mail': 'envelope', 'call': 'phone',
  'videocam': 'video', 'camera': 'camera', 'image': 'image', 'images': 'images',
  'person': 'user', 'people': 'group', 'person-circle': 'profile-circle',
  'home': 'home', 'search': 'search', 'settings': 'setting', 'options': 'setting',
  'notifications': 'bell', 'bookmark': 'bookmark', 'heart': 'heart', 'star': 'star',
  'share-social': 'share', 'link': 'link', 'lock-closed': 'lock', 'lock-open': 'unlock',
  'eye': 'eye', 'eye-off': 'eye-slash', 'time': 'clock', 'calendar': 'calendar',
  'location': 'location', 'map': 'map', 'card': 'credit-card', 'cash': 'money',
  'wallet': 'wallet', 'cart': 'cart', 'bag': 'bag', 'gift': 'gift', 'flash': 'flash',
  'flashlight': 'flashlight', 'keypad': 'grid', 'grid': 'grid', 'list': 'checklist',
  'menu': 'menu', 'filter': 'filter', 'download': 'download', 'cloud-upload': 'cloud-upload',
  'document': 'document', 'document-text': 'document-text', 'folder': 'folder',
  'chatbubble': 'chat', 'chatbubbles': 'chat-square', 'send': 'send', 'attach': 'paperclip',
  'mic': 'microphone', 'mic-off': 'microphone-slash', 'play': 'play', 'pause': 'pause',
  'stop': 'stop', 'play-circle': 'play-circle', 'pause-circle': 'pause-circle',
  'volume-high': 'volume-high', 'volume-mute': 'volume-mute', 'refresh': 'refresh',
  'sync': 'refresh', 'add': 'plus', 'remove': 'minus', 'alert-circle': 'alert-circle',
  'information-circle': 'info-circle', 'help-circle': 'help-circle', 'warning': 'alert-triangle',
  'shield-checkmark': 'shield-check', 'globe': 'globe', 'business': 'building',
  'briefcase': 'briefcase', 'school': 'graduation-cap', 'trophy': 'trophy', 'ribbon': 'award',
  'rocket': 'rocket', 'bulb': 'bulb', 'sparkles': 'sparkles', 'trending-up': 'trend-up',
  'trending-down': 'trend-down', 'stats-chart': 'chart-bar', 'pie-chart': 'chart-pie',
  'bar-chart': 'chart-bar', 'pricetag': 'tag', 'pricetags': 'tags', 'ticket': 'ticket',
  'qr-code': 'barcode', 'scan': 'scan', 'log-out': 'logout', 'log-in': 'login',
  'open': 'arrow-up-right-square', 'exit': 'logout', 'copy': 'copy', 'clipboard': 'clipboard',
  'save': 'save', 'print': 'printer', 'phone-portrait': 'mobile', 'desktop': 'monitor',
  'laptop': 'laptop', 'wifi': 'wifi', 'bluetooth': 'bluetooth', 'battery-half': 'battery',
  'moon': 'moon', 'sunny': 'sun', 'color-palette': 'palette', 'brush': 'brush',
  'construct': 'setting', 'build': 'setting', 'hammer': 'sledgehammer', 'flame': 'fire',
  'water': 'drop', 'leaf': 'leaf', 'paw': 'paw', 'football': 'ball-football',
  'musical-notes': 'music', 'headset': 'headphones', 'radio': 'radio', 'tv': 'tv',
  'game-controller': 'gamepad', 'restaurant': 'restaurant', 'cafe': 'coffee',
  'car': 'car', 'airplane': 'airplane', 'train': 'train', 'bicycle': 'bicycle',
  'medical': 'medical', 'fitness': 'fitness', 'nutrition': 'nutrition', 'body': 'user',
  // Second pass, from the glyph names actually found in this codebase.
  'analytics': 'chart-bar', 'apps': 'grid', 'bag-handle': 'bag', 'calendar-clear': 'calendar',
  'calendar-number': 'calendar', 'chatbubble-ellipses': 'chat-dots', 'checkbox': 'check-square',
  'checkmark-done': 'verify', 'cloud-offline': 'cloud', 'contract': 'minimize', 'cube': 'box',
  'diamond': 'diamonds', 'document-attach': 'paperclip', 'enter': 'login',
  'finger-print': 'finger-scan', 'funnel': 'filter', 'happy': 'emoji-happy',
  'hardware-chip': 'cpu', 'locate': 'crosshairs', 'logo-instagram': 'instagram',
  'logo-youtube': 'play-circle', 'megaphone': 'speaker', 'newspaper': 'document-text',
  'pin': 'location', 'planet': 'globe', 'reader': 'document-text', 'receipt': 'bill',
  'repeat': 'refresh', 'resize': 'expand', 'sad': 'emoji-sad', 'shuffle': 'shuffle',
  'sparkles': 'sparkles', 'stopwatch': 'timer', 'storefront': 'shop',
  'swap-horizontal': 'arrow-swap-horizontal', 'thumbs-down': 'dislike', 'thumbs-up': 'like',
  'today': 'calendar', 'toggle': 'toggle-on', 'unlink': 'link-slash',
  'chatbubble-outline': 'chat', 'chatbox': 'chat', 'chatbox-ellipses': 'chat-dots',
};

export function resolveIonic(names) {
  const out = new Map();
  const missing = [];
  for (const raw of names) {
    const base = raw.replace(/-(outline|sharp)$/, '');
    const filled = !/-outline$/.test(raw);
    const want = ION_ALIAS[base] ?? base;
    const hit = bank.get(want) ?? bank.get(base);
    if (hit) out.set(raw, filled ? hit.F : hit.O);
    else missing.push(raw);
  }
  return { out, missing };
}

export { bank, kebab, MAP, HAND_DRAWN };

/* ── Turning raw SVG into JSX ──────────────────────────────────────────────
   React rejects kebab-case SVG attributes, and `next build` will not catch it:
   the JSX compiles, then warns at runtime. So the conversion is generic rather
   than a list of the attributes we happened to hit — reicon uses stroke-width,
   stroke-linecap, stroke-linejoin, stroke-miterlimit and clip-path today, and
   the next glyph added upstream may use another.

   The ids are the subtler problem. Three glyphs define a <clipPath id="…"> and
   reference it with url(#…). Those ids are identical across icons, so two of
   them on one page means the second silently wins and one icon clips wrongly.
   Each icon gets its own prefix. */
export function toJsx(markup, iconName) {
  let out = markup;

  // camelCase every attribute except the ones the DOM really does spell with a
  // dash.
  out = out.replace(/(\s)([a-z]+(?:-[a-z]+)+)=/g, (m, ws, attr) => {
    if (attr.startsWith('data-') || attr.startsWith('aria-')) return m;
    return ws + attr.replace(/-([a-z])/g, (_, c) => c.toUpperCase()) + '=';
  });

  // Namespace ids so two icons cannot fight over one.
  const slug = iconName.replace(/[^A-Za-z0-9]/g, '');
  out = out.replace(/id="([^"]+)"/g, (_, id) => `id="${slug}_${id}"`);
  out = out.replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${slug}_${id})`);

  return out;
}

/* ── Writing the web shim ──────────────────────────────────────────────────
   Run directly, this rewrites src/components/ui/icons.tsx: the hand-written
   preamble (types and the `icon` wrapper) is kept as it is, and every export
   below it is regenerated from the bank. The name list is the shim's own
   current exports plus EXTRA_WEB, so a name can be added but never dropped. */
const WEB_FILE = 'src/components/ui/icons.tsx';
if (process.argv[1] && __toPath(import.meta.url) === path.resolve(process.argv[1])) {
  const current = fs.readFileSync(WEB_FILE, 'utf8');
  const cut = current.search(/^export const \w+: LucideIcon = \(p\)/m);
  if (cut < 0) throw new Error(`no generated exports found in ${WEB_FILE}`);
  const preamble = current.slice(0, cut);
  const names = new Set([...current.matchAll(/^export const (\w+): LucideIcon = \(p\)/gm)].map((m) => m[1]));
  for (const n of EXTRA_WEB) names.add(n);
  const { out, missing } = resolveWeb([...names].sort());
  const lines = out.map(([n, , glyph]) => {
    const jsx = toJsx(glyph.O, n).replace(/\s*\n\s*/g, ' ');
    return `export const ${n}: LucideIcon = (p) => icon(p, <>${jsx}</>);`;
  });
  fs.writeFileSync(WEB_FILE, preamble + lines.join('\n') + '\n');
  console.log(`${WEB_FILE}: ${out.length} icons`);
  if (missing.length) console.log(`no glyph for: ${missing.join(', ')}`);
}
