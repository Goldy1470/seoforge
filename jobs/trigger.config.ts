import { defineConfig } from "@trigger.dev/sdk/build";

export default defineConfig({
  project: process.env.TRIGGER_PROJECT_REF ?? "proj_rankra_dev",
  dirs: ["./trigger"],
  retries: {
    enabledInDev: true,
    default: {
      maxAttempts: 2,
      minTimeoutInMs: 1000,
      maxTimeoutInMs: 10000,
      factor: 2,
    },
  },
});
