"use client";

import { useEffect, useRef, useState } from "react";
import { driveCall } from "@/lib/google-drive-client";

/* OAuth redirect target (set GOOGLE_OAUTH_REDIRECT_URI to https://<app>/google-drive/callback).
   This page only forwards `code` + `state` to the google-drive function, which verifies the state is
   bound to THIS signed-in staff user, then tells the opener window and closes. Nothing here can be
   steered to another URL: the redirect target is fixed in the function's env. */
export default function GoogleDriveCallback() {
  const [msg, setMsg] = useState("Finishing Google connection…");
  const [bad, setBad] = useState(false);
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const q = new URLSearchParams(window.location.search);
    const code = q.get("code");
    const state = q.get("state");
    const tell = (ok: boolean) => {
      try {
        window.opener?.postMessage({ type: "google-drive-connected", ok }, window.location.origin);
      } catch { /* opener gone */ }
    };
    if (q.get("error") || !code || !state) {
      setBad(true);
      setMsg(q.get("error") === "access_denied" ? "Google access was not granted." : "This link is incomplete. Close this window and try again.");
      tell(false);
      return;
    }
    // Drop the one-time code from the address bar / history straight away.
    window.history.replaceState(null, "", window.location.pathname);
    driveCall("callback", { code, state })
      .then(() => {
        setMsg("Google Drive connected. You can close this window.");
        tell(true);
        setTimeout(() => window.close(), 900);
      })
      .catch((e: Error) => {
        setBad(true);
        setMsg(e.message);
        tell(false);
      });
  }, []);

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm items-center justify-center p-6 text-center">
      <p className={bad ? "text-sm font-semibold text-danger" : "text-sm font-semibold text-ink"}>{msg}</p>
    </main>
  );
}
