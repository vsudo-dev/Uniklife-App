/**
 * Google sign-in for the Expo app.
 *
 * Supabase's signInWithOAuth is written for the browser: left to itself it
 * redirects the current page. In a native app there is no page to redirect, so
 * the flow has to be driven by hand:
 *
 *   1. ask Supabase for the provider URL, with skipBrowserRedirect so it hands
 *      the URL back instead of navigating
 *   2. open it in the system auth session, telling it which URL means "done"
 *   3. Google returns to uniklife://auth-callback with the result in the URL
 *   4. turn that into a session
 *
 * WHY BOTH CODE AND TOKEN ARE HANDLED
 *
 * Which one comes back depends on the client's flowType — PKCE returns ?code=,
 * implicit returns #access_token=. Rather than depend on a default that can
 * change between supabase-js versions, both are handled. The alternative is a
 * sign-in button that works until a dependency bump quietly swaps the flow.
 *
 * openAuthSessionAsync, not openBrowserAsync: the auth session shares cookies
 * with the system browser, so someone already signed in to Google is not asked
 * to type their password again, and it closes itself on the redirect.
 */
import * as WebBrowser from "expo-web-browser";
import { supabase } from "@/lib/supabase";

/**
 * Must be matched by an entry in Supabase's redirect allow list —
 * `uniklife://*` covers it. Without that the callback is rejected and the user
 * lands back on the login screen with no explanation.
 */
export const GOOGLE_REDIRECT = "uniklife://auth-callback";

type Result = { error?: string; cancelled?: boolean; noAccount?: boolean };

/** Pull the session material out of the URL Google sent us back to. */
export function parseCallback(url: string): { code?: string; access?: string; refresh?: string } {
  const out: { code?: string; access?: string; refresh?: string } = {};
  // The query half carries ?code= (PKCE) and any ?error=.
  const q = url.split("?")[1]?.split("#")[0];
  if (q) {
    const p = new URLSearchParams(q);
    const code = p.get("code");
    if (code) out.code = code;
  }
  // The fragment carries #access_token= (implicit).
  const frag = url.split("#")[1];
  if (frag) {
    const p = new URLSearchParams(frag);
    const at = p.get("access_token");
    const rt = p.get("refresh_token");
    if (at) out.access = at;
    if (rt) out.refresh = rt;
  }
  return out;
}

/** Surface the provider's own error text rather than a generic failure. */
export function parseError(url: string): string | null {
  for (const part of [url.split("?")[1]?.split("#")[0], url.split("#")[1]]) {
    if (!part) continue;
    const p = new URLSearchParams(part);
    const e = p.get("error_description") || p.get("error");
    if (e) return decodeURIComponent(e.replace(/\+/g, " "));
  }
  return null;
}

/**
 * Has an admin left Google sign-in switched on?
 *
 * The same platform_auth_config row the web login reads, so turning the provider
 * off in admin removes the button from the app too rather than leaving one that
 * fails. Defaults to true on any error: a momentary read failure should not hide
 * a working sign-in method, and pressing it when it is genuinely disabled gives a
 * clear message from Supabase anyway.
 */
export async function isGoogleEnabled(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { data, error } = await supabase
      .from("platform_auth_config")
      .select("google_oauth")
      .eq("scope", "global")
      .maybeSingle();
    if (error || !data) return true;
    const v = (data as { google_oauth?: unknown }).google_oauth;
    return typeof v === "boolean" ? v : true;
  } catch {
    return true;
  }
}

export async function signInWithGoogle(): Promise<Result> {
  if (!supabase) return { error: "Cloud is offline" };

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: GOOGLE_REDIRECT,
      // Hand back the URL instead of trying to navigate a page that isn't there.
      skipBrowserRedirect: true,
    },
  });
  if (error) return { error: error.message };
  if (!data?.url) return { error: "Could not start Google sign-in" };

  const res = await WebBrowser.openAuthSessionAsync(data.url, GOOGLE_REDIRECT, {
    /**
     * Keep the tab in THIS task.
     *
     * This is the setting that decides whether Google sign-in works on Android.
     * By default the Custom Tab can be launched as its own task; the redirect
     * then has no activity to return to, so instead of handing the result back
     * it gets delivered to the app as a fresh deep link — a new screen, no
     * session, and the sign-in appears to do nothing. With createTask false the
     * tab is part of the same task and the redirect returns here, where the
     * session is actually created.
     */
    createTask: false,
    // A half-finished OAuth page is not something to resurface in the app switcher.
    showInRecents: false,
  });

  // Dismissing the sheet is a decision, not a failure — no error toast for it.
  if (res.type !== "success" || !res.url) {
    return { cancelled: true };
  }

  const providerError = parseError(res.url);
  if (providerError) {
    if (
      providerError.includes("Google sign-up is disabled") ||
      providerError.includes("saving new user") ||
      providerError.includes("Account not found") ||
      providerError.includes("Only existing account holders")
    ) {
      return {
        error: "No account found with this Google email. Please sign up to create your account first.",
        noAccount: true,
      };
    }
    return { error: providerError };
  }

  const { code, access, refresh } = parseCallback(res.url);

  if (code) {
    const ex = await supabase.auth.exchangeCodeForSession(code);
    if (ex.error) return { error: ex.error.message };
  } else if (access && refresh) {
    const st = await supabase.auth.setSession({
      access_token: access,
      refresh_token: refresh,
    });
    if (st.error) return { error: st.error.message };
  } else {
    return { error: "Google did not return a session" };
  }

  // Guard: Ensure this Google user is an existing account holder, not an unapproved fresh OAuth registration
  try {
    const { data: chk } = await supabase.rpc("verify_and_guard_google_session");
    if (chk && (chk as { ok?: boolean }).ok === false) {
      await supabase.auth.signOut();
      return {
        error: "No account found with this Google email. Please sign up to create your account first.",
        noAccount: true,
      };
    }
  } catch {
    /* ignore network error if rpc unavailable */
  }

  return {};
}
