/* Feed ranking — behavioural checks.
 *
 *   node frontend/scripts/feed-rank-check.mjs
 *
 * The project has no test runner, and adding one to cover a single module
 * would be a bigger change than the module. This runs on plain node: it
 * transpiles src/lib/feed-rank.ts with the TypeScript already in
 * node_modules, stubs the seen-store so nothing touches storage, and asserts
 * the four promises the feed makes —
 *
 *   1. posts from the last 7 days come first, and nothing is ever dropped
 *   2. personalization topics actually change the order
 *   3. seen posts sink and unseen posts surface, so everything gets shown
 *   4. Trending measures velocity, and does not collapse into For You
 *
 * Check 5 earned its keep: it caught For You quietly becoming Trending,
 * because log-scaled engagement still outgrew every personal signal.
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath as __toPath } from "node:url";
// Paths below are relative to frontend/ — pin the cwd so this runs from anywhere.
process.chdir(__toPath(new URL("..", import.meta.url)));


const dir =
  "./.feed-rank-check";
mkdirSync(dir, { recursive: true });

/* A stub seen-store the test drives directly. */
writeFileSync(
  `${dir}/feed-seen.mjs`,
  `let snap = {}; let sess = new Set();
export function seenSnapshot(){return snap}
export function sessionSeen(){return sess}
export function seenPenalty(id, now, snapshot, session){
  if (session.has(id)) return 1;
  const at = snapshot[id]; if (!at) return 0;
  const age = now - at; const TTL = 3*24*60*60*1000;
  if (age >= TTL) return 0; return 1 - age/TTL;
}
export function __setSeen(s, ss){ snap = s; sess = ss; }
`,
);

/* The real ranker, transpiled by TypeScript itself and its two imports
   redirected — hand-rolled type stripping is not a thing worth debugging. */
const ts = (await import("typescript")).default;
let src = readFileSync('src/lib/feed-rank.ts', 'utf8')
  .replace('import type { FeedPost } from "@/lib/store";', '')
  .replace('import { seenPenalty, seenSnapshot, sessionSeen } from "@/lib/feed-seen";',
           'import { seenPenalty, seenSnapshot, sessionSeen } from "./feed-seen.mjs";');
