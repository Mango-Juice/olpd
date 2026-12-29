/** Validates action programs read from the AI or from a save. Whole runs are validated in run-validation.ts. */
import { isFiniteNumber, isRecord, isScalar, isText } from "../game/values.js";
import { isStageId } from "./catalog.js";
import { CAMPAIGN_INPUT_LIMIT } from "./notebook.js";
import type { InstructionProgram, PhysicalAction } from "./types";

const verbs = new Set(["move", "jump", "duck", "push", "pull", "place", "take", "release", "open", "close", "turn", "tie", "untie", "board", "dismount", "climb", "pour", "hold", "observe", "remember"]);
const comparisons = new Set(["eq", "lt", "lte", "gt", "gte"]);
function exact(value: Record<string, unknown>, required: string[], optional: string[] = []): boolean {
  return required.every((key) => Object.hasOwn(value, key)) && Object.keys(value).every((key) => required.includes(key) || optional.includes(key));
}
function validSource(value: unknown): boolean {
  return value === "visible" || value === "remembered";
}
function validReference(value: unknown): boolean {
  return isRecord(value) && exact(value, ["entity", "property", "source"])
    && isText(value.entity) && isText(value.property) && validSource(value.source);
}
export function parsePhysicalAction(value: unknown): PhysicalAction | null {
  if (!isRecord(value) || value.kind !== "action"
    || !exact(value, ["kind", "actor", "verb", "target"], ["destination", "instrument", "amount", "references"])
    || (value.actor !== "hero" && value.actor !== "keeper") || !verbs.has(String(value.verb)) || !isText(value.target)
    || (value.destination !== undefined && !isText(value.destination))
    || (value.instrument !== undefined && !isText(value.instrument))
    || (value.amount !== undefined && (!isFiniteNumber(value.amount) || value.amount <= 0))) return null;
  if (value.references !== undefined) {
    if (!isRecord(value.references) || Object.keys(value.references).length === 0
      || !exact(value.references, [], ["target", "destination", "instrument"])) return null;
    for (const [role, reference] of Object.entries(value.references)) {
      if (!isText(value[role]) || !validReference(reference)) return null;
    }
  }
  return structuredClone(value) as unknown as PhysicalAction;
}
function validScope(value: unknown): boolean {
  return isRecord(value) && exact(value, [], ["stageId", "region"])
    && (value.stageId === undefined || isStageId(value.stageId))
    && (value.region === undefined || isText(value.region));
}
function validBindings(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const entries = Object.entries(value);
  return entries.length > 0 && entries.length <= 64 && entries.every(([id, binding]) => isText(id)
    && isRecord(binding) && exact(binding, ["kind", "value"]) && binding.kind === "public-kind"
    && isText(binding.value) && [...binding.value].length <= 100);
}

/** JSON boundary validation is independent of whether the intended action is physically safe. */
export function parseProgram(value: unknown): InstructionProgram | null {
  // The generous structural budget is a transport safety boundary, not a per-stage action limit.
  let remaining = 4096;
  const withinBudget = (depth: number) => --remaining >= 0 && depth <= 64;

  function validPredicate(input: unknown, depth: number): boolean {
    if (!withinBudget(depth) || !isRecord(input)) return false;
    switch (input.kind) {
      case "not":
        return exact(input, ["kind", "predicate"]) && validPredicate(input.predicate, depth + 1);
      case "all":
      case "any":
        return exact(input, ["kind", "predicates"]) && Array.isArray(input.predicates) && input.predicates.length > 0
          && input.predicates.every((item) => validPredicate(item, depth + 1));
      case "visible":
        return exact(input, ["kind", "entity"]) && isText(input.entity);
      case "property":
        return exact(input, ["kind", "entity", "property", "comparison", "value", "source"])
          && isText(input.entity) && isText(input.property) && comparisons.has(String(input.comparison))
          && isScalar(input.value) && validSource(input.source);
      default:
        return false;
    }
  }

  function validNode(input: unknown, depth: number): boolean {
    if (!withinBudget(depth) || !isRecord(input)) return false;
    switch (input.kind) {
      case "action":
        return parsePhysicalAction(input) !== null;
      case "sequence":
      case "parallel":
        return exact(input, ["kind", "children"]) && Array.isArray(input.children) && input.children.length > 0
          && input.children.every((item) => validNode(item, depth + 1));
      case "wait":
        return exact(input, ["kind", "until"]) && validPredicate(input.until, depth + 1);
      case "until":
        return exact(input, ["kind", "condition", "body"]) && validPredicate(input.condition, depth + 1)
          && isRecord(input.body) && input.body.kind === "action" && validNode(input.body, depth + 1);
      case "if":
        return exact(input, ["kind", "condition", "then"], ["otherwise"]) && validPredicate(input.condition, depth + 1)
          && validNode(input.then, depth + 1) && (input.otherwise === undefined || validNode(input.otherwise, depth + 1));
      default:
        return false;
    }
  }

  if (!isRecord(value)
    || !exact(value, ["version", "id", "text", "model", "scope", "guard", "body"], ["condition", "bindings"])
    || value.version !== 2 || !isText(value.id) || !isText(value.model) || typeof value.guard !== "boolean"
    || !isText(value.text) || [...value.text.trim()].length > CAMPAIGN_INPUT_LIMIT
    || !validScope(value.scope)
    || (value.condition !== undefined && !validPredicate(value.condition, 0))
    || !validNode(value.body, 0)
    || (value.bindings !== undefined && !validBindings(value.bindings))) return null;
  return { ...structuredClone(value), text: value.text.trim() } as unknown as InstructionProgram;
}
