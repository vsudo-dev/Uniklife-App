"use client";

import { useEffect, useState } from "react";
import { Logo } from "@/components/layout/logo";

/** A short product boot sequence that never holds up authentication. */
export function AuthSplash() {
  const [leaving, setLeaving] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const leave = window.setTimeout(() => setLeaving(true), 480);
    const hide = window.setTimeout(() => setHidden(true), 780);
    return () => { window.clearTimeout(leave); window.clearTimeout(hide); };
  }, []);

  if (hidden) return null;
  return (
    <div className={`ub-auth-splash ${leaving ? "is-leaving" : ""}`} aria-label="Loading Uniklife">
      <div className="ub-auth-splash-orbit" aria-hidden><i /><i /><i /></div>
      <div className="ub-auth-splash-mark"><Logo size={52} /></div>
      <p className="ub-auth-splash-word">Unik<span>life</span></p>
      <div className="ub-auth-splash-track" aria-hidden><i /></div>
      <p className="ub-auth-splash-status">Preparing your business network</p>
    </div>
  );
}
