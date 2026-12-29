import { evaluateCondition } from "./conditions";
import { renameProgramEntities } from "./program-entities.js";
import type { InstructionProgram, ProgramNode, WorldState } from "./types";

export type ProgramBindingResolution =
  | { kind: "resolved"; program: InstructionProgram; condition: true | false | "unknown" }
  | { kind: "dormant"; reason: "scope" | "missing" | "literal" }
  | { kind: "clarification"; reason: string };

function literalReferencesPresent(world: WorldState, node: ProgramNode): boolean {
  if (node.kind === "action") return [node.target, node.destination, node.instrument].every((id) => id === undefined || Object.hasOwn(world.entities, id));
  if (node.kind === "wait") return true;
  if (node.kind === "until") return literalReferencesPresent(world, node.body);
  if (node.kind === "if") return literalReferencesPresent(world, node.then) && (!node.otherwise || literalReferencesPresent(world, node.otherwise));
  return node.children.every((child) => literalReferencesPresent(world, child));
}

/** Rebinds only authored public categories in the current visible world. */
export function resolveProgramBindings(world: WorldState, program: InstructionProgram): ProgramBindingResolution {
  if (program.scope.stageId !== undefined && program.scope.stageId !== world.stageId) return { kind: "dormant", reason: "scope" };
  if (program.scope.region !== undefined && program.scope.region !== world.actors.hero?.location.region) return { kind: "dormant", reason: "scope" };
  const bindings = program.bindings;
  if (!bindings) {
    if (!literalReferencesPresent(world, program.body)) return { kind: "dormant", reason: "literal" };
    const condition = program.condition ? evaluateCondition(world, program.condition) : true;
    return { kind: "resolved", program, condition };
  }
  const resolved = new Map<string, string>();
  for (const [placeholder, binding] of Object.entries(bindings)) {
    const matches = world.visible.filter((id) => world.entities[id]?.publicKind === binding.value);
    if (matches.length === 0) return { kind: "dormant", reason: "missing" };
    if (matches.length > 1) return {
      kind: "clarification",
      reason: "메모가 가리키는 물건이 여러 개예요. 대상을 더 구체적으로 적어 주세요.",
    };
    resolved.set(placeholder, matches[0]);
  }
  const bound = renameProgramEntities(program, (id) => resolved.get(id) ?? id);
  if (!literalReferencesPresent(world, bound.body)) return { kind: "dormant", reason: "literal" };
  const condition = bound.condition ? evaluateCondition(world, bound.condition) : true;
  return { kind: "resolved", program: bound, condition };
}
