import type { IncomingMessage, ServerResponse } from "node:http";
import {
  API_BODY_LIMIT_BYTES,
  JEV_MODEL,
  SUPPORTED_DUNGEON_VERSION,
  SUPPORTED_RULES_VERSION,
} from "./contracts.js";
import { ApiError } from "./errors.js";
import { answerJsonPost, clientIp, sendJson } from "./json-endpoint.js";
import { getMetrics } from "./metrics.js";
import { interpret } from "./service.js";

export function handleInterpret(req: IncomingMessage, res: ServerResponse): Promise<void> {
  return answerJsonPost(req, res, API_BODY_LIMIT_BYTES, (body, signal) =>
    interpret(body, clientIp(req), { signal }));
}

export function handleStatus(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    sendJson(res, 405, new ApiError(400, "input", "GET 요청만 지원합니다.").toJSON());
    return;
  }
  const aiEnabled = process.env.AI_ENABLED?.toLowerCase() !== "false";
  const configured = Boolean(process.env.TYPESAFE_API_KEY);
  sendJson(res, 200, {
    aiEnabled,
    configured,
    ready: aiEnabled && configured,
    provider: "typesafe",
    model: JEV_MODEL,
    dungeonVersion: SUPPORTED_DUNGEON_VERSION,
    rulesVersion: SUPPORTED_RULES_VERSION,
    metrics: getMetrics(),
  });
}
