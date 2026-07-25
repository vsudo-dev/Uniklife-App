import * as FileSystem from "expo-file-system/legacy";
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
): Promise<{ url?: string; key?: string; provider?: string; error?: string }> {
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
      key?: string;
      provider?: string;
      error?: string;
    };
    // Public uploads return `url`; private (Locker) uploads return only `key`.
    if (!res.ok || (!json?.url && !json?.key)) {
      return { error: json?.error || `Upload failed (${res.status})` };
    }
    return { url: json.url, key: json.key, provider: json.provider };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Upload failed" };
  }
}

/**
 * Upload a LOCAL FILE to the storage gateway using expo-file-system's native
 * multipart uploader instead of a JS `FormData` file part.
 *
 * Why: on newer React Native, appending `{ uri, name, type }` to `FormData`
 * throws "Unsupported FormDataPart implementation", so every media post failed.
 * `FileSystem.uploadAsync` builds the multipart body on the native side (streams
 * the file, sets the boundary + content-type itself), which is reliable across
 * SDKs. Extra form fields (kind/category/visibility) ride along as `parameters`.
 */
export async function uploadFileViaGateway(input: {
  uri: string;
  type: string;
  /** image | gif | video | doc */
  kind: string;
  /** images | videos | files | messages | lms (optional; derived from kind) */
  category?: string;
  /** "private" routes to the Locker bucket (returns a key, not a url). */
  visibility?: string;
  scope?: string;
}): Promise<{ url?: string; key?: string; provider?: string; error?: string; fallback?: boolean }> {
  if (!supabase || !SUPABASE_URL || !SUPABASE_KEY) return { error: "Cloud is offline" };

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) return { error: "Sign in to upload" };

  const parameters: Record<string, string> = { kind: input.kind };
  if (input.category) parameters.category = input.category;
  if (input.visibility) parameters.visibility = input.visibility;
  if (input.scope) parameters.scope = input.scope;

  try {
    const res = await FileSystem.uploadAsync(`${SUPABASE_URL}/functions/v1/storage`, input.uri, {
      httpMethod: "POST",
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: "file",
      mimeType: input.type,
      parameters,
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        apikey: SUPABASE_KEY,
      },
    });
    let json: { url?: string; key?: string; provider?: string; error?: string; fallback?: boolean } = {};
    try {
      json = JSON.parse(res.body || "{}");
    } catch {
      /* non-JSON body */
    }
    if (res.status < 200 || res.status >= 300 || (!json.url && !json.key)) {
      return { error: json.error || `Upload failed (${res.status})`, fallback: json.fallback };
    }
    return { url: json.url, key: json.key, provider: json.provider };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Upload failed" };
  }
}
