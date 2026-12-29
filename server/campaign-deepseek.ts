import { randomUUID } from "node:crypto";
import { ApiError } from "./errors.js";
import { CAMPAIGN_PROMPT } from "./campaign-prompt.js";
import { logAiCall, recordCall } from "./metrics.js";
import { postProviderJson } from "./provider-http.js";
import type { CampaignInterpretResult } from "./campaign-contracts.js";
import { parseProgram } from "../src/campaign/validation.js";
import { parseWorldState } from "../src/campaign/run-validation.js";
import { booleanMeanings, propertyLabel, propertyVisibility } from "../src/campaign/presentation.js";
import type { ActionReferenceRole, EntityReference, InstructionProgram, PhysicalAction, Predicate, ProgramNode, WorldState } from "../src/campaign/types.js";

export const DEEPSEEK_CAMPAIGN_MODEL = "deepseek-flash";
export const DEEPSEEK_CAMPAIGN_TIMEOUT_MS = 8_000;
export const DEEPSEEK_CAMPAIGN_PROMPT_VERSION = "campaign-deepseek-20-persistent-rules";
export type DeepSeekTrace = (event: { kind: "request" | "response" | "rejection"; data: unknown }) => void;
export interface DeepSeekOptions {
  apiKey?: string; fetchImpl?: typeof fetch; signal?: AbortSignal;
  thinking?: "disabled" | "low"; trace?: DeepSeekTrace;
}
function record(value: unknown): value is Record<string, unknown> { return value !== null && typeof value === "object" && !Array.isArray(value); }
function uncertain(message: string): never { throw new ApiError(422, "uncertain", message); }
function emit(trace: DeepSeekTrace | undefined, kind: "request" | "response" | "rejection", data: unknown) { try { trace?.({ kind, data: structuredClone(data) }); } catch { /* diagnostics must not alter play */ } }

export function deepSeekPublicWorld(world: WorldState) {
  const latestFacts = new Map<string, { entity: string; property: string; value: string | number | boolean }>();
  for (const fact of world.facts) {
    if (fact.attempt !== world.attempt || propertyVisibility(fact.property) !== "shown") continue;
    latestFacts.set(`${fact.entity}\u0000${fact.property}`, { entity: fact.entity, property: fact.property, value: fact.value });
  }
  const compare = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0;
  const facts = [...latestFacts.values()].sort((left, right) => compare(left.entity, right.entity) || compare(left.property, right.property));
  const propertyKeys = new Set<string>();
  const entities = world.visible.map((id) => {
    const entity = world.entities[id];
    const publicProperties = Object.fromEntries(Object.entries(entity.properties).filter(([key]) => propertyVisibility(key) === "shown"));
    Object.keys(publicProperties).forEach((key) => propertyKeys.add(key));
    return {
      id, name: entity.name,
      ...(entity.publicKind ? { publicKind: entity.publicKind } : {}),
      ...(entity.description === entity.name ? {} : { description: entity.description }),
      material: entity.material, movable: entity.movable,
      location: entity.location,
      ...(entity.parent === null ? {} : { parent: entity.parent }),
      ...(Object.keys(publicProperties).length === 0 ? {} : { properties: publicProperties }),
    };
  });
  for (const fact of facts) propertyKeys.add(fact.property);
  const propertySchema = Object.fromEntries([...propertyKeys].sort().map((key) => {
    const sample = entities.flatMap((entity) => Object.entries(entity.properties ?? {})).find(([property]) => property === key)?.[1]
      ?? facts.find((fact) => fact.property === key)?.value;
    const [whenTrue, whenFalse] = booleanMeanings(key);
    return [key, {
      label: propertyLabel(key),
      ...(typeof sample === "boolean" ? { booleanMeanings: { true: whenTrue, false: whenFalse } } : {}),
    }];
  }));
  const actors = Object.values(world.actors).map((actor) => ({
    id: actor.id, name: actor.id === "hero" ? "용사" : "등지기", location: actor.location,
    ...(actor.holding === null ? {} : { holding: actor.holding }),
    ...(actor.carrying.length === 0 ? {} : { carrying: actor.carrying }),
    ...(actor.riding === null ? {} : { riding: actor.riding }),
    ...(actor.capabilities.length === 0 ? {} : { capabilities: actor.capabilities }),
  }));
  return {
    stageId: world.stageId, segmentId: world.segmentId, actors, entities, visible: world.visible,
    ...(Object.keys(propertySchema).length === 0 ? {} : { propertySchema }),
    ...(facts.length === 0 ? {} : { facts }),
  };
}

