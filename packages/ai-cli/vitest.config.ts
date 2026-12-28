import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    testTimeout: 15_000,
    setupFiles: ["./src/test/vercel-env.ts"],
    exclude: ["**/node_modules/**", "src/fork/**", "src/lib/gateway.test.ts", "src/lib/response-id.test.ts", "src/lib/video-jobs.test.ts", "src/lib/wan-video.test.ts", "src/lib/errors.test.ts", "src/commands/video-recovery.test.ts"],
  },
});
