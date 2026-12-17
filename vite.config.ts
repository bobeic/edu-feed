import { existsSync, readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

// The app reads ./feed.json. That file is produced by the pipeline into data/feed.json,
// so this plugin serves it in dev and copies it into the build.
function feedJson(): Plugin {
  const path = new URL("./data/feed.json", import.meta.url);
  const read = () => (existsSync(path) ? readFileSync(path, "utf8") : "[]");
  return {
    name: "feed-json",
    configureServer(server) {
      server.middlewares.use("/feed.json", (_req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.end(read());
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "feed.json", source: read() });
    },
  };
}

export default defineConfig({
  root: "web",
  base: "./", // works at bobeic.github.io/edu-feed/ and locally
  build: { outDir: "../dist", emptyOutDir: true },
  plugins: [feedJson()],
});