/** Validate references without predicting the future physics of an action sequence. */
function validateReferences(program: InstructionProgram, world: WorldState): void {
  const visible = new Set(world.visible);
  const currentFacts = world.facts.filter((fact) => fact.attempt === world.attempt && propertyVisibility(fact.property) === "shown");
  const latestFacts = new Map(currentFacts.map((fact) => [`${fact.entity}\u0000${fact.property}`, fact]));
  const known = new Set([...visible, ...currentFacts.flatMap((fact) => [fact.entity, ...(typeof fact.value === "string" && world.entities[fact.value] ? [fact.value] : [])])]);
  function entity(id: string) {
    if (!known.has(id) || !world.entities[id]) uncertain("대상이 현재 공개되거나 이번 시도에 관찰한 물체와 일치하지 않아요.");
  }
  function observed(entityId: string, property: string) { return latestFacts.get(`${entityId}\u0000${property}`); }
  function predicate(node: Predicate, observedEarlier: ReadonlySet<string>): void {
    if (node.kind === "not") return predicate(node.predicate, observedEarlier);
    if (node.kind === "all" || node.kind === "any") { node.predicates.forEach((item) => predicate(item, observedEarlier)); return; }
    if (node.kind === "visible") { entity(node.entity); if (!visible.has(node.entity)) uncertain("보임 조건의 대상이 현재 공개된 물체와 일치하지 않아요."); return; }
    if (node.kind !== "property") return;
    entity(node.entity);
    if (propertyVisibility(node.property) !== "shown") uncertain("공개되지 않은 상태를 조건으로 사용할 수 없어요.");
    if (node.source === "visible" && !visible.has(node.entity)) uncertain("현재 보이지 않는 상태는 이번 시도의 관찰을 근거로 써 주세요.");
    const fact = observed(node.entity, node.property);
    if (node.source === "remembered" && !fact && !observedEarlier.has(node.entity)) uncertain("이번 시도에 관찰하지 않은 상태를 기억 조건으로 사용할 수 없어요.");
    const sample = node.source === "visible" ? world.entities[node.entity].properties[node.property] : fact?.value ?? world.entities[node.entity].properties[node.property];
    if (sample === undefined || typeof sample !== typeof node.value || (node.comparison !== "eq" && typeof sample !== "number")) uncertain("조건의 물성이나 비교값이 공개된 정보와 맞지 않아요.");
  }
  function reference(action: PhysicalAction, role: ActionReferenceRole, item: EntityReference, observedEarlier: ReadonlySet<string>): void {
    entity(item.entity);
    if (propertyVisibility(item.property) !== "shown") uncertain("공개되지 않은 연결로 행동 대상을 정할 수 없어요.");
    if (item.source === "visible" && !visible.has(item.entity)) uncertain("현재 보이지 않는 연결은 이번 시도의 관찰을 근거로 써 주세요.");
    const fact = observed(item.entity, item.property);
    if (item.source === "remembered" && !fact && !observedEarlier.has(item.entity)) uncertain("이번 시도에 확인하지 않은 연결로 행동 대상을 정할 수 없어요.");
    const schemaValue = visible.has(item.entity) ? world.entities[item.entity].properties[item.property] : fact?.value;
    if (typeof schemaValue !== "string") uncertain("공개된 연결 속성이 하나의 대상을 가리키는 형식이 아니에요.");
    const value = item.source === "visible" ? schemaValue : fact?.value;
    if (value !== undefined && (typeof value !== "string" || !world.entities[value])) uncertain("공개된 연결이 하나의 실제 대상을 가리키지 않아요.");
    // The reference is authoritative; the literal is a transport placeholder,
    // never a competing target choice or a compile-time guess of a future fact.
    action[role] = item.entity;
  }
  function visit(node: ProgramNode, observedEarlier: ReadonlySet<string>): Set<string> {
    if (node.kind === "action") {
      if (!world.actors[node.actor]) uncertain("이 장면에 없는 주체에게 행동을 맡길 수 없어요.");
      for (const role of ["target", "destination", "instrument"] as const) {
        const item = node.references?.[role];
        if (item) reference(node, role, item, observedEarlier);
      }
      entity(node.target);
      if (node.destination) entity(node.destination);
      if (node.instrument) entity(node.instrument);
      if ((node.destination === node.target && !node.references?.target && !node.references?.destination)
        || (node.instrument && ((node.instrument === node.target && !node.references?.instrument && !node.references?.target)
          || (node.instrument === node.destination && !node.references?.instrument && !node.references?.destination)))) uncertain("행동의 대상·도착지·도구가 같은 물체로 겹쳤어요. 뜻을 확인해 주세요.");
      if ((node.verb === "push" || node.verb === "pull") && !node.references?.target && world.entities[node.target].properties.actuator === true && node.destination !== undefined) uncertain("고정 장치를 한 번 누르거나 당길 때는 도착 대상을 함께 정하지 않아요.");
      const next = new Set(observedEarlier);
      if ((node.verb === "observe" || node.verb === "remember") && !node.references?.target && visible.has(node.target)) next.add(node.target);
      return next;
    }
    if (node.kind === "sequence") {
      let next = new Set(observedEarlier);
      for (const child of node.children) next = visit(child, next);
      return next;
    }
    if (node.kind === "parallel") { node.children.forEach((child) => visit(child, new Set(observedEarlier))); return new Set(observedEarlier); }
    if (node.kind === "wait") { predicate(node.until, observedEarlier); return new Set(observedEarlier); }
    if (node.kind === "if") {
      predicate(node.condition, observedEarlier);
      const whenTrue = visit(node.then, new Set(observedEarlier));
      if (!node.otherwise) return new Set(observedEarlier);
      const whenFalse = visit(node.otherwise, new Set(observedEarlier));
      return new Set([...whenTrue].filter((id) => whenFalse.has(id)));
    }
    predicate(node.condition, observedEarlier);
    if (node.body.verb === "release") uncertain("조건이 된 뒤 한 번 놓는 행동은 기다림 뒤 놓기나 조건 분기로 적어야 해요.");
    visit(node.body, new Set(observedEarlier)); return new Set(observedEarlier);
  }
  if (program.condition) predicate(program.condition, new Set());
  visit(program.body, new Set());
}

