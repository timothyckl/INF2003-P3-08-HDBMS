import { defineConfig } from "vite";
import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Tests get their own cache so a run cannot clear the dev server's packages.
  cacheDir: process.env.VITEST ? "node_modules/.vite-test" : undefined,
  server: {
    port: 5173,
    strictPort: true,
    open: process.env.HDBMS_OPEN_BROWSER === "1",
    proxy: { "/api": "http://127.0.0.1:5000" },
  },
  // Some tests wait up to 10 s for an element, so each test gets 15 s in all.
  test: { environment: "jsdom", testTimeout: 15000 },
  build: {
    rolldownOptions: {
      output: {
        // The map library gets its own file, so changes to the app's map code
        // do not make browsers download the library again.
        codeSplitting: { groups: [{ name: "maplibre", test: /node_modules[\/]maplibre-gl/ }] },
      },
    },
    // maplibre-gl is about 1,050 kB on its own (plus its 520 kB worker) and
    // cannot be split further. Both load only on pages with a map; the app's
    // own files stay under 500 kB.
    chunkSizeWarningLimit: 1100,
  },
});
