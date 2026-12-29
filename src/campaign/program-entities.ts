import type { EntityId, InstructionProgram, PhysicalAction, Predicate, ProgramNode } from "./types";

type Rename = (id: EntityId) => EntityId;

function renamePredicate(predicate: Predicate, rename: Rename): Predicate {
  switch (predicate.kind) {
    case "not": return { ...predicate, predicate: renamePredicate(predicate.predicate, rename) };
    case "all":
    case "any": return { ...predicate, predicates: predicate.predicates.map((item) => renamePredicate(item, rename)) };
    default: return { ...predicate, entity: rename(predicate.entity) };
  }
}

function renameAction(action: PhysicalAction, rename: Rename): PhysicalAction {
  const references = action.references && Object.fromEntries(Object.entries(action.references)
    .map(([role, reference]) => [role, { ...reference, entity: rename(reference.entity) }]));
  return {
    ...action,
    target: rename(action.target),
    ...(action.destination === undefined ? {} : { destination: rename(action.destination) }),
    ...(action.instrument === undefined ? {} : { instrument: rename(action.instrument) }),
    ...(references ? { references } : {}),
  };
}

function renameNode(node: ProgramNode, rename: Rename): ProgramNode {
  switch (node.kind) {
    case "action": return renameAction(node, rename);
    case "wait": return { ...node, until: renamePredicate(node.until, rename) };
    case "until": return { ...node, condition: renamePredicate(node.condition, rename), body: renameAction(node.body, rename) };
    case "if": return {
      ...node,
      condition: renamePredicate(node.condition, rename),
      then: renameNode(node.then, rename),
      ...(node.otherwise ? { otherwise: renameNode(node.otherwise, rename) } : {}),
    };
    default: return { ...node, children: node.children.map((child) => renameNode(child, rename)) };
  }
}

/** The same instruction pointing at other entities. */
export function renameProgramEntities(program: InstructionProgram, rename: Rename): InstructionProgram {
  return {
    ...program,
    body: renameNode(program.body, rename),
    ...(program.condition ? { condition: renamePredicate(program.condition, rename) } : {}),
  };
}

function predicateEntities(predicate: Predicate): EntityId[] {
  switch (predicate.kind) {
    case "not": return predicateEntities(predicate.predicate);
    case "all":
    case "any": return predicate.predicates.flatMap(predicateEntities);
    default: return [predicate.entity];
  }
}

function nodeEntities(node: ProgramNode): EntityId[] {
  switch (node.kind) {
    case "action":
      return [node.target, node.destination, node.instrument, ...Object.values(node.references ?? {}).map((reference) => reference.entity)]
        .filter((id) => id !== undefined);
    case "wait": return predicateEntities(node.until);
    case "until": return [...predicateEntities(node.condition), ...nodeEntities(node.body)];
    case "if": return [...predicateEntities(node.condition), ...nodeEntities(node.then), ...(node.otherwise ? nodeEntities(node.otherwise) : [])];
    default: return node.children.flatMap(nodeEntities);
  }
}

/** Every entity an instruction names in its condition, actions, or references. */
export function programEntities(program: InstructionProgram): EntityId[] {
  return [...(program.condition ? predicateEntities(program.condition) : []), ...nodeEntities(program.body)];
}