function referencedEntityIds(program: InstructionProgram): Set<string> {
  const ids = new Set<string>();
  function predicate(node: Predicate): void {
    if (node.kind === "not") return predicate(node.predicate);
    if (node.kind === "all" || node.kind === "any") return node.predicates.forEach(predicate);
    if (node.kind === "property" || node.kind === "visible") ids.add(node.entity);
  }
  function node(item: ProgramNode): void {
    if (item.kind === "action") {
      ids.add(item.target);
      if (item.destination) ids.add(item.destination);
      if (item.instrument) ids.add(item.instrument);
      for (const reference of Object.values(item.references ?? {})) if (reference) ids.add(reference.entity);
      return;
    }
    if (item.kind === "wait") return predicate(item.until);
    if (item.kind === "until") { predicate(item.condition); node(item.body); return; }
    if (item.kind === "if") { predicate(item.condition); node(item.then); if (item.otherwise) node(item.otherwise); return; }
    item.children.forEach(node);
  }
  if (program.condition) predicate(program.condition);
  node(program.body);
  return ids;
}

function validateBindings(program: InstructionProgram, world: WorldState): void {
  const ids = referencedEntityIds(program);
  const bindings = program.bindings;
  const stageWide = program.scope.stageId !== undefined && program.scope.region === undefined;
  if (stageWide && !bindings) uncertain("여러 장면에 쓸 메모는 공개된 물체 종류를 함께 적어 주세요.");
  if (!bindings) return;
  for (const [placeholder, binding] of Object.entries(bindings)) {
    if (!ids.has(placeholder)) throw new ApiError(502, "provider", "AI가 사용하지 않는 대상 바인딩을 반환했습니다.", true);
    const source = world.entities[placeholder];
    if (!source || !world.visible.includes(placeholder) || source.publicKind !== binding.value) uncertain("일반 메모의 대상 종류를 현재 보이는 물체에서 확인하지 못했어요.");
    const matches = world.visible.filter((id) => world.entities[id]?.publicKind === binding.value);
    if (matches.length !== 1 || matches[0] !== placeholder) uncertain("같은 종류의 물체가 여러 개라 일반 메모의 대상을 하나로 정하지 못했어요.");
  }
  if (stageWide && [...ids].some((id) => !bindings[id])) uncertain("여러 장면에 쓸 메모의 모든 대상을 공개된 종류로 표현해 주세요.");
}

