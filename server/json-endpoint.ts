import type { IncomingMessage, ServerResponse } from "node:http";
import { ApiError, asApiError } from "./errors.js";
import { logApiError, recordError } from "./metrics.js";

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

export function clientIp(req: IncomingMessage): string {
  if (process.env.VERCEL === "1") {
    const forwarded = req.headers["x-forwarded-for"];
    const first = Array.isArray(forwarded)
      ? forwarded[0]
      : forwarded?.split(",")[0];
    if (first?.trim()) return first.trim();
  }
  return req.socket.remoteAddress || "unknown";
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(400, "input", "올바른 JSON 요청 본문이 필요합니다.");
  }
}

async function readJson(req: IncomingMessage, maxBytes: number): Promise<unknown> {
  const requireWithinLimit = (bytes: number) => {
    if (bytes > maxBytes) throw new ApiError(413, "input", "요청 본문이 너무 큽니다.");
  };
  requireWithinLimit(Number(req.headers["content-length"] ?? 0));

  // Vercel has already consumed the stream and exposes the result as `body`.
  const received = (req as IncomingMessage & { body?: unknown }).body;
  if (received !== undefined) {
    const text = typeof received === "string" ? received : JSON.stringify(received);
    requireWithinLimit(Buffer.byteLength(text, "utf8"));
    return typeof received === "string" ? parseJson(received) : received;
  }

  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buffer.length;
    requireWithinLimit(bytes);
    chunks.push(buffer);
  }
  return parseJson(Buffer.concat(chunks).toString("utf8"));
}

/** Answers a JSON POST, cancelling the work when the player disconnects. */
export async function answerJsonPost(
  req: IncomingMessage,
  res: ServerResponse,
  maxBytes: number,
  answer: (body: unknown, signal: AbortSignal) => Promise<unknown>,
): Promise<void> {
  const controller = new AbortController();
  const onAborted = () => controller.abort();
  const onClosed = () => { if (!res.writableEnded) controller.abort(); };
  req.on("aborted", onAborted);
  res.on("close", onClosed);
  try {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      throw new ApiError(405, "input", "POST 요청만 지원합니다.");
    }
    sendJson(res, 200, await answer(await readJson(req, maxBytes), controller.signal));
  } catch (error) {
    const apiError = asApiError(error);
    recordError(apiError.code);
    logApiError(apiError.code);
    if (apiError.status === 429) res.setHeader("Retry-After", "60");
    sendJson(res, apiError.status, apiError.toJSON());
  } finally {
    req.off("aborted", onAborted);
    res.off("close", onClosed);
  }
}
