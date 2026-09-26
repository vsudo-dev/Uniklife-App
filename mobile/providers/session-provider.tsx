import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { parseJourney, type JourneyKey } from "@/lib/uniklife";
import { registerThisDevice } from "@/lib/device-register";
import { clearUserScopedData } from "@/lib/session-teardown";
import { toastInfo } from "@/lib/feedback";

/*
 * Tell a local sign-out apart from one the server forced (this device signed
 * out from another device, or evicted by the device limit): every sign-out in
 * the app goes through supabase.auth.signOut, so stamping it once here means a
 * SIGNED_OUT with no recent stamp came from a failed token refresh.
 */
let localSignOutAt = 0;
if (supabase) {
  const auth = supabase.auth;
  const original = auth.signOut.bind(auth);
  auth.signOut = (opts) => {
    localSignOutAt = Date.now();
    return original(opts);
  };
}

/** The signed-in user's live profile chrome — name + DP shown app-wide. */
export type MeProfile = {
  id: string;
  name: string;
  avatarUrl?: string;
  /** @handle, shown in the home account menu. */
  handle?: string;
  /** Profile city — resolves the member's own district community. */
  city?: string;
  /** Member level. Null once the profile has loaded without one. */
  uniklifeJourney?: JourneyKey | null;
};

type SessionCtx = {
  session: Session | null;
  loading: boolean;
  /** Current user's profile (name + avatar) — updates when the DP changes. */
  me: MeProfile | null;
  /** Re-fetch `me` after a profile/photo edit so headers refresh everywhere. */
  refreshMe: () => Promise<void>;
  /** Optimistic patch (e.g. right after a DP upload) before the refetch lands. */
  patchMe: (patch: Partial<MeProfile>) => void;
};

const Context = createContext<SessionCtx>({
  session: null,
  loading: true,
  me: null,
  refreshMe: async () => {},
  patchMe: () => {},
});

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<MeProfile | null>(null);

  const loadMe = useCallback(async (sess: Session | null) => {
    const uid = sess?.user?.id;
    if (!supabase || !uid) {
      setMe(null);
      return;
    }
    const metaName =
      (sess.user.user_metadata?.name as string | undefined) ||
      sess.user.email?.split("@")[0] ||
      "You";
    try {
      const { data } = await supabase
        .from("profiles")
        .select("id, name, avatar_url, handle, city, uniklife_journey")
        .eq("id", uid)
        .maybeSingle();
      const row = data as {
        id?: string;
        name?: string;
        avatar_url?: string;
        handle?: string;
        city?: string;
        uniklife_journey?: string | null;
      } | null;
      setMe({
        id: uid,
        name: (row?.name && String(row.name)) || metaName,
        avatarUrl:
          (row?.avatar_url && String(row.avatar_url)) ||
          (sess.user.user_metadata?.avatar_url as string | undefined) ||
          undefined,
        handle: (row?.handle && String(row.handle)) || undefined,
        city: (row?.city && String(row.city)) || undefined,
        uniklifeJourney: parseJourney(row?.uniklife_journey),
      });
    } catch {
      setMe({ id: uid, name: metaName });
    }
  }, []);

  useEffect(() => {
    let alive = true;
    /**
     * Whose data the caches currently hold.
     *
     * Teardown used to be the responsibility of the two screens with a Sign out
     * button. Every other way a session can end — a revoked session, a refresh
     * token that no longer works, signing out from another device — left the
     * previous account's cached screens in memory and on disk. Watching the auth
     * state instead means the wipe happens once, wherever the session went.
     */
    let cachedFor: string | null = null;

    // Always clear loading even if cloud hangs or is missing
    const safety = setTimeout(() => {
      if (alive) setLoading(false);
    }, 4000);

    if (!supabase) {
      setLoading(false);
      clearTimeout(safety);
      return () => {
        alive = false;
      };
    }

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!alive) return;
        cachedFor = data.session?.user?.id ?? null;
        setSession(data.session);
        setLoading(false);
        void loadMe(data.session);
        if (data.session) void registerThisDevice(true);
      })
      .catch(() => {
        if (!alive) return;
        setSession(null);
        setMe(null);
        setLoading(false);
      })
      .finally(() => clearTimeout(safety));

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      if (!alive) return;
      const uid = next?.user?.id ?? null;
      // Only when the person changes — TOKEN_REFRESHED fires with the same user
      // and must not wipe the caches out from under a screen that is using them.
      if (event === "SIGNED_OUT" && cachedFor && Date.now() - localSignOutAt > 15_000) {
        toastInfo("You were signed out", "This device was signed out, possibly from another device. Sign in again to continue.");
      }
      if (cachedFor && uid !== cachedFor) clearUserScopedData();
      cachedFor = uid;
      setSession(next);
      void loadMe(next);
      if (next && (event === "SIGNED_IN" || event === "TOKEN_REFRESHED")) {
        void registerThisDevice(event === "SIGNED_IN");
      }
    });

    return () => {
      alive = false;
      clearTimeout(safety);
      subscription.unsubscribe();
    };
  }, [loadMe]);

  const refreshMe = useCallback(() => loadMe(session), [loadMe, session]);
  const patchMe = useCallback(
    (patch: Partial<MeProfile>) =>
      setMe((prev) => (prev ? { ...prev, ...patch } : prev)),
    [],
  );

  /* The one provider in this folder whose value was rebuilt every render.
     Forty files call useSession(), so each TOKEN_REFRESHED and every avatar
     patch re-rendered all of them through a fresh object identity even when
     nothing they read had changed. */
  const value = useMemo(
    () => ({ session, loading, me, refreshMe, patchMe }),
    [session, loading, me, refreshMe, patchMe],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useSession = () => useContext(Context);
