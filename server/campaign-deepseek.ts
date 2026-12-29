import { randomUUID } from "node:crypto";
import { uncertain, validateBindings, validateReferences } from "./campaign-program-check.js";
import { CAMPAIGN_PROMPT } from "./campaign-prompt.js";
import { deepSeekPublicWorld } from "./campaign-world-context.js";
import { ApiError } from "./errors.js";
import { logAiCall, recordCall } from "./metrics.js";
import { postProviderJson } from "./provider-http.js";
import type { CampaignInterpretResult } from "./campaign-contracts.js";
import { parseProgram } from "../src/campaign/validation.js";
import { parseWorldState } from "../src/campaign/world-validation.js";
import { isCount, isRecord, isText } from "../src/game/values.js";
import type { InstructionProgram, WorldState } from "../src/campaign/types.js";

export const DEEPSEEK_CAMPAIGN_MODEL = "deepseek-flash";
export const DEEPSEEK_CAMPAIGN_TIMEOUT_MS = 8_000;
export const DEEPSEEK_CAMPAIGN_PROMPT_VERSION = "campaign-deepseek-20-persistent-rules";
export type DeepSeekTrace = (event: { kind: "request" | "response" | "rejection"; data: unknown }) => void;
export interface DeepSeekOptions {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  thinking?: "disabled" | "low";
  trace?: DeepSeekTrace;
}

type PublicWorld = ReturnType<typeof deepSeekPublicWorld>;

function emit(trace: DeepSeekTrace | undefined, kind: "request" | "response" | "rejection", data: unknown) {
  try { trace?.({ kind, data: structuredClone(data) }); } catch { /* diagnostics must not alter play */ }
}

function unusable(message: string): never {
  throw new ApiError(502, "provider", message, true);
}

function thinkingMode(requested: DeepSeekOptions["thinking"]): "disabled" | "low" {
  const thinking = requested ?? process.env.CAMPAIGN_DEEPSEEK_THINKING ?? "disabled";
  if (thinking !== "disabled" && thinking !== "low") throw new ApiError(503, "unavailable", "AI 해석 설정을 확인해 주세요.");
  return thinking;
}

function buildRequest(instruction: string, world: WorldState, context: PublicWorld, thinking: "disabled" | "low") {
  // Hidden live state is never included, only stable identity for remembered entities.
  const knownEntities = [...new Set((context.facts ?? []).map((fact) => fact.entity))]
    .filter((id) => !world.visible.includes(id) && world.entities[id])
    .map((id) => ({ id, name: world.entities[id].name }));
  return {
    model: DEEPSEEK_CAMPAIGN_MODEL,
    thinking: { type: thinking === "low" ? "enabled" : "disabled" },
    ...(thinking === "low" ? { reasoning_effort: "low" } : { temperature: 0 }),
    max_tokens: thinking === "low" ? 4096 : 2048,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: CAMPAIGN_PROMPT },
      { role: "user", content: JSON.stringify({ instruction, world: { ...context, ...(knownEntities.length === 0 ? {} : { knownEntities }) } }) },
    ],
  };
}

const ENVELOPE_KEYS = ["status", "body", "scope", "guard", "condition", "bindings"];

function readScope(scope: Record<string, unknown>, world: WorldState, context: PublicWorld): InstructionProgram["scope"] {
  const { mode, region } = scope;
  if (!["current", "stage", "region"].includes(String(mode)) || Object.keys(scope).some((key) => !["mode", "region"].includes(key))) unusable("AI 적용 범위를 읽지 못했어요.");
  if (mode === "region") {
    const regions = [...context.entities, ...context.actors].map((item) => item.location.region);
    if (typeof region !== "string" || !regions.includes(region)) uncertain("공개된 방 중 어느 곳에 적용할지 확인해 주세요.");
    return { stageId: world.stageId, region };
  }
  if (region !== undefined) unusable("AI 적용 범위가 서로 모순돼요.");
  return { stageId: world.stageId, ...(mode === "current" ? { region: world.actors.hero.location.region } : {}) };
}

