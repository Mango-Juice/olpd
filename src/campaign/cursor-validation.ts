import { isCount, isOneOf, isRecord } from "../game/values.js";
import { parsePhysicalAction } from "./validation.js";
import type { ProgramCursor } from "./program";
import type { InstructionProgram, PhysicalAction, ProgramNode } from "./types";

type Bindings = InstructionProgram["bindings"];

function validResolvedAction(value: unknown): boolean {
  return parsePhysicalAction(value) !== null && !Object.hasOwn(value as object, "references");
}

function isCursor(value: unknown, depth = 0): value is ProgramCursor {
  return depth < 64 && isRecord(value) && Array.isArray(value.path) && value.path.every(isCount)
    && isOneOf(value.status, ["pending", "running", "done", "blocked"]) && isCount(value.index)
    && (value.branch === null || value.branch === "then" || value.branch === "otherwise")
    && (value.reason === null || typeof value.reason === "string")
    && (value.resolvedAction === undefined || validResolvedAction(value.resolvedAction))
    && Array.isArray(value.children) && value.children.length <= 4096
    && value.children.every((child) => isCursor(child, depth + 1));
}

function resolvedActionMatches(original: PhysicalAction, resolved: ProgramCursor["resolvedAction"], bindings: Bindings): boolean {
  if (!resolved) return true;
  if (!original.references || resolved.actor !== original.actor || resolved.verb !== original.verb || resolved.amount !== original.amount) return false;
  for (const role of ["target", "destination", "instrument"] as const) {
    if (original.references[role]) {
      if (!resolved[role]) return false;
    } else if (!bindings?.[String(original[role])] && resolved[role] !== original[role]) return false;
  }
  return true;
}

function cursorMatches(node: ProgramNode, cursor: ProgramCursor, path: number[], bindings: Bindings): boolean {
  const { status, index, children, branch, resolvedAction } = cursor;
  if (cursor.path.length !== path.length || cursor.path.some((part, position) => part !== path[position])) return false;
  if (status === "pending" && (index !== 0 || children.length !== 0 || branch !== null || resolvedAction !== undefined)) return false;
  const childMatches = (child: ProgramNode, position: number) =>
    cursorMatches(child, children[position], [...path, position], bindings);

  switch (node.kind) {
    case "wait":
      return children.length === 0 && branch === null && index === 0 && resolvedAction === undefined;
    case "action":
      return children.length === 0 && branch === null && index === 0 && resolvedActionMatches(node, resolvedAction, bindings);
    case "until":
      return children.length === 0 && branch === null && (node.body.verb !== "hold" || index <= 1)
        && resolvedActionMatches(node.body, resolvedAction, bindings);
    case "if": {
      if (resolvedAction !== undefined || index !== 0) return false;
      if (branch === null) return children.length === 0 && status !== "done";
      const chosen = branch === "then" ? node.then : node.otherwise;
      if (!chosen) return children.length === 0 && status === "done";
      return children.length === 1 && childMatches(chosen, 0);
    }
    case "parallel":
    case "sequence": {
      if (resolvedAction !== undefined || branch !== null || children.length > node.children.length) return false;
      if (!children.every((_, position) => childMatches(node.children[position], position))) return false;
      if (node.kind === "parallel") {
        return index === 0 && (status !== "done"
          || (children.length === node.children.length && children.every((child) => child.status === "done")));
      }
      if (index > node.children.length || children.length < index || children.length > index + 1) return false;
      if (children.slice(0, index).some((child) => child.status !== "done")) return false;
      return status === "done" ? index === node.children.length : index < node.children.length;
    }
  }
}

/** A structurally valid cursor can still point outside its instruction after damage. */
export function validCursor(value: unknown, program: InstructionProgram): boolean {
  return isCursor(value) && cursorMatches(program.body, value, [], program.bindings);
}
