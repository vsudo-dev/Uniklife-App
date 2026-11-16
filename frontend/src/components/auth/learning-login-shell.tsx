"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ShieldCheck,
  Smartphone,
  UserCheck,
} from "lucide-react";
import { StoreHydrator } from "@/components/layout/store-hydrator";
import { ConfirmHost } from "@/components/ui/confirm-dialog";
import { Toaster } from "@/components/ui/toaster";
import { AuthFooter } from "./auth-card";
import { supabase } from "@/lib/supabase/client";
import styles from "./learning-login-shell.module.css";

/* Four real photos, cut from the old 2×2 sheet (venu-learning-sheet.png,
   2 MB) into separate ~20–40 KB webp files. The large portrait shows the
   active one; the strip in the glass card below switches between them. */
const scenes = [
  { label: "Live masterclasses", description: "Venu Kalyan guiding business owners at a live event", src: "/images/auth/venu-stage.webp" },
  { label: "Online learning", description: "Venu Kalyan teaching an online business class", src: "/images/auth/venu-online.webp" },
  { label: "Business workshops", description: "Venu Kalyan guiding a small-group workshop", src: "/images/auth/venu-workshop.webp" },
  { label: "Personal guidance", description: "Venu Kalyan mentoring a business owner", src: "/images/auth/venu-mentoring.webp" },
];

/* The four programme levels shown here, in journey order, with the same
   colours the app uses for them. SIP is deliberately not shown. */
const levels = [
  { code: "BOSS", color: "#64748B", tag: "Starter" },
  { code: "UBM", color: "#2563EB", tag: "Level 2" },
  { code: "MSGB", color: "#0D9488", tag: "Level 3" },
  { code: "VKM", color: "#7C3AED", tag: "Highest" },
];

const SCENE_MS = 5200;
const LEVEL_MS = 2600;

function useReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduce(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduce;
}

/** Advances an index on a timer; pauses while hidden, hovered or reduced. */
function useCycle(length: number, ms: number, paused: boolean) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (paused) return;
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") setI((v) => (v + 1) % length);
    }, ms);
    return () => window.clearInterval(t);
  }, [length, ms, paused]);
  return [i, setI] as const;
}

/** The large portrait: the active scene, blended into the navy. */
function Portrait({ active }: { active: number }) {
  return (
    <div className={styles.portrait} aria-hidden>
      <div className={styles.ring} />
            {scenes.map((s, i) => (
        <img
          key={s.src}
          src={s.src}
          alt=""
          className={`${styles.portraitImg} ${i === active ? styles.portraitOn : ""}`}
          width={627}
          height={627}
          loading={i === 0 ? "eager" : "lazy"}
          decoding="async"
        />
      ))}
    </div>
  );
}

/**
 * The four programme levels on one line, BOSS (starter) → VKM (highest), in
 * the app's level colours. A soft highlight steps along it and rests on VKM.
 */
const CLIMB = [0, 1, 2, 3, 3];

function LevelPath({ reduce }: { reduce: boolean }) {
  const [beat] = useCycle(CLIMB.length, LEVEL_MS / 2, reduce);
  const active = reduce ? -1 : CLIMB[beat];
  return (
    <ol className={styles.path} aria-label="Programme levels, from BOSS (starter) to VKM (highest)">
      {levels.map((l, i) => (
        <li
          key={l.code}
          className={`${styles.pathStep} ${i === active ? styles.pathOn : ""}`}
          style={{ "--c": l.color } as React.CSSProperties}
        >
          <strong>{l.code}</strong>
        </li>
      ))}
    </ol>
  );
}

/* Tones for the initial circles — navy, gold and the level hues. */
const AVATAR_TONES = ["#14406E", "#8A6A1F", "#0D9488", "#2563EB", "#7C3AED", "#64748B"];

/**
 * "Trusted by N+ business owners". The number is the live member count
 * rounded DOWN to the hundred, and the circles are two-letter initials of
 * random real members (migration 0267) — never a made-up figure or stock
 * faces. Renders nothing until the numbers arrive, and nothing on failure.
 */
