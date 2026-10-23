import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["packages/**/test/**/*.test.ts", "src/lib/video-duration-parse.test.ts", "src/lib/affiliate-setup.test.ts", "src/lib/import-clean.test.ts", "src/lib/sms-segments.test.ts", "src/lib/hashtags.test.ts", "src/lib/markdown.test.ts", "src/lib/text-format.test.ts", "src/lib/post-edit-diff.test.ts", "src/lib/lms-enroll.test.ts", "src/lib/video-embed.test.ts", "src/lib/google-drive.test.ts", "src/lib/google-drive-client.test.ts", "src/lib/drive-proxy.test.ts", "src/lib/csv-import-fields.test.ts", "src/lib/membership-rules.test.ts", "src/lib/admin-nav.test.ts", "src/lib/admin-commands.test.ts"],
  },
});
