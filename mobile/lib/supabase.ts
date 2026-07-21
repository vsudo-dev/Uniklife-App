import "react-native-url-polyfill/auto";
// Side-effect import installs the expo-sqlite localStorage polyfill before the
// client is created — the auth session persists through it, not AsyncStorage.
import "@/lib/storage";
import { createClient } from "@supabase/supabase-js";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
export const supabase = url && key
  ? createClient(url, key, {
      auth: {
        storage: {
          getItem: (k: string) => localStorage.getItem(k),
          setItem: (k: string, v: string) => localStorage.setItem(k, v),
          removeItem: (k: string) => localStorage.removeItem(k),
        },
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;
