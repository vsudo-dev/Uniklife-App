// Tests for lib/secure-refresh.ts — the timed token refresh for encrypted lessons.
// The app has no test runner, so run with Node's built-in one (tsx reads the .ts):
//   cd backend/media-worker && node --import tsx --test ../../mobile/scripts/secure-refresh.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createSecureRefresher,
  MIN_GAP_BETWEEN_ERROR_REFRESHES_MS,
  RETRY_AFTER_BLIP_S,
} from "../lib/secure-refresh.ts";

/** A fake clock + timer: nothing fires until the test says so. */
function clock() {
  let t = 1_000_000;
  const timers = new Map();
  let id = 0;
  return {
    now: () => t,
    advance: (ms) => { t += ms; },
    setTimer: (fn, ms) => { id++; timers.set(id, { fn, ms }); return id; },
    clearTimer: (h) => { timers.delete(h); },
    pending: () => [...timers.values()],
    /** fire the earliest pending timer */
    async fire() {
      const [k, v] = [...timers.entries()][0] ?? [];
      if (k === undefined) throw new Error("no timer armed");
      timers.delete(k);
      v.fn();
      await new Promise((r) => setImmediate(r)); // let the async run() settle
      await new Promise((r) => setImmediate(r));
    },
  };
}

function fakePlayer({ time = 312.5, playing = true, replaceFails = false } = {}) {
  const calls = [];
  return {
    calls,
    currentTime: time,
    playing,
    play() { calls.push("play"); this.playing = true; },
    pause() { calls.push("pause"); this.playing = false; },
    async replaceAsync(src) {
      calls.push(["replace", src]);
      if (replaceFails) throw new Error("boom");
      this.currentTime = 0; // a fresh source starts at the beginning
    },
  };
}

const ok = (n = 1) => ({ ok: true, stream: { url: `https://media.test/lesson/master.m3u8?token=T${n}&embed=1`, refreshInSeconds: 1380 } });
const denied = (status = 403, message = "Enrol in this course to watch this lesson.") => ({ ok: false, status, message });
const blip = () => ({ ok: false, status: 0, message: "Couldn't reach the server. Check your connection." });

function make({ responses, player = fakePlayer(), current = () => true } = {}) {
  const c = clock();
  const fetched = [];
  const denials = [];
  const queue = [...responses];
  const r = createSecureRefresher({
    lessonId: "lesson-1",
    fetchStream: async (id) => { fetched.push(id); return queue.shift() ?? ok(99); },
    getPlayer: () => player,
    makeSource: (uri) => ({ uri, metadata: { title: "T" } }),
    isCurrent: current,
    onDenied: (m) => denials.push(m),
    now: c.now, setTimer: c.setTimer, clearTimer: c.clearTimer,
  });
  return { r, c, player, fetched, denials };
}

test("start arms one timer for the requested time", () => {
  const { r, c } = make({ responses: [] });
  r.start(1380);
  assert.equal(c.pending().length, 1);
  assert.equal(c.pending()[0].ms, 1380 * 1000);
});

test("refresh swaps the source in place, keeps position and playing state, and re-arms", async () => {
  const { r, c, player, fetched } = make({ responses: [ok(2)] });
  r.start(1380);
  await c.fire();
  assert.deepEqual(fetched, ["lesson-1"]);
  assert.equal(player.calls[0][0], "replace");
  assert.equal(player.calls[0][1].uri, "https://media.test/lesson/master.m3u8?token=T2&embed=1");
  assert.deepEqual(player.calls[0][1].metadata, { title: "T" }); // lock-screen info kept
  assert.equal(player.currentTime, 312.5); // restored after the swap
  assert.deepEqual(player.calls.slice(1), ["play"]); // was playing → keeps playing
  assert.equal(c.pending().length, 1);
  assert.equal(c.pending()[0].ms, 1380 * 1000); // re-armed with the server's refresh interval
});

test("a PAUSED lesson stays paused after the swap (position still restored)", async () => {
  const { r, c, player } = make({ responses: [ok()], player: fakePlayer({ playing: false, time: 90 }) });
  r.start(10);
  await c.fire();
  assert.equal(player.currentTime, 90);
  assert.ok(!player.calls.includes("play"));
});

test("access removed (403): pauses, says why, and stops for good", async () => {
  const { r, c, player, denials } = make({ responses: [denied(403)] });
  r.start(10);
  await c.fire();
  assert.deepEqual(player.calls, ["pause"]);
  assert.deepEqual(denials, ["Enrol in this course to watch this lesson."]);
  assert.equal(c.pending().length, 0); // no more timers
  r.retryNow(); // and an error-triggered retry does nothing either
  await new Promise((x) => setImmediate(x));
  assert.equal(c.pending().length, 0);
});

test("401 is treated like 403", async () => {
  const { r, c, denials } = make({ responses: [denied(401, "Sign in to watch this lesson.")] });
  r.start(10);
  await c.fire();
  assert.deepEqual(denials, ["Sign in to watch this lesson."]);
});