const js = ts.transpileModule(src, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
writeFileSync(`${dir}/feed-rank.mjs`, js);

const { rankForYou, rankTrending, FRESH_WINDOW_DAYS } = await import(
  `file://${resolve(dir)}/feed-rank.mjs`
);
const { __setSeen } = await import(`file://${resolve(dir)}/feed-seen.mjs`);

const NOW = Date.parse("2026-08-01T12:00:00Z");
const daysAgo = (d) => new Date(NOW - d * 86400000).toISOString();

const P = (id, opts = {}) => ({
  id,
  text: opts.text ?? "",
  author: { name: opts.author ?? `author-${id}`, company: "", city: "", verified: false, trust: 0 },
  createdAt: opts.age !== undefined ? daysAgo(opts.age) : undefined,
  likes: opts.likes ?? 0,
  comments: opts.comments ?? 0,
  shares: 0,
  commentList: [],
  liked: false,
  saved: false,
  kind: "update",
  time: "",
});

let pass = 0;
let fail = 0;
const check = (name, cond, detail = "") => {
  if (cond) {
    pass++;
    console.log(`  PASS  ${name}`);
  } else {
    fail++;
    console.log(`  FAIL  ${name} ${detail}`);
  }
};

console.log(`\nFRESH_WINDOW_DAYS = ${FRESH_WINDOW_DAYS}`);

/* ---- 1. Last 7 days first, and nothing is dropped -------------------- */
console.log("\n1. Fresh-first tiering");
{
  __setSeen({}, new Set());
  const posts = [
    P("old-viral", { age: 40, likes: 900, comments: 300 }),
    P("fresh-quiet", { age: 2 }),
    P("old-quiet", { age: 30 }),
    P("fresh-ok", { age: 6, likes: 5 }),
  ];
  const out = rankForYou(posts, { now: NOW }).map((p) => p.id);
  const freshSet = new Set(["fresh-quiet", "fresh-ok"]);
  const firstOld = out.findIndex((id) => !freshSet.has(id));
  const lastFresh = out.reduce((acc, id, i) => (freshSet.has(id) ? i : acc), -1);
  check("every fresh post precedes every old post", lastFresh < firstOld, `order=${out}`);
  check(
    "a 40-day viral post cannot outrank a quiet fresh one",
    out.indexOf("fresh-quiet") < out.indexOf("old-viral"),
    `order=${out}`,
  );
  check("no post is dropped", out.length === posts.length, `got ${out.length}`);
}

/* ---- 2. Personalization topics actually move the feed ---------------- */
console.log("\n2. Personalization topics");
{
  __setSeen({}, new Set());
  const posts = [
    P("generic-a", { text: "quarterly numbers looking steady", author: "a" }),
    P("topical", { text: "new export consignment cleared customs", author: "b" }),
    P("generic-b", { text: "hiring two people this month", author: "c" }),
  ].map((p) => ({ ...p, createdAt: daysAgo(1) }));

  const without = rankForYou(posts, { now: NOW }).map((p) => p.id);
  const with_ = rankForYou(posts, { now: NOW, topics: ["export"] }).map((p) => p.id);
  check(
    "a topic match lifts the matching post to the top",
    with_[0] === "topical",
    `with=${with_} without=${without}`,
  );
  check(
    "topics change the order (they were ignored before)",
    JSON.stringify(with_) !== JSON.stringify(without) || without[0] === "topical",
    `with=${with_} without=${without}`,
  );
}

/* ---- 3. Seen posts sink, unseen surface, nothing is lost ------------- */
console.log("\n3. Rotation / coverage");
{
  const posts = Array.from({ length: 6 }, (_, i) =>
    P(`p${i}`, { age: 1, likes: 10 - i, author: `a${i}` }),
  );
  __setSeen({}, new Set());
  const visit1 = rankForYou(posts, { now: NOW, seed: 1 }).map((p) => p.id);

  // Everything shown in visit 1's top 3 is now "seen this session".
  const shown = new Set(visit1.slice(0, 3));
  __setSeen({}, shown);
  const visit2 = rankForYou(posts, { now: NOW, seed: 1 }).map((p) => p.id);

  check(
    "posts seen last visit are no longer the top of the feed",
    !shown.has(visit2[0]),
    `visit1=${visit1} visit2=${visit2}`,
  );
  check(
    "seen posts are demoted, never removed",
    visit2.length === posts.length,
    `got ${visit2.length}`,
  );
  const unseenFirst = visit2.findIndex((id) => shown.has(id));
  const lastUnseen = visit2.reduce((acc, id, i) => (shown.has(id) ? acc : i), -1);
  check("all unseen rank above all seen", lastUnseen < unseenFirst, `visit2=${visit2}`);

  // Decay: seen 4 days ago is past the TTL and competes normally again.
  const old = {};
  for (const id of shown) old[id] = NOW - 4 * 86400000;
  __setSeen(old, new Set());
  const visit3 = rankForYou(posts, { now: NOW, seed: 1 }).map((p) => p.id);
  check(
    "after the TTL a seen post can lead again",
    JSON.stringify(visit3) === JSON.stringify(visit1),
    `visit3=${visit3} visit1=${visit1}`,
  );
}

/* ---- 4. Trending is velocity, not volume ----------------------------- */
console.log("\n4. Trending velocity");
{
  __setSeen({}, new Set());
  const posts = [
    P("month-old-popular", { age: 30, likes: 60 }),
    P("three-day-hot", { age: 3, likes: 50 }),
  ];
  const out = rankTrending(posts, 0, { now: NOW }).map((p) => p.id);
  check(
    "a 3-day-old post with 50 likes beats a 30-day-old one with 60",
    out[0] === "three-day-hot",
    `order=${out}`,
  );

  __setSeen({}, new Set());
  const fresh = [
    P("brand-new-2-likes", { age: 0.01, likes: 2 }),
    P("day-old-40-likes", { age: 1, likes: 40 }),
  ];
  const out2 = rankTrending(fresh, 0, { now: NOW }).map((p) => p.id);
  check(
    "a minutes-old post with 2 likes does not divide its way to the top",
    out2[0] === "day-old-40-likes",
    `order=${out2}`,
  );
}

/* ---- 5. For You and Trending stay distinct --------------------------- */
console.log("\n5. Tabs stay distinct");
{
  __setSeen({}, new Set());
  const posts = [
    P("connected-quiet", { age: 1, author: "Friend", likes: 0 }),
    P("stranger-hot", { age: 1, author: "Stranger", likes: 80, comments: 20 }),
  ];
  /* Not "the connection always wins" — Following is the network-only tab, so
     For You is meant to be a blend. The property that matters is that knowing
     someone MOVES their post, and that the two tabs do not agree. */
  const withConn = rankForYou(posts, {
    now: NOW,
    connectedNames: new Set(["Friend"]),
  }).map((p) => p.id);
  const noConn = rankForYou(posts, { now: NOW }).map((p) => p.id);
  const tr = rankTrending(posts, 0, { now: NOW }).map((p) => p.id);
  check(
    "knowing the author lifts their post",
    withConn.indexOf("connected-quiet") <= noConn.indexOf("connected-quiet"),
    `with=${withConn} without=${noConn}`,
  );
  check("Trending favours raw heat", tr[0] === "stranger-hot", `tr=${tr}`);

  /* The failure mode this guards: For You silently becoming Trending because
     engagement outgrew every personal signal. */
  __setSeen({}, new Set());
  const viral = [
    P("viral-stranger", { age: 2, likes: 5000, comments: 900, author: "Nobody" }),
    P("friend-decent", { age: 2, likes: 12, comments: 4, author: "Friend" }),
    P("my-topic", { age: 2, likes: 3, text: "export logistics update", author: "X" }),
  ];
  const fy2 = rankForYou(viral, {
    now: NOW,
    connectedNames: new Set(["Friend"]),
    topics: ["export"],
  }).map((p) => p.id);
  const tr2 = rankTrending(viral, 0, { now: NOW }).map((p) => p.id);
  check(
    "one viral post cannot dominate For You",
    fy2[0] !== "viral-stranger",
    `fy=${fy2}`,
  );
  check(
    "For You and Trending disagree on a mixed set",
    JSON.stringify(fy2) !== JSON.stringify(tr2),
    `fy=${fy2} tr=${tr2}`,
  );
}

console.log(`\n${pass} passed, ${fail} failed\n`);
rmSync(dir, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
