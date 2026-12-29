import { ApiError } from "./errors.js";
import { propertyVisibility } from "../src/campaign/presentation.js";
import { programEntities } from "../src/campaign/program-entities.js";
import type { ActionReferenceRole, EntityReference, InstructionProgram, PhysicalAction, Predicate, ProgramNode, WorldState } from "../src/campaign/types.js";

/** The player's sentence, not the provider, needs another look. */
export function uncertain(message: string): never { throw new ApiError(422, "uncertain", message); }

/** Validate references without predicting the future physics of an action sequence. */
export function validateReferences(program: InstructionProgram, world: WorldState): void {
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

export function validateBindings(program: InstructionProgram, world: WorldState): void {
  const ids = new Set(programEntities(program));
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
