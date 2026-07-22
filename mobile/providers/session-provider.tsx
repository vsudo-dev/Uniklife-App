import type { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { registerThisDevice } from "@/lib/device-register";

const Context = createContext<{ session: Session | null; loading: boolean }>({
  session: null,
  loading: true,
});

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;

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
        setSession(data.session);
        setLoading(false);
        if (data.session) void registerThisDevice(true);
      })
      .catch(() => {
        if (!alive) return;
        setSession(null);
        setLoading(false);
      })
      .finally(() => clearTimeout(safety));

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      if (!alive) return;
      setSession(next);
      if (next && (event === "SIGNED_IN" || event === "TOKEN_REFRESHED")) {
        void registerThisDevice(event === "SIGNED_IN");
      }
    });

    return () => {
      alive = false;
      clearTimeout(safety);
      subscription.unsubscribe();
    };
  }, []);

  return <Context.Provider value={{ session, loading }}>{children}</Context.Provider>;
}

export const useSession = () => useContext(Context);
