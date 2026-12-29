import { loadEnvFile } from "node:process";
import { createServer } from "node:http";
import { createServer as createViteServer } from "vite";
import { handleCampaignInterpret, isLoopbackAddress } from "./campaign-http.js";
import { ApiError } from "./errors.js";
import { handleInterpret, handleStatus } from "./http.js";
import { sendJson } from "./json-endpoint.js";
import { resolveStage } from "../src/campaign/registry.js";

try {
  loadEnvFile(".env.local");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}

const vite = await createViteServer({
  server: { middlewareMode: true },
  appType: "spa",
});
const server = createServer(async (req, res) => {
  const path = new URL(req.url ?? "/", "http://localhost").pathname;
  if (path === "/api/qa/campaign-interpret") {
    if (!isLoopbackAddress(req.socket.remoteAddress)) {
      return sendJson(res, 403, new ApiError(403, "input", "로컬 QA 요청만 지원합니다.").toJSON());
    }
    return handleCampaignInterpret(req, res, { resolveStage });
  }
  if (path === "/api/campaign-interpret") return handleCampaignInterpret(req, res);
  if (path === "/api/interpret") return handleInterpret(req, res);
  if (path === "/api/status") return handleStatus(req, res);
  vite.middlewares(req, res, () => {
    res.statusCode = 404;
    res.end("Not found");
  });
});

server.listen(5173, "0.0.0.0", () => {
  console.log("Local app ready at http://localhost:5173");
});
