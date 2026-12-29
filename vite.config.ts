import { readFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";
import { buildCsp } from "./config/csp.ts";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

// The site is served from https://<user>.github.io/spend-sense-local/
const REPO_BASE = "/spend-sense-local/";

/** Adds the Content Security Policy tag to the production HTML only (dev needs inline scripts for hot reload). */
function cspPlugin(): Plugin {
  return {
    name: "spend-sense-csp",
    apply: "build",
    transformIndexHtml: {
      order: "pre",
      handler: (html) => html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${buildCsp()}" />`),
    },
  };
}

export default defineConfig(({ command, isPreview }) => ({
  // Dev runs at "/". Build and preview use the GitHub Pages path so the preview matches production.
  base: command === "build" || isPreview ? REPO_BASE : "/",
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    tailwindcss(),
    cspPlugin(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "script",
      includeAssets: ["icon.svg"],
      manifest: {
        name: "Spend Sense Local",
        short_name: "Spend Sense",
        description: "Private expense tracker you talk to. Your data and key stay on your device.",
        lang: "en",
        display: "standalone",
        orientation: "portrait",
        theme_color: "#334155",
        background_color: "#e2e8f0",
        start_url: ".",
        scope: ".",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,webmanifest}"],
        navigateFallback: "index.html",
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  // One small app: about 150 kB compressed. Splitting it only moved a few kB and added loading flashes.
  build: { target: "es2022", sourcemap: false, chunkSizeWarningLimit: 600 },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}", "config/**/*.test.ts"],
    // Upper limits only. Slow machines get time; fast ones are unaffected.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
}));
