"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Video, Users, MessageCircle } from "lucide-react";
import { StoreHydrator } from "@/components/layout/store-hydrator";
import { ConfirmHost } from "@/components/ui/confirm-dialog";
import { Toaster } from "@/components/ui/toaster";
import { AuthFooter } from "./auth-card";
import styles from "./learning-login-shell.module.css";

const scenes = [
  { label: "Live masterclasses", description: "Venu Kalyan guiding business owners at a live event", Icon: BookOpen },
  { label: "Online learning", description: "Venu Kalyan teaching an online business class", Icon: Video },
  { label: "Business workshops", description: "Venu Kalyan guiding a small-group workshop", Icon: Users },
  { label: "Personal guidance", description: "Venu Kalyan mentoring a business owner", Icon: MessageCircle },
];

/** Only login changes; registration and recovery retain their existing shells. */
export function LearningLoginShell({ children, loginContent }: { children: ReactNode; loginContent: ReactNode }) {
  const pathname = usePathname();
  if (pathname !== "/login") return children;
  return <div className={styles.shell}>
    <StoreHydrator />
    <section className={styles.story} aria-label="Learning with Venu Kalyan">
      <Link href="/" className={styles.brand} aria-label="Uniklife home">
      {/* The real mark, not a stock book glyph. The bundled file rather than the
         R2 copy: this renders before a session exists, on the slowest screen in
         the product, and a logo that waits on a network request shows an empty
         box on a cold load. */}
      <img src="/brand/uniklife-mark-transparent.png" alt="" width={44} height={44} className={styles.mark} />
      <span>Uniklife</span>
    </Link>
      <div className={styles.storyBody}>
        <p className={styles.eyebrow}>YOUR SPACE TO KEEP GROWING</p>
        <h2>Learn with guidance.<br /><span>Grow with community.</span></h2>
        <p className={styles.description}>Courses, live sessions and real conversations.<br />A place to move your business forward, together.</p>
        <div className={styles.collage}>
          {scenes.map(({ label, description, Icon }, index) => <figure className={styles.scene} key={label}>
            <div role="img" aria-label={description} className={styles.photo} style={{ backgroundPosition: `${index % 2 ? 100 : 0}% ${index > 1 ? 100 : 0}%` }} />
            <figcaption><Icon size={16} aria-hidden /><span>{label}</span></figcaption>
          </figure>)}
        </div>
      </div>
      <p className={styles.signature}>Built for learning. Made for belonging.</p>
    </section>
    <main className={styles.main} id="sign-in">
      <div className={styles.form}>
        {/* No "YOUR MEMBER SPACE" eyebrow: the left panel already says where
            you are, and the right panel was carrying four stacked lines of
            chrome before the first field. */}
        {loginContent}
        <AuthFooter />
      </div>
    </main>
    <Toaster /><ConfirmHost />
  </div>;
}
