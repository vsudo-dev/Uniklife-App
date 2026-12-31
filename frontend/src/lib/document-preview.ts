/* Inline preview for a document resource (PDF / Slides / Word) — the same idea as
   resolveEmbed() in video-embed.ts, but for a plain file instead of a video.

   - A Google Drive link reuses Drive's own universal file viewer — the exact same
     technology (and URL shape) already used for Drive videos. Works for PDF, PPT,
     DOC, XLS, images, and more, not just video.
   - A direct PDF link (ours or anyone else's) renders inline directly — every modern
     browser has a built-in PDF viewer, confirmed our own uploads have no
     Content-Disposition header forcing a download.
   - A direct Office file (PPT/DOC/XLS, not on Drive) goes through Microsoft's own
     Office Online viewer — already specifically allow-listed in this site's CSP
     (`view.officeapps.live.com`, prepared ahead of time but never wired up until
     now), the officially documented way to embed an Office file by public URL
     (unlike Google's unofficial docs.google.com/viewer).
   - Anything else (ZIP, unknown) returns null — the caller falls back to a plain
     "open" link. There is always a safe fallback; nothing is a dead end. */

import { driveId } from "./video-embed";

export type DocumentPreview = { kind: "drive" | "pdf" | "office"; src: string };

const OFFICE_EXTENSIONS = /\.(ppt|pptx|doc|docx|xls|xlsx)(?:[?#]|$)/i;
const PDF_EXTENSION = /\.pdf(?:[?#]|$)/i;

export function resolveDocumentPreview(url: string, fileName?: string | null): DocumentPreview | null {
  const raw = (url || "").trim();
  if (!raw) return null;

  const d = driveId(raw);
  if (d) return { kind: "drive", src: `https://drive.google.com/file/d/${d}/preview` };

  const name = fileName || raw;
  if (PDF_EXTENSION.test(name)) {
    // Chrome's built-in PDF viewer can open with its thumbnail sidebar showing,
    // turning a clean single-pane reader into a cramped two-pane layout.
    // `navpanes=0` alone leaves an empty gray sidebar stub instead of closing it
    // fully (confirmed by direct testing) — pairing it with `view=FitH` is what
    // actually collapses the panel to a clean, full-width single pane.
    const sep = raw.includes("#") ? "&" : "#";
    return { kind: "pdf", src: `${raw}${sep}view=FitH&navpanes=0&toolbar=0` };
  }
  if (OFFICE_EXTENSIONS.test(name)) {
    return {
      kind: "office",
      src: `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(raw)}`,
    };
  }
  return null;
}
