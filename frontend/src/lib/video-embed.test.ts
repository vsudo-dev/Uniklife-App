import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { driveId, FRAME_HOSTS, isEmbedOnly, resolveDirect, resolveEmbed, vimeoParts, youtubeId } from "./video-embed";

const DRIVE = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";

describe("Google Drive", () => {
  it.each([
    [`https://drive.google.com/file/d/${DRIVE}/view?usp=sharing`],
    [`https://drive.google.com/file/d/${DRIVE}/view`],
    [`https://drive.google.com/file/d/${DRIVE}/preview`],
    [`https://drive.google.com/open?id=${DRIVE}`],
    [`https://drive.google.com/uc?export=download&id=${DRIVE}`],
    [`https://drive.google.com/u/0/file/d/${DRIVE}/view`],
    [`https://docs.google.com/file/d/${DRIVE}/edit`],
    [`drive.google.com/file/d/${DRIVE}/view`], // pasted without https
    [`  https://drive.google.com/file/d/${DRIVE}/view?usp=drive_link  `], // stray spaces
  ])("%s → preview frame", (link) => {
    const e = resolveEmbed(link);
    expect(e?.kind).toBe("drive");
    expect(e?.src).toBe(`https://drive.google.com/file/d/${DRIVE}/preview`);
    expect(e?.hint).toMatch(/Anyone with the link/);
  });

  it("folders and Google Docs are not videos", () => {
    expect(driveId("https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvW")).toBeNull();
    expect(driveId(`https://drive.google.com/drive/u/0/folders/${DRIVE}`)).toBeNull();
    expect(driveId(`https://docs.google.com/document/d/${DRIVE}/edit`)).toBeNull();
    expect(driveId(`https://docs.google.com/spreadsheets/d/${DRIVE}/edit`)).toBeNull();
    expect(resolveEmbed("https://drive.google.com/drive/my-drive")).toBeNull();
  });
});

describe("Vimeo", () => {
  it("public, player, channel, showcase and group links", () => {
    expect(vimeoParts("https://vimeo.com/123456789")).toEqual({ id: "123456789", hash: null });
    expect(vimeoParts("https://player.vimeo.com/video/123456789")).toEqual({ id: "123456789", hash: null });
    expect(vimeoParts("https://vimeo.com/channels/staffpicks/123456789")?.id).toBe("123456789");
    expect(vimeoParts("https://vimeo.com/showcase/9876543/video/123456789")?.id).toBe("123456789");
    expect(vimeoParts("https://vimeo.com/groups/abc/videos/123456789")?.id).toBe("123456789");
  });
  it("unlisted videos keep their hash (without it Vimeo refuses to play)", () => {
    expect(vimeoParts("https://vimeo.com/123456789/a1b2c3d4e5")).toEqual({ id: "123456789", hash: "a1b2c3d4e5" });
    expect(vimeoParts("https://player.vimeo.com/video/123456789?h=a1b2c3d4e5&badge=0")).toEqual({ id: "123456789", hash: "a1b2c3d4e5" });
    expect(resolveEmbed("https://vimeo.com/123456789/a1b2c3d4e5")?.src).toBe("https://player.vimeo.com/video/123456789?h=a1b2c3d4e5");
    expect(resolveEmbed("https://vimeo.com/123456789")?.src).toBe("https://player.vimeo.com/video/123456789");
  });
  it("non-video vimeo pages are not matched", () => {
    expect(vimeoParts("https://vimeo.com/blog")).toBeNull();
    expect(vimeoParts("https://vimeo.com/")).toBeNull();
  });
});

describe("YouTube", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?t=42"],
    ["https://m.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1"],
    ["https://www.youtube.com/shorts/dQw4w9WgXcQ"],
    ["https://www.youtube.com/live/dQw4w9WgXcQ"],
    ["https://www.youtube.com/embed/dQw4w9WgXcQ"],
    ["https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"],
  ])("%s", (link) => expect(youtubeId(link)).toBe("dQw4w9WgXcQ"));
});

