import { describe, expect, it } from "vitest";
import { firstVariantUri, iso8601ToSeconds, parseVideoUrl, sumExtinf } from "./video-duration-parse";

describe("parseVideoUrl", () => {
  const cases: [string, string, string | undefined][] = [
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90", "youtube", "dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?t=30", "youtube", "dQw4w9WgXcQ"],
    ["https://youtube.com/shorts/abcDEF12345", "youtube", "abcDEF12345"],
    ["https://www.youtube.com/embed/dQw4w9WgXcQ", "youtube", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/live/abcDEF12345?si=x", "youtube", "abcDEF12345"],
    ["https://m.youtube.com/watch?v=dQw4w9WgXcQ", "youtube", "dQw4w9WgXcQ"],
    ["https://vimeo.com/76979871", "vimeo", "76979871"],
    ["https://vimeo.com/76979871/abc123def", "vimeo", "76979871"],
    ["https://player.vimeo.com/video/76979871?h=abc123", "vimeo", "76979871"],
    ["https://acme.wistia.com/medias/e4a27b971d", "wistia", "e4a27b971d"],
    ["https://fast.wistia.net/embed/iframe/e4a27b971d", "wistia", "e4a27b971d"],
    ["https://wi.st/medias/e4a27b971d", "wistia", "e4a27b971d"],
    ["https://www.dailymotion.com/video/x8abc12", "dailymotion", "x8abc12"],
    ["https://dai.ly/x8abc12", "dailymotion", "x8abc12"],
    ["https://www.loom.com/share/0123abcd", "loom", "0123abcd"],
    ["https://www.loom.com/embed/0123abcd", "loom", "0123abcd"],
    ["https://drive.google.com/file/d/abc/view", "gdrive", undefined],
    ["https://vz-abc.b-cdn.net/guid/playlist.m3u8", "hls", undefined],
    ["https://customer-x.cloudflarestream.com/uid/manifest/video.m3u8", "hls", undefined],
    ["https://cdn.example.com/a.mp4", "file", undefined],
    ["https://example.com/page", "unknown", undefined],
    ["not a url", "unknown", undefined],
  ];
  for (const [url, provider, id] of cases) {
    it(url, () => {
      const r = parseVideoUrl(url);
      expect(r.provider).toBe(provider);
      expect(r.id).toBe(id);
    });
  }
});

describe("iso8601ToSeconds", () => {
  it("parses", () => {
    expect(iso8601ToSeconds("PT1H2M3S")).toBe(3723);
    expect(iso8601ToSeconds("PT4M13S")).toBe(253);
    expect(iso8601ToSeconds("PT45S")).toBe(45);
    expect(iso8601ToSeconds("P1DT1H")).toBe(90000);
    expect(iso8601ToSeconds("PT0M12.6S")).toBe(13);
    expect(iso8601ToSeconds("garbage")).toBe(0);
  });
});

describe("HLS", () => {
  it("sums EXTINF", () => {
    expect(sumExtinf("#EXTM3U\n#EXTINF:10.0,\na.ts\n#EXTINF:9.5,\nb.ts\n#EXTINF:4,\nc.ts\n#EXT-X-ENDLIST")).toBe(24);
    expect(sumExtinf("#EXTM3U")).toBe(0);
  });
  it("finds first variant, resolved", () => {
    const master = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\n360p/video.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=1\n720p/video.m3u8";
    expect(firstVariantUri(master, "https://cdn.x.com/v/playlist.m3u8")).toBe("https://cdn.x.com/v/360p/video.m3u8");
    expect(firstVariantUri("#EXTM3U\n#EXTINF:1,\na.ts", "https://x.com/a.m3u8")).toBeNull();
  });
});
