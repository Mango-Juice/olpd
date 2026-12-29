import { isCount, isFiniteNumber, isOneOf, isRecord, isScalar, isText } from "../game/values.js";
import { isStageId } from "./catalog.js";
import type { WorldEvent, WorldState } from "./types";

const ACTORS = ["hero", "keeper"];
const MATERIALS = ["wood", "cork", "stone", "metal", "glass", "cloth", "water", "light"];
const MOTIONS = ["walk", "jump", "interact", "solid", "spikes", "steam", "heat", "crush", "water", "wind", "fall"];
const EVENT_OUTCOMES = ["safe", "blocked", "clarification", "failure", "observed", "interrupted"];
const MAX_MOTION_COORDINATE = 1_000_000;

type Entries = Record<string, unknown>;

export function isUniqueTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isText) && new Set(value).size === value.length;
}

function validLocation(value: unknown): boolean {
  return isRecord(value) && isText(value.region) && isFiniteNumber(value.x) && isFiniteNumber(value.y)
    && (value.z === undefined || isFiniteNumber(value.z));
}

function validPropertyOptions(value: unknown): boolean {
  return isRecord(value) && Object.keys(value).length <= 64
    && Object.entries(value).every(([key, options]) => isText(key)
      && Array.isArray(options) && options.length > 0 && options.length <= 64 && options.every(isScalar));
}

function isNonNegative(value: unknown): boolean {
  return isFiniteNumber(value) && value >= 0;
}

function validEntity(id: string, value: unknown): value is Entries {
  return isRecord(value) && value.id === id && isText(value.name) && typeof value.description === "string"
    && (value.publicKind === undefined || (isText(value.publicKind) && [...value.publicKind].length <= 100))
    && isOneOf(value.material, MATERIALS) && typeof value.movable === "boolean"
    && isNonNegative(value.weight) && isNonNegative(value.capacity) && isNonNegative(value.reach)
    && validLocation(value.location) && (value.parent === null || isText(value.parent))
    && isRecord(value.properties) && Object.values(value.properties).every(isScalar)
    && (value.propertyOptions === undefined || validPropertyOptions(value.propertyOptions));
}

/** Every parent exists, and following parents never returns to an entity already passed. */
function validParents(entities: Record<string, Entries>, actors: Entries): boolean {
  return Object.keys(entities).every((id) => {
    const passed = new Set([id]);
    let parent = entities[id].parent;
    while (typeof parent === "string") {
      if (!Object.hasOwn(entities, parent)) return Object.hasOwn(actors, parent);
      if (passed.has(parent)) return false;
      passed.add(parent);
      parent = entities[parent].parent;
    }
    return true;
  });
}

function validActor(id: string, value: unknown, entities: Record<string, Entries>): boolean {
  if (Object.hasOwn(entities, id) || !ACTORS.includes(id)) return false;
  if (!isRecord(value) || value.id !== id || !validLocation(value.location)
    || !isUniqueTextList(value.carrying) || !isUniqueTextList(value.capabilities)
    || !(value.holding === null || isText(value.holding)) || !(value.riding === null || isText(value.riding))) return false;
  const { carrying, holding, riding, route } = value;
  if (route !== undefined && (!isRecord(route) || !isText(route.target) || !Object.hasOwn(entities, route.target)
    || !isCount(route.next) || route.next > 512)) return false;
  if ([...carrying, holding, riding].some((target) => target !== null && !Object.hasOwn(entities, String(target)))) return false;
  // What the actor lists as carried and what the entities call their parent must agree.
  return carrying.every((carried) => entities[carried].parent === id)
    && Object.entries(entities).every(([entityId, entity]) => entity.parent !== id || carrying.includes(entityId));
}

function validFact(value: unknown, maxAttempt: number): boolean {
  return isRecord(value) && isText(value.entity) && isText(value.property) && isScalar(value.value)
    && isCount(value.attempt) && value.attempt >= 1 && value.attempt <= maxAttempt && isCount(value.tick);
}

export function validWorld(value: unknown): value is WorldState {
  if (!isRecord(value) || !isStageId(value.stageId) || value.stageId === 1 || !isText(value.segmentId)
    || !isCount(value.tick)
    || (value.segmentStartedAt !== undefined && (!isCount(value.segmentStartedAt) || value.segmentStartedAt > value.tick))
    || !isCount(value.attempt) || value.attempt < 1
    || !isRecord(value.entities) || !isRecord(value.actors) || !isRecord(value.actors.hero)
    || !isUniqueTextList(value.visible) || !Array.isArray(value.facts)) return false;
  const { attempt, actors, visible, facts } = value;
  if (!Object.entries(value.entities).every(([id, entity]) => validEntity(id, entity))) return false;
  const entities = value.entities as Record<string, Entries>;
  return validParents(entities, actors)
    && Object.entries(actors).every(([id, actor]) => validActor(id, actor, entities))
    && visible.every((id) => Object.hasOwn(entities, id))
    && facts.every((fact) => validFact(fact, attempt));
}

export function parseWorldState(value: unknown): WorldState | null {
  return validWorld(value) ? structuredClone(value) : null;
}

function isMotionCoordinate(value: unknown): boolean {
  return isFiniteNumber(value) && Math.abs(value) <= MAX_MOTION_COORDINATE;
}

function validContact(value: unknown): boolean {
  return isRecord(value) && isMotionCoordinate(value.x) && isMotionCoordinate(value.y)
    && (value.entity === undefined || isText(value.entity))
    && (value.surface === undefined || value.surface === "ceiling");
}

function validMotion(value: unknown): boolean {
  if (!isRecord(value) || (value.actor !== "hero" && value.actor !== "keeper")
    || !isOneOf(value.kind, MOTIONS)
    || (value.target !== undefined && !isText(value.target))
    || (value.issue !== undefined && value.issue !== "out-of-reach" && value.issue !== "needs-partner")
    || !Array.isArray(value.points) || value.points.length < 1 || value.points.length > 512
    || (value.contact !== undefined && !validContact(value.contact))) return false;
  let previousTime = 0;
  for (const point of value.points) {
    if (!isRecord(point) || !isMotionCoordinate(point.x) || !isMotionCoordinate(point.y)
      || (point.z !== undefined && !isMotionCoordinate(point.z))
      || !isFiniteNumber(point.t) || point.t < previousTime || point.t > 1) return false;
    previousTime = point.t;
  }
  return true;
}

function validChange(value: unknown): boolean {
  return isRecord(value) && isText(value.entity) && isText(value.property)
    && (value.before === null || isScalar(value.before)) && (value.after === null || isScalar(value.after));
}

export function validWorldEvent(value: unknown, maxAttempt: number): value is WorldEvent {
  return isRecord(value) && isText(value.id) && isCount(value.tick)
    && isCount(value.attempt) && value.attempt >= 1 && value.attempt <= maxAttempt
    && (value.motion === undefined || validMotion(value.motion))
    && (value.instructionId === null || isText(value.instructionId))
    && (value.actor === null || value.actor === "hero" || value.actor === "keeper")
    && (value.target === null || isText(value.target))
    && isOneOf(value.outcome, EVENT_OUTCOMES)
    && typeof value.reason === "string" && Array.isArray(value.changes) && value.changes.every(validChange);
}
