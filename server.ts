import express from "express";
import http from "node:http";
import fs from "node:fs";
import path from "path";
import cors from "cors";
import { royalBlackjackGameServer } from "./src/backend/royalBlackjackRoomServer";
import { attachStreamUpgradeHandler } from "./src/backend/serverSdk/index";
import { LOCAL_PREVIEW_GAME_ID } from "./src/devServer/authAndScope";
import { startBackgroundRoomTickLoop } from "./src/devServer/roomHostGateway";
import { registerRoomHostRoutes } from "./src/devServer/roomHostRoutes";
import { registerLegacyTableRoutes } from "./src/devServer/legacyTableRoutes";
import { attachRoomWsUpgradeHandler } from "./src/devServer/wsUpgradeHandler";

function resolveListenPort(): number {
  const cliPortIdx = process.argv.indexOf("--port");
  const cliPortVal =
    cliPortIdx >= 0 && process.argv[cliPortIdx + 1] ? Number(process.argv[cliPortIdx + 1]) : NaN;
  const envAppPort = process.env.APP_PORT ? Number(process.env.APP_PORT) : NaN;
  if (Number.isInteger(cliPortVal) && cliPortVal > 0 && cliPortVal < 65536) return cliPortVal;
  if (Number.isInteger(envAppPort) && envAppPort > 0 && envAppPort < 65536) return envAppPort;
  return 3000;
}

function injectPreviewGameIdMeta(html: string): string {
  if (/<meta\s+name=["']randseed-game-id["']/i.test(html)) {
    return html;
  }
  return html.replace(
    /<head\b[^>]*>/i,
    (headTag) =>
      `${headTag}\n    <meta name="randseed-game-id" content="${LOCAL_PREVIEW_GAME_ID}" />`
  );
}

async function startServer() {
  const app = express();
  const PORT = resolveListenPort();

  app.use(cors());
  app.use(express.json({ limit: "1mb" }));

  registerRoomHostRoutes(app);
  registerLegacyTableRoutes(app);
  startBackgroundRoomTickLoop();

  const distPath = path.join(process.cwd(), "dist");
  const isBundledServerEntry =
    path.basename(process.argv[1] || "") === "server.cjs" &&
    fs.existsSync(path.join(distPath, "index.html"));
  const shouldServeStaticDist = process.env.NODE_ENV === "production" || isBundledServerEntry;

  if (!shouldServeStaticDist) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(async (req, res, next) => {
      const isRootDoc = req.path === "/" || req.path === "/index.html";
      const isSpaHtmlDoc =
        !path.extname(req.path) && String(req.headers.accept || "").includes("text/html");
      if (
        req.method === "GET" &&
        !req.path.startsWith("/api") &&
        !req.path.startsWith("/@") &&
        !req.path.startsWith("/src/") &&
        !req.path.startsWith("/node_modules/") &&
        (isRootDoc || isSpaHtmlDoc)
      ) {
        try {
          const rawHtml = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf8");
          const transformed = await vite.transformIndexHtml(
            req.originalUrl,
            injectPreviewGameIdMeta(rawHtml)
          );
          res.status(200).setHeader("Content-Type", "text/html; charset=utf-8").end(transformed);
          return;
        } catch (err) {
          next(err);
          return;
        }
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath, { index: false }));
    app.get("*", (_req, res) => {
      try {
        const rawHtml = fs.readFileSync(path.join(distPath, "index.html"), "utf8");
        res
          .status(200)
          .setHeader("Content-Type", "text/html; charset=utf-8")
          .end(injectPreviewGameIdMeta(rawHtml));
      } catch {
        res.sendFile(path.join(distPath, "index.html"));
      }
    });
  }

  const httpServer = http.createServer(app);
  attachStreamUpgradeHandler(httpServer, royalBlackjackGameServer, {
    ignoreNonStreamPaths: true,
  });
  attachRoomWsUpgradeHandler(httpServer);

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(
      `Royal BlackJack Server (gameId: ${LOCAL_PREVIEW_GAME_ID}) running on http://localhost:${PORT}`
    );
  });
}

startServer();
