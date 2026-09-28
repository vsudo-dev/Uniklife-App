import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/**/test/**/*.test.ts", "src/lib/video-duration-parse.test.ts", "src/lib/affiliate-setup.test.ts", "src/lib/import-clean.test.ts", "src/lib/sms-segments.test.ts"],
  },
});
