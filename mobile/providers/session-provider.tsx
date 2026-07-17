import type { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

const Context = createContext<{ session: Session | null; loading: boolean }>({
  session: null,
  loading: true,
});

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;

    // Always clear loading even if Supabase hangs or is missing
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
      })
      .catch(() => {
        if (!alive) return;
        setSession(null);
        setLoading(false);
      })
      .finally(() => clearTimeout(safety));

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => {
      if (alive) setSession(next);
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
