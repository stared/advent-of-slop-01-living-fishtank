import { defineConfig } from "vite";

// GitHub Pages serves the site under /advent-of-slop-01-living-fishtank/;
// local dev stays at the root
export default defineConfig(({ command }) => ({
  base: command === "build" ? "/advent-of-slop-01-living-fishtank/" : "/",
}));
