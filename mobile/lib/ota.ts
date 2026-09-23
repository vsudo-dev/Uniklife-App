/* ---------------------------------------------------------------------------
   Over-the-air JavaScript updates.

   WHAT THIS IS, AND WHAT IT IS NOT

   A React Native app is a native shell plus a JavaScript bundle. Almost every
   change made to this product is in the bundle — screens, copy, layout, fixes.
   `expo-updates` lets the app fetch a new bundle and run it, so a fix reaches
   a member in seconds instead of requiring a 154 MB APK, a manual sideload and
   a Play review.

   It CANNOT change native code. A new Expo module, a new permission, a React
   Native upgrade — those still need a real build. `runtimeVersion` in
   AndroidManifest.xml is what enforces that: a bundle is only served to a
   shell advertising the same string, so an OTA can never land on a binary
   missing the native code it depends on. Bump it whenever native changes.

   WHY THERE IS A PROMPT AT ALL

   Left alone, expo-updates downloads in the background and applies on the NEXT
   cold start. On a phone where the app is never really closed, "next cold
   start" can be days — so a fix ships, the member does not get it, and nobody
   can tell from either end. This asks, once, and lets them carry on if busy.

   RELATIONSHIP TO THE APK UPDATER

   Two different jobs and they do not overlap:
     · this file      — JS changed, seconds, no reinstall
     · lib/app-update — native changed, a whole APK, a real install

   `checkForUpdate()` there still governs the APK path.
--------------------------------------------------------------------------- */

import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import * as Updates from "expo-updates";

export type OtaState = {
  /** A new bundle is downloaded and waiting for a restart. */
  ready: boolean;
  /** Restart into it. Resolves only if the reload fails. */
  apply: () => Promise<void>;
  /** Dismiss for this session; asked again next launch. */
  dismiss: () => void;
};

export function useOtaUpdate(): OtaState {
  const [ready, setReady] = useState(false);
  const dismissed = useRef(false);
  const checking = useRef(false);

  const check = useCallback(async () => {
    /* Never in development: there is no update server for a dev client, and
       the thrown error is noise in every log. */
    if (__DEV__ || !Updates.isEnabled) return;
    if (checking.current || dismissed.current) return;
    checking.current = true;
    try {
      const res = await Updates.checkForUpdateAsync();
      if (res.isAvailable) {
        await Updates.fetchUpdateAsync();
        setReady(true);
      }
    } catch {
      /* Offline, or the update server is unreachable. Silent on purpose: an
         OTA failing is not the member's problem and not worth a toast. They
         keep running the bundle they have, which works. */
    } finally {
      checking.current = false;
    }
  }, []);

  useEffect(() => {
    void check();
    /* Also on return to foreground — the common case is a phone that is never
       cold-started, which is exactly the case the background default misses. */
    const sub = AppState.addEventListener("change", (s: AppStateStatus) => {
      if (s === "active") void check();
    });
    return () => sub.remove();
  }, [check]);

  const apply = useCallback(async () => {
    try {
      await Updates.reloadAsync();
    } catch {
      /* Reload refused (rare). Leave the prompt up rather than pretending it
         worked — the next cold start will apply it anyway. */
    }
  }, []);

  const dismiss = useCallback(() => {
    dismissed.current = true;
    setReady(false);
  }, []);

  return { ready, apply, dismiss };
}

/** What is actually running, for the settings screen and bug reports. */
export function otaInfo(): { id: string; channel: string; embedded: boolean } {
  return {
    id: Updates.updateId ?? "embedded",
    channel: Updates.channel ?? "default",
    embedded: Updates.updateId == null,
  };
}
