import { defineConfig } from "vite";
import basicSsl from "@vitejs/plugin-basic-ssl";
import fs from "fs";
import path from "path";

const MIME = {
  ".wasm": "application/wasm",
  ".js": "application/javascript",
  ".data": "application/octet-stream",
};

function servePreCompressed() {
  return {
    name: "serve-pre-compressed",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url || !req.url.startsWith("/Build/")) return next();

        const rel = req.url.split("?")[0];
        const gzPath = path.join(process.cwd(), "public", rel + ".gz");

        if (!fs.existsSync(gzPath)) return next();

        const accept = req.headers["accept-encoding"] || "";
        if (!accept.includes("gzip")) return next();

        const ext = path.extname(rel);
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
        res.setHeader("Content-Length", fs.statSync(gzPath).size);
        res.setHeader("Cache-Control", "no-cache");
        fs.createReadStream(gzPath).pipe(res);
      });
    },
  };
}

export default defineConfig({
  plugins: [servePreCompressed(), basicSsl()],
  server: {
    host: true,
    port: 5174,
    https: true,
  },
  build: {
    outDir: "dist",
    sourcemap: true,
  },
});
