import { supabase } from "@/lib/supabase";

/**
 * Upload multipart FormData to the `storage` Edge Function (the R2/Bunny/Supabase
 * gateway) with a DIRECT fetch.
 *
 * Why not supabase.functions.invoke: in React Native it does not send a
 * `{ uri, name, type }` FormData file part correctly (it mangles the multipart
 * body), so the gateway never received the file and every mobile upload silently
 * fell back to direct Supabase Storage — which is exactly why videos/images from
 * the app landed in Supabase instead of R2. A raw fetch lets RN set the
 * `multipart/form-data` boundary itself, so the file reaches the gateway and is
 * routed to R2 per the admin storage settings.
 */
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export async function uploadViaGateway(
  fd: FormData,
): Promise<{ url?: string; provider?: string; error?: string }> {
  if (!supabase || !SUPABASE_URL || !SUPABASE_KEY) return { error: "Cloud is offline" };

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) return { error: "Sign in to upload" };

  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/storage`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        apikey: SUPABASE_KEY,
        // Deliberately NO Content-Type — React Native's fetch sets
        // `multipart/form-data; boundary=…` for FormData automatically.
      },
      body: fd,
    });
    const json = (await res.json().catch(() => ({}))) as {
      url?: string;
      provider?: string;
      error?: string;
    };
    if (!res.ok || !json?.url) {
      return { error: json?.error || `Upload failed (${res.status})` };
    }
    return { url: json.url, provider: json.provider };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Upload failed" };
  }
}
