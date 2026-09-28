"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  MessageCircle,
  Play,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  UserCheck,
  Users,
  Video,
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
  { label: "Live masterclasses", description: "Venu Kalyan guiding business owners at a live event", src: "/images/auth/venu-stage.webp", Icon: BookOpen },
  { label: "Online learning", description: "Venu Kalyan teaching an online business class", src: "/images/auth/venu-online.webp", Icon: Video },
  { label: "Business workshops", description: "Venu Kalyan guiding a small-group workshop", src: "/images/auth/venu-workshop.webp", Icon: Users },
  { label: "Personal guidance", description: "Venu Kalyan mentoring a business owner", src: "/images/auth/venu-mentoring.webp", Icon: MessageCircle },
];

/* What the platform is, in four tiles. Platform colours only: navy, gold,
   and the programme-level hues from src/lib/uniklife.ts. */
const features = [
  { label: "Live Masterclasses", Icon: Play, tone: "#14406E" },
  { label: "Structured Courses", Icon: BookOpen, tone: "#8A6A1F" },
  { label: "Supportive Community", Icon: Users, tone: "#0D9488" },
  { label: "Growth Path", Icon: TrendingUp, tone: "#7C3AED" },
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
      <div className={styles.ring2} />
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
      <p className={styles.script}>
        <span>Learn</span>
        <span>Connect</span>
        <span>Grow</span>
        <span>Belong</span>
      </p>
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
          {i === levels.length - 1 ? <em aria-hidden>♛</em> : null}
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
      <span className={styles.trustIcon} aria-hidden><Users size={20} /></span>
      <div className={styles.trustCopy}>
        <p>Trusted by <b>{n}+ business owners</b></p>
        <span>Telugu entrepreneurs, creators &amp; professionals</span>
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
  const [hover, setHover] = useState(false);
  const [active, setActive] = useCycle(scenes.length, SCENE_MS, hover || reduce);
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
        <p className={styles.pillars} aria-hidden>
          <span>Learn</span><span>Connect</span><span>Grow</span><span>Belong</span>
        </p>
      </header>

      <Portrait active={active} />

      <div className={styles.storyBody}>
        <p className={styles.eyebrow}>YOUR SPACE TO KEEP GROWING</p>
        <h2>Learn with guidance.<br /><span>Grow with community.</span></h2>
        <p className={styles.description}>
          Courses, live sessions, events, discussions and real conversations. A place to move your business forward, together.
        </p>

        <ul className={styles.features}>
          {features.map(({ label, Icon, tone }, i) => (
            <li key={label} style={{ "--t": tone, "--i": i } as React.CSSProperties}>
              <span className={styles.featureIcon}><Icon size={20} aria-hidden /></span>
              <span>{label}</span>
            </li>
          ))}
        </ul>

        <TrustBanner />

        <div
          className={styles.glass}
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
        >
          <div className={styles.glassMain}>
            <div className={styles.strip} role="tablist" aria-label="Learning formats">
              {scenes.map((s, i) => (
                <button
                  key={s.src}
                  type="button"
                  role="tab"
                  aria-selected={i === active}
                  aria-label={s.label}
                  className={`${styles.tile} ${i === active ? styles.tileOn : ""}`}
                  onClick={() => setActive(i)}
                >
                  <img src={s.src} alt="" width={160} height={160} loading="lazy" decoding="async" />
                  {i === active ? (
                    <span className={styles.tilePlay} aria-hidden><Play size={14} /></span>
                  ) : null}
                  {i === active && !reduce && !hover ? (
                    <i className={styles.tileTimer} style={{ animationDuration: `${SCENE_MS}ms` }} key={active} />
                  ) : null}
                </button>
              ))}
            </div>
            <div className={styles.glassFoot}>
              <p className={styles.quote}>“Real people. Real conversations. Real growth.”</p>
              <p className={styles.nowShowing} key={current.label} aria-live="polite">
                <current.Icon size={14} aria-hidden /> {current.label}
              </p>
            </div>
          </div>
        </div>
        <LevelPath reduce={reduce} />
      </div>

      <p className={styles.signature}>Built for learning. Made for belonging.</p>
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
