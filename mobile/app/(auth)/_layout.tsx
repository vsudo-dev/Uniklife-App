import { Redirect, Stack } from "expo-router";
import { useSession } from "@/providers/session-provider";

/**
 * The auth group, and the guard that keeps a signed-in member out of it.
 *
 * THE BUG THIS FIXES
 *
 * Sign in, use the app, press Android back — and the login screen appeared
 * again, for someone already signed in.
 *
 * `login.tsx` already called `router.replace`, which is why this looked
 * impossible. But `index`, `(auth)` and `(tabs)` are siblings on the ROOT stack,
 * and a `replace` issued from inside the nested auth stack does not reliably
 * remove the auth group from its parent. So the group stayed on the stack
 * underneath, and back walked straight into it.
 *
 * WHY A GUARD RATHER THAN MORE NAVIGATION CALLS
 *
 * Chasing it with `dismissAll` or a reset fixes the one route that was tested
 * and leaves every other way in — a deep link, a notification tap, a restored
 * navigation state after the process is killed. A declarative guard closes all
 * of them at once: if there is a session, this group is not somewhere you can
 * be, however you arrived.
 *
 * The `loading` check matters. Auth restores asynchronously on cold start, so
 * for the first frames `session` is null for someone who is signed in. Without
 * it, a member who opens the app is shown the login screen and then thrown out
 * of it a moment later — which is the same flicker, wearing a different hat.
 */
export default function AuthLayout() {
  const { session, loading } = useSession();

  if (!loading && session) return <Redirect href="/(tabs)/home" />;

  return <Stack screenOptions={{ headerShown: false }} />;
}