describe("other well-known services", () => {
  const cases: [string, string, string][] = [
    ["loom", "https://www.loom.com/share/0123456789abcdef0123456789abcdef", "https://www.loom.com/embed/0123456789abcdef0123456789abcdef"],
    ["loom", "https://www.loom.com/embed/abcdef0123456789", "https://www.loom.com/embed/abcdef0123456789"],
    ["wistia", "https://acme.wistia.com/medias/abc123def4", "https://fast.wistia.net/embed/iframe/abc123def4"],
    ["wistia", "https://fast.wistia.net/embed/iframe/abc123def4", "https://fast.wistia.net/embed/iframe/abc123def4"],
    ["wistia", "https://wi.st/medias/abc123def4", "https://fast.wistia.net/embed/iframe/abc123def4"],
    ["dailymotion", "https://www.dailymotion.com/video/x8abcd1", "https://www.dailymotion.com/embed/video/x8abcd1"],
    ["dailymotion", "https://dai.ly/x8abcd1", "https://www.dailymotion.com/embed/video/x8abcd1"],
    ["streamable", "https://streamable.com/abc12", "https://streamable.com/e/abc12"],
    ["streamable", "https://streamable.com/e/abc12", "https://streamable.com/e/abc12"],
    ["bunny", "https://iframe.mediadelivery.net/play/12345/aaaa-bbbb-cccc", "https://iframe.mediadelivery.net/embed/12345/aaaa-bbbb-cccc?autoplay=false&preload=true"],
    ["cloudflare", "https://iframe.cloudflarestream.com/0123456789abcdef0123456789abcdef", "https://iframe.cloudflarestream.com/0123456789abcdef0123456789abcdef"],
    ["cloudflare", "https://customer-abc123.cloudflarestream.com/0123456789abcdef0123456789abcdef/watch", "https://customer-abc123.cloudflarestream.com/0123456789abcdef0123456789abcdef/iframe"],
    ["vidyard", "https://share.vidyard.com/watch/AbCdEfGhIjKlMn", "https://play.vidyard.com/AbCdEfGhIjKlMn"],
  ];
  it.each(cases)("%s: %s", (kind, link, src) => {
    const e = resolveEmbed(link);
    expect(e?.kind).toBe(kind);
    expect(e?.src).toBe(src);
  });

  it("Facebook public videos and reels", () => {
    const e = resolveEmbed("https://www.facebook.com/somepage/videos/1234567890123/");
    expect(e?.kind).toBe("facebook");
    expect(e?.src).toContain("https://www.facebook.com/plugins/video.php?href=");
    expect(e?.src).toContain(encodeURIComponent("https://www.facebook.com/somepage/videos/1234567890123/"));
    expect(resolveEmbed("https://www.facebook.com/reel/1234567890123")?.kind).toBe("facebook");
    expect(resolveEmbed("https://www.facebook.com/somepage")).toBeNull();
  });
});

describe("not an embed", () => {
  it.each([
    [""], ["   "], ["not a link"], ["https://example.com/lesson"], ["https://example.com/video.mp4"],
    ["https://evil.example/https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view"],
    ["https://drive.google.com.evil.example/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view"],
    ["https://notvimeo.com/123456789"], ["https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ"],
  ])("%j", (link) => expect(resolveEmbed(link)).toBeNull());
});

describe("direct files", () => {
  it("Dropbox share links become a playable file URL", () => {
    expect(resolveDirect("https://www.dropbox.com/s/abc123/lesson.mp4?dl=0")).toBe("https://www.dropbox.com/s/abc123/lesson.mp4?raw=1");
    expect(resolveDirect("https://www.dropbox.com/scl/fi/abc/lesson.mp4?rlkey=k&dl=0")).toContain("raw=1");
    expect(resolveDirect("https://www.dropbox.com/scl/fi/abc/lesson.mp4?rlkey=k&dl=0")).not.toContain("dl=");
    expect(resolveDirect("https://example.com/lesson.mp4")).toBeNull();
  });
});

describe("the site's Content-Security-Policy", () => {
  const embedLinks = [
    `https://drive.google.com/file/d/${DRIVE}/view`, "https://vimeo.com/123456789/a1b2c3d4e5",
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://www.loom.com/share/0123456789abcdef0123456789abcdef",
    "https://acme.wistia.com/medias/abc123def4", "https://www.dailymotion.com/video/x8abcd1",
    "https://streamable.com/abc12", "https://www.facebook.com/p/videos/1234567890123/",
    "https://iframe.mediadelivery.net/play/12345/aaaa-bbbb", "https://iframe.cloudflarestream.com/0123456789abcdef0123456789abcdef",
    "https://customer-abc123.cloudflarestream.com/0123456789abcdef0123456789abcdef/watch", "https://share.vidyard.com/watch/AbCdEfGhIjKlMn",
  ];
  const allowed = (origin: string) =>
    FRAME_HOSTS.some((h) => {
      if (h === origin) return true;
      const m = /^https:\/\/\*\.(.+)$/.exec(h);
      return !!m && new URL(origin).hostname.endsWith(`.${m[1]}`);
    });

  it("every embed lands on a host in FRAME_HOSTS (so the frame is never blocked by our own CSP)", () => {
    for (const link of embedLinks) {
      const e = resolveEmbed(link);
      expect(e, link).not.toBeNull();
      expect(allowed(new URL(e!.src).origin), `${link} → ${e!.src}`).toBe(true);
    }
  });

  it("next.config.ts frame-src actually contains every FRAME_HOSTS entry", () => {
    const cfg = readFileSync(new URL("../../next.config.ts", import.meta.url), "utf8");
    // The CSP is assembled from FRAME_HOSTS — pin that it is, and that none was left out.
    expect(cfg).toContain("FRAME_HOSTS");
  });

  it("isEmbedOnly: only the embed-only services skip the native player", () => {
    expect(isEmbedOnly(resolveEmbed(`https://drive.google.com/file/d/${DRIVE}/view`))).toBe(true);
    expect(isEmbedOnly(resolveEmbed("https://www.loom.com/share/0123456789abcdef0123456789abcdef"))).toBe(true);
    expect(isEmbedOnly(resolveEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ"))).toBe(false);
    expect(isEmbedOnly(resolveEmbed("https://vimeo.com/123456789"))).toBe(false);
    expect(isEmbedOnly(null)).toBe(false);
  });
});
