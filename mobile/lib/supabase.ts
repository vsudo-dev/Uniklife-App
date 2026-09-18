import "react-native-url-polyfill/auto";
// Side-effect import installs the expo-sqlite localStorage polyfill before the
// client is created — general app state persists through it, not AsyncStorage.
// The auth session itself does NOT: see secure-session-storage.ts.
import "@/lib/storage";
import { createClient } from "@supabase/supabase-js";
import { secureSessionStorage } from "@/lib/secure-session-storage";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
export const supabase = url && key
  ? createClient(url, key, {
      auth: {
        // OS Keychain/Keystore-backed, chunked to fit SecureStore's size
        // limit, migrating any pre-existing plaintext session on first
        // read — see the file for why. This is the only credential the
        // client holds that can act as the signed-in user; nothing else in
        // the app persists through localStorage/AsyncStorage.
        storage: secureSessionStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;