function TrustBanner() {
  const [stats, setStats] = useState<{ members: number; initials: string[] } | null>(null);
  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void supabase.rpc("public_community_stats").then(({ data }) => {
      const d = data as { members?: number; initials?: string[] } | null;
      if (alive && d && typeof d.members === "number" && d.members > 0) {
        setStats({ members: d.members, initials: (d.initials ?? []).slice(0, 10) });
      }
    }, () => {});
    return () => { alive = false; };
  }, []);
  if (!stats) return null;
  const n = stats.members.toLocaleString("en-IN");
  const short = stats.members >= 1000 ? `${Math.floor(stats.members / 100) / 10}K+` : `${n}+`;
  return (
    <div className={styles.trustBanner}>
      <div className={styles.trustCopy}>
        <p>Trusted by <b>{n}+ business owners</b></p>
        
      </div>
      <div className={styles.faces} aria-hidden>
        {stats.initials.map((ini, i) => (
          <i key={`${ini}-${i}`} style={{ "--t": AVATAR_TONES[i % AVATAR_TONES.length], "--i": i } as React.CSSProperties}>{ini}</i>
        ))}
        <em>{short}</em>
      </div>
    </div>
  );
}

function StoryPanel({ reduce }: { reduce: boolean }) {
  const [active, setActive] = useCycle(scenes.length, SCENE_MS, reduce);
  const current = scenes[active];
  return (
    <section className={styles.story} aria-label="Learning with Venu Kalyan">
      <header className={styles.top}>
        <Link href="/" className={styles.brand} aria-label="Uniklife home">
          {/* The bundled mark, not the R2 copy: this renders before a session
             exists, and a logo that waits on the network shows an empty box. */}
          <img src="/brand/uniklife-mark-transparent.png" alt="" width={44} height={44} className={styles.mark} />
          <span>Uniklife</span>
        </Link>
      </header>

      <Portrait active={active} />

      {/* Deliberately spare: one headline, one sentence, one proof line.
          The earlier panel stacked feature tiles, a photo strip, a quote, a
          script overlay and a signature on top of this, and read as busy. */}
      <div className={styles.storyBody}>
        <p className={styles.eyebrow}>Learn · Connect · Grow</p>
        <h2>Learn with guidance.<br /><span>Grow with community.</span></h2>
        <p className={styles.description}>
          Courses, live sessions, events and real conversations — one place to move your business forward.
        </p>
        <TrustBanner />
      </div>

      <footer className={styles.storyFoot}>
        <div className={styles.scenes} role="tablist" aria-label="Learning formats">
          {scenes.map((s, i) => (
            <button
              key={s.src}
              type="button"
              role="tab"
              aria-selected={i === active}
              aria-label={s.label}
              className={`${styles.sceneBar} ${i === active ? styles.sceneOn : ""}`}
              onClick={() => setActive(i)}
            >
              {i === active && !reduce ? (
                <i style={{ animationDuration: `${SCENE_MS}ms` }} key={active} />
              ) : null}
            </button>
          ))}
          <span className={styles.nowShowing} key={current.label} aria-live="polite">{current.label}</span>
        </div>
        <LevelPath reduce={reduce} />
      </footer>
    </section>
  );
}

/** Only login changes; registration and recovery retain their existing shells. */
export function LearningLoginShell({ children, loginContent }: { children: ReactNode; loginContent: ReactNode }) {
  const pathname = usePathname();
  const reduce = useReducedMotion();
  if (pathname !== "/login") return children;
  return <div className={styles.shell}>
    <StoreHydrator />
    <StoryPanel reduce={reduce} />
    <main className={styles.main} id="sign-in">
      <p className={styles.inviteNote}>Invite-only community</p>
      <div className={styles.formCard}>
        <div className={styles.form}>{loginContent}</div>
        <ul className={styles.trust}>
          <li><ShieldCheck size={18} aria-hidden /><span><b>Secure &amp; private</b>Your data is safe</span></li>
          <li><UserCheck size={18} aria-hidden /><span><b>Members only</b>Added by your programme</span></li>
          <li><Smartphone size={18} aria-hidden /><span><b>Learn anywhere</b>Web, iOS &amp; Android</span></li>
        </ul>
      </div>
      <div className={styles.footer}><AuthFooter /></div>
    </main>
    <Toaster /><ConfirmHost />
  </div>;
}
