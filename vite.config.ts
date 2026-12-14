import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * 開発サーバー専用：scripts/og-image.html で描いた OGP 画像を public/og.png に保存する。
 * 本番のビルドには含まれない（apply: "serve"）。
 */
function saveOgImage(): Plugin {
  return {
    name: "save-og-image",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__save-og", (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end();
          return;
        }
        const chunks: Buffer[] = [];
        req.on("data", (c: Buffer) => chunks.push(c));
        req.on("end", () => {
          const buf = Buffer.concat(chunks);
          writeFileSync(fileURLToPath(new URL("./public/og.png", import.meta.url)), buf);
          res.end(`saved ${buf.length} bytes`);
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), saveOgImage()],
});
