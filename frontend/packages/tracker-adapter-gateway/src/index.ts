/**
 * @uniklife/tracker-adapter-gateway — the storage port over Unikbiz's
 * `storage` edge function.
 *
 * There is no presign flow in this host: every upload is a multipart POST to
 * the gateway, which routes the bytes to Cloudflare R2 and answers with the
 * public URL. This adapter speaks that protocol from both the browser and
 * React Native. On RN the file is `{ uri, name, type }` and the request must
 * be a raw `fetch` with no Content-Type header, so the runtime sets the
 * multipart boundary itself — `functions.invoke` mangles it.
 *
 * Keys land as `{category}/{userId}/{uuid}-{name}` on the gateway's side;
 * `scope` (e.g. "weekly/3") is folded into the file name so objects stay
 * attributable per member and per submission.
 */

import type { StoragePort, UploadFile } from "@uniklife/tracker-core";

export type GatewayOptions = {
  supabaseUrl: string;
  apiKey: string;
  getAccessToken: () => Promise<string | null>;
  /** Optional client-side compression before upload (web: canvas, native: image-manipulator). */
  compress?: (file: UploadFile) => Promise<UploadFile>;
  functionName?: string;
};

function isRnFile(f: UploadFile): f is { uri: string; type: string; name: string } {
  return typeof f === "object" && f !== null && "uri" in f;
}

function kindOf(contentType: string): "image" | "video" | "doc" {
  if (contentType.startsWith("image/")) return "image";
  if (contentType.startsWith("video/")) return "video";
  return "doc";
}

function safeName(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 120) || "file";
}

export function gatewayStoragePort(opts: GatewayOptions): StoragePort {
  const fn = `${opts.supabaseUrl.replace(/\/$/, "")}/functions/v1/${opts.functionName ?? "storage"}`;

  async function headers(): Promise<Record<string, string>> {
    const token = await opts.getAccessToken();
    if (!token) throw new Error("Sign in to upload");
    return { Authorization: `Bearer ${token}`, apikey: opts.apiKey };
  }

  return {
    async upload({ scope, file, name, contentType }) {
      const input = opts.compress ? await opts.compress(file) : file;
      const type = contentType ?? (isRnFile(input) ? input.type : input.type) ?? "application/octet-stream";
      const rawName = name ?? (isRnFile(input) ? input.name : (input as File).name) ?? "file";
      const finalName = `${scope.replace(/\//g, "-")}-${safeName(rawName)}`;
      const bytes = isRnFile(input) ? 0 : input.size;

      const fd = new FormData();
      if (isRnFile(input)) {
        // React Native's FormData accepts this triple as a file part.
        (fd as unknown as { append(k: string, v: unknown): void }).append("file", { uri: input.uri, name: finalName, type });
      } else {
        fd.append("file", input, finalName);
      }
      fd.append("kind", kindOf(type));
      fd.append("category", "files");

      const res = await fetch(fn, { method: "POST", headers: await headers(), body: fd });
      const body = (await res.json().catch(() => ({}))) as { url?: string; key?: string; error?: string };
      if (!res.ok || !body.url) throw new Error(body.error || `Upload failed (${res.status})`);
      return { url: body.url, name: rawName, contentType: type, bytes };
    },

    async resolveUrl(url) {
      // Public R2 URL; nothing to sign.
      return url;
    },

    async remove(url) {
      const res = await fetch(fn, {
        method: "POST",
        headers: { ...(await headers()), "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", urls: [url] }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `Delete failed (${res.status})`);
      }
    },
  };
}