function readProgram(content: string, instruction: string, world: WorldState, context: PublicWorld): InstructionProgram {
  let envelope: unknown;
  try { envelope = JSON.parse(content); } catch { unusable("AI 해석 형식을 읽지 못했어요."); }
  if (!isRecord(envelope)) unusable("AI 해석 형식이 올바르지 않아요.");
  if (envelope.status === "clarification") uncertain(isText(envelope.reason) ? envelope.reason.slice(0, 400) : "대상이나 행동을 조금 더 분명하게 적어 주세요.");
  if (envelope.status !== "ok" || Object.keys(envelope).some((key) => !ENVELOPE_KEYS.includes(key))
    || !isRecord(envelope.scope) || typeof envelope.guard !== "boolean") unusable("AI 지침 구조가 올바르지 않아요.");
  const program = parseProgram({
    version: 2, id: `deepseek-${randomUUID()}`, model: DEEPSEEK_CAMPAIGN_MODEL, text: instruction,
    scope: readScope(envelope.scope, world, context), guard: envelope.guard, body: envelope.body,
    ...(envelope.condition !== undefined ? { condition: envelope.condition } : {}),
    ...(envelope.bindings !== undefined ? { bindings: envelope.bindings } : {}),
  });
  if (!program || program.guard !== (program.condition !== undefined)) unusable("AI 지침 구조가 게임 규칙과 맞지 않아요.");
  validateReferences(program, world);
  validateBindings(program, world);
  return program;
}

export async function interpretCampaignWithDeepSeek(text: string, input: WorldState, options: DeepSeekOptions = {}): Promise<CampaignInterpretResult> {
  const instruction = text.trim();
  if (!instruction || [...instruction].length > 500 || /[\u0000-\u001f\u007f]/u.test(instruction)) throw new ApiError(422, "input", "지침은 줄바꿈이나 제어 문자 없이 1~500자로 적어 주세요.");
  const world = parseWorldState(input);
  if (!world || world.visible.length === 0) throw new ApiError(422, "input", "현재 장면 정보를 확인하지 못했어요.");
  const apiKey = options.apiKey ?? process.env.DEEPSEEK_API_KEY;
  if (!apiKey) throw new ApiError(503, "unavailable", "AI 해석 서비스가 설정되지 않았어요.", false);
  if (options.signal?.aborted) throw new ApiError(503, "unavailable", "뜻 확인을 취소했어요.", true);
  const context = deepSeekPublicWorld(world);
  const request = buildRequest(instruction, world, context, thinkingMode(options.thinking));
  const body = JSON.stringify(request);
  if (Buffer.byteLength(body) > 256 * 1024) throw new ApiError(422, "unsupported", "장면 정보가 너무 많아요. 현재 구간을 다시 열어 주세요.");

  const started = performance.now();
  let inputTokens = 0;
  let outputTokens = 0;
  let errorCode: string | null = null;
  emit(options.trace, "request", request);
  try {
    const { payload } = await postProviderJson({
      url: "https://api.deepseek.com/chat/completions", apiKey, body,
      signal: options.signal, timeoutMs: DEEPSEEK_CAMPAIGN_TIMEOUT_MS, fetchImpl: options.fetchImpl,
      timeoutMessage: "뜻 확인이 오래 걸려 멈췄어요. 작성 기회는 그대로예요.",
      cancelMessage: "뜻 확인을 취소했어요.",
    });
    if (!isRecord(payload) || !Array.isArray(payload.choices) || !isRecord(payload.usage)) unusable("AI 응답 형식이 올바르지 않아요.");
    if (payload.model !== DEEPSEEK_CAMPAIGN_MODEL) unusable("AI 응답 모델을 확인하지 못했어요.");
    const { prompt_tokens: promptTokens, completion_tokens: completionTokens } = payload.usage;
    inputTokens = isCount(promptTokens) ? promptTokens : -1;
    outputTokens = isCount(completionTokens) ? completionTokens : -1;
    if (inputTokens < 0 || outputTokens < 0) unusable("AI 사용량 정보를 확인하지 못했어요.");
    const choice: unknown = payload.choices[0];
    if (!isRecord(choice) || !isRecord(choice.message) || choice.finish_reason !== "stop" || typeof choice.message.content !== "string") unusable("AI 해석이 끝나지 않았어요. 작성 기회는 그대로예요.");
    const { content } = choice.message;
    emit(options.trace, "response", { model: payload.model, usage: payload.usage, finishReason: choice.finish_reason, content });
    const program = readProgram(content, instruction, world, context);
    // This generative API provides no calibrated interpretation probability.
    return { program, confidence: null, needsConfirmation: false, sourceSpans: { actions: [], condition: null } };
  } catch (error) {
    const mapped = error instanceof ApiError ? error : new ApiError(503, "unavailable", "AI 해석 서비스에 연결하지 못했어요.", true);
    errorCode = mapped.code;
    emit(options.trace, "rejection", { code: mapped.code, message: mapped.message });
    throw mapped;
  } finally {
    const latencyMs = performance.now() - started;
    recordCall(latencyMs, inputTokens, outputTokens);
    logAiCall({ model: DEEPSEEK_CAMPAIGN_MODEL, rulesVersion: DEEPSEEK_CAMPAIGN_PROMPT_VERSION, inputTokens, outputTokens, latencyMs, error: errorCode });
  }
}