test("a network blip does NOT stop playback — it retries in 30 s and leaves the player alone", async () => {
  const { r, c, player, denials } = make({ responses: [blip(), ok(3)] });
  r.start(10);
  await c.fire();
  assert.deepEqual(denials, []);
  assert.deepEqual(player.calls, []); // untouched: current tokens may still be valid
  assert.equal(c.pending()[0].ms, RETRY_AFTER_BLIP_S * 1000);
  await c.fire(); // the retry succeeds
  assert.equal(player.calls[0][0], "replace");
});

test("a server error (5xx) is also just retried", async () => {
  const { r, c, denials } = make({ responses: [{ ok: false, status: 500, message: "x" }] });
  r.start(10);
  await c.fire();
  assert.deepEqual(denials, []);
  assert.equal(c.pending()[0].ms, RETRY_AFTER_BLIP_S * 1000);
});

test("player error → retryNow refreshes once, but never more than once per 20 s (no loop)", async () => {
  const { r, c, fetched } = make({ responses: [ok(1), ok(2), ok(3)] });
  r.start(1380);
  r.retryNow(); // first error: runs
  await new Promise((x) => setImmediate(x));
  await new Promise((x) => setImmediate(x));
  assert.equal(fetched.length, 1);
  r.retryNow(); // error again straight away: ignored
  c.advance(MIN_GAP_BETWEEN_ERROR_REFRESHES_MS - 1);
  r.retryNow(); // still inside the window: ignored
  await new Promise((x) => setImmediate(x));
  assert.equal(fetched.length, 1);
  c.advance(2);
  r.retryNow(); // window passed: runs
  await new Promise((x) => setImmediate(x));
  await new Promise((x) => setImmediate(x));
  assert.equal(fetched.length, 2);
});

test("an error while a refresh is already running does not start a second one", async () => {
  let release;
  const c = clock();
  let calls = 0;
  const r = createSecureRefresher({
    lessonId: "l",
    fetchStream: () => { calls++; return new Promise((res) => { release = () => res(ok()); }); },
    getPlayer: () => fakePlayer(),
    makeSource: (uri) => ({ uri }),
    isCurrent: () => true,
    onDenied: () => {},
    now: c.now, setTimer: c.setTimer, clearTimer: c.clearTimer,
  });
  r.start(5);
  c.fire();
  await new Promise((x) => setImmediate(x));
  c.advance(60_000);
  r.retryNow(); // gap is fine, but one is in flight
  await new Promise((x) => setImmediate(x));
  assert.equal(calls, 1);
  release();
});

test("when another lesson has been opened (isCurrent false) nothing happens", async () => {
  let current = true;
  const { r, c, fetched, player } = make({ responses: [ok()], current: () => current });
  r.start(10);
  current = false;
  await c.fire();
  assert.equal(fetched.length, 0);
  assert.deepEqual(player.calls, []);
});

test("stop() cancels the timer", () => {
  const { r, c } = make({ responses: [] });
  r.start(100);
  r.stop();
  assert.equal(c.pending().length, 0);
});

test("a result that lands after stop() is ignored (lesson closed mid-request)", async () => {
  let release;
  const c = clock();
  const player = fakePlayer();
  let current = true;
  const r = createSecureRefresher({
    lessonId: "l",
    fetchStream: () => new Promise((res) => { release = () => res(ok()); }),
    getPlayer: () => player,
    makeSource: (uri) => ({ uri }),
    isCurrent: () => current,
    onDenied: () => {},
    now: c.now, setTimer: c.setTimer, clearTimer: c.clearTimer,
  });
  r.start(5);
  c.fire();
  await new Promise((x) => setImmediate(x));
  r.stop();
  current = false;
  release();
  await new Promise((x) => setImmediate(x));
  await new Promise((x) => setImmediate(x));
  assert.deepEqual(player.calls, []);
  assert.equal(c.pending().length, 0);
});

test("if swapping the source throws, position is still restored and a new refresh is armed", async () => {
  const { r, c, player } = make({ responses: [ok()], player: fakePlayer({ replaceFails: true }) });
  r.start(10);
  await c.fire();
  assert.equal(player.currentTime, 312.5); // the failed replace left currentTime alone; we re-assert it
  assert.equal(c.pending().length, 1);
});

test("no player yet: still re-arms (and does not crash)", async () => {
  const c = clock();
  const r = createSecureRefresher({
    lessonId: "l",
    fetchStream: async () => ok(),
    getPlayer: () => null,
    makeSource: (uri) => ({ uri }),
    isCurrent: () => true,
    onDenied: () => {},
    now: c.now, setTimer: c.setTimer, clearTimer: c.clearTimer,
  });
  r.start(5);
  await c.fire();
  assert.equal(c.pending().length, 1);
});
