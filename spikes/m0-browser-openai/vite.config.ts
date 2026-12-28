import { defineConfig } from "vite";

// GitHub Pages serves the app from /spend-sense-local/, so the real project will set `base`.
export default defineConfig({
  base: "./",
  build: { target: "es2022" },
});
