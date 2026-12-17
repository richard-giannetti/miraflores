import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// Each build gets an id, baked into the app and written to /version.json, so an open PMS can tell when a newer
// version is live and offer to reload (src/lib/update.ts).
const build = process.env.WORKERS_CI_COMMIT_SHA?.slice(0, 12) || Date.now().toString(36);
const versionFile = (): Plugin => ({
  name: "version-file",
  apply: "build",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ build }) });
  },
});

export default defineConfig({
  plugins: [react(), versionFile()],
  define: { __BUILD__: JSON.stringify(build) },
  server: { port: 4874 },
});