export async function interpretCampaignWithDeepSeek(text: string, input: WorldState, options: DeepSeekOptions = {}): Promise<CampaignInterpretResult> {
  const normalized = text.trim();
  if (!normalized || [...normalized].length > 500 || /[\u0000-\u001f\u007f]/u.test(normalized)) throw new ApiError(422, "input", "지침은 줄바꿈이나 제어 문자 없이 1~500자로 적어 주세요.");
  const world = parseWorldState(input);
  if (!world || !world.actors.hero || world.visible.length === 0) throw new ApiError(422, "input", "현재 장면 정보를 확인하지 못했어요.");
  const key = options.apiKey ?? process.env.DEEPSEEK_API_KEY;
  if (!key) throw new ApiError(503, "unavailable", "AI 해석 서비스가 설정되지 않았어요.", false);
  if (options.signal?.aborted) throw new ApiError(503, "unavailable", "뜻 확인을 취소했어요.", true);
  const thinking = options.thinking ?? process.env.CAMPAIGN_DEEPSEEK_THINKING ?? "disabled";
  if (thinking !== "disabled" && thinking !== "low") throw new ApiError(503, "unavailable", "AI 해석 설정을 확인해 주세요.");
  const context = deepSeekPublicWorld(world);
  // Hidden live state is never included, only stable identity for remembered entities.
  const facts = context.facts ?? [];
  const knownIds = facts.map((fact) => fact.entity);
  const known = [...new Set(knownIds)].filter((id) => !world.visible.includes(id)).flatMap((id) => world.entities[id] ? [{ id, name: world.entities[id].name }] : []);
  const request = { model: DEEPSEEK_CAMPAIGN_MODEL, thinking: { type: thinking === "low" ? "enabled" : "disabled" },
    ...(thinking === "low" ? { reasoning_effort: "low" } : { temperature: 0 }), max_tokens: thinking === "low" ? 4096 : 2048,
    response_format: { type: "json_object" }, messages: [
      { role: "system", content: CAMPAIGN_PROMPT },
      { role: "user", content: JSON.stringify({ instruction: normalized, world: { ...context, ...(known.length === 0 ? {} : { knownEntities: known }) } }) },
    ] };
  const serialized = JSON.stringify(request);
  if (Buffer.byteLength(serialized) > 256 * 1024) throw new ApiError(422, "unsupported", "장면 정보가 너무 많아요. 현재 구간을 다시 열어 주세요.");
  const started = performance.now(); let inputTokens = 0; let outputTokens = 0; let errorCode: string | null = null;
  emit(options.trace, "request", request);
  try {
    const transport = await postProviderJson({
      url: "https://api.deepseek.com/chat/completions", apiKey: key, body: serialized,
      signal: options.signal, timeoutMs: DEEPSEEK_CAMPAIGN_TIMEOUT_MS, fetchImpl: options.fetchImpl,
      timeoutMessage: "뜻 확인이 오래 걸려 멈췄어요. 작성 기회는 그대로예요.",
      cancelMessage: "뜻 확인을 취소했어요.",
    });
    const payload = transport.payload;
    if (!record(payload) || !Array.isArray(payload.choices) || !record(payload.usage)) throw new ApiError(502, "provider", "AI 응답 형식이 올바르지 않아요.", true);
    if (payload.model !== DEEPSEEK_CAMPAIGN_MODEL) throw new ApiError(502, "provider", "AI 응답 모델을 확인하지 못했어요.", true);
    const count = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
    inputTokens = count(payload.usage.prompt_tokens) ?? -1; outputTokens = count(payload.usage.completion_tokens) ?? -1;
    if (inputTokens < 0 || outputTokens < 0) throw new ApiError(502, "provider", "AI 사용량 정보를 확인하지 못했어요.", true);
    const choice = payload.choices[0];
    if (!record(choice) || !record(choice.message) || choice.finish_reason !== "stop" || typeof choice.message.content !== "string") throw new ApiError(502, "provider", "AI 해석이 끝나지 않았어요. 작성 기회는 그대로예요.", true);
    emit(options.trace, "response", { model: payload.model, usage: payload.usage, finishReason: choice.finish_reason, content: choice.message.content });
    let envelope: unknown;
    try { envelope = JSON.parse(choice.message.content); } catch { throw new ApiError(502, "provider", "AI 해석 형식을 읽지 못했어요.", true); }
    if (!record(envelope)) throw new ApiError(502, "provider", "AI 해석 형식이 올바르지 않아요.", true);
    if (envelope.status === "clarification") uncertain(typeof envelope.reason === "string" && envelope.reason.trim() ? envelope.reason.slice(0, 400) : "대상이나 행동을 조금 더 분명하게 적어 주세요.");
    if (envelope.status !== "ok" || Object.keys(envelope).some((key) => !["status", "body", "scope", "guard", "condition", "bindings"].includes(key)) || !record(envelope.scope) || typeof envelope.guard !== "boolean") throw new ApiError(502, "provider", "AI 지침 구조가 올바르지 않아요.", true);
    const mode = envelope.scope.mode;
    if (!["current", "stage", "region"].includes(String(mode)) || Object.keys(envelope.scope).some((key) => !["mode", "region"].includes(key))) throw new ApiError(502, "provider", "AI 적용 범위를 읽지 못했어요.", true);
    const scope: InstructionProgram["scope"] = { stageId: world.stageId };
    if (mode === "current") scope.region = world.actors.hero.location.region;
    if (mode === "region") {
      const regions = new Set([...context.entities.map((entity) => entity.location.region), ...context.actors.map((actor) => actor.location.region)]);
      if (typeof envelope.scope.region !== "string" || !regions.has(envelope.scope.region)) uncertain("공개된 방 중 어느 곳에 적용할지 확인해 주세요.");
      scope.region = envelope.scope.region;
    } else if (envelope.scope.region !== undefined) throw new ApiError(502, "provider", "AI 적용 범위가 서로 모순돼요.", true);
    const program = parseProgram({ version: 2, id: `deepseek-${randomUUID()}`, model: DEEPSEEK_CAMPAIGN_MODEL, text: normalized, scope, guard: envelope.guard, body: envelope.body, ...(envelope.condition !== undefined ? { condition: envelope.condition } : {}), ...(envelope.bindings !== undefined ? { bindings: envelope.bindings } : {}) });
    if (!program || program.guard !== (program.condition !== undefined)) throw new ApiError(502, "provider", "AI 지침 구조가 게임 규칙과 맞지 않아요.", true);
    validateReferences(program, world);
    validateBindings(program, world);
    // This generative API provides no calibrated interpretation probability.
    return { program, confidence: null, needsConfirmation: false, sourceSpans: { actions: [], condition: null } };
  } catch (error) {
    const mapped = error instanceof ApiError ? error : new ApiError(503, "unavailable", "AI 해석 서비스에 연결하지 못했어요.", true);
    errorCode = mapped.code; emit(options.trace, "rejection", { code: mapped.code, message: mapped.message }); throw mapped;
  } finally {
    const latencyMs = performance.now() - started; recordCall(latencyMs, inputTokens, outputTokens);
    logAiCall({ model: DEEPSEEK_CAMPAIGN_MODEL, rulesVersion: DEEPSEEK_CAMPAIGN_PROMPT_VERSION, inputTokens, outputTokens, latencyMs, error: errorCode });
  }
}
