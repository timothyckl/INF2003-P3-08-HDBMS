import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Tests get their own cache so a run cannot clear the dev server's packages.
  cacheDir: process.env.VITEST ? "node_modules/.vite-test" : undefined,
  server: {
    port: 5173,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:5000" },
  },
  // Some tests wait up to 10 s for an element, so each test gets 15 s in all.
  test: { environment: "jsdom", testTimeout: 15000 },
});
