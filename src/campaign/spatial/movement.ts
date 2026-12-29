/** Paths of an actor's body: samples a walk or a jump and reports the first thing it hits. */
import type { Actor, WorldState } from '../types';
import { actorRadius, bodyOf, hitBody, isInverted, STEP_HEIGHT, supportingFloor, type Hit } from './collision.js';
import { depthOf, EPS } from './conditions.js';
import type { SpatialMotion, SpatialSceneDefinition } from './types';

/** Distance an actor covers in one action tick. */
export const WALK_STEP = 0.7;
export const JUMP_RANGE = 2.6;
export const JUMP_HEIGHT = 1.2;
/** Distance between two collision checks along a path. */
export const SAMPLE = 0.04;
/** How long the drop below a missed landing takes, as a share of the jump before it. */
const DROP_TIME = 0.1;

type Point = SpatialMotion['points'][number];
type Path = { points: Point[]; hit?: Hit; reached: boolean };

export function setActor(world: WorldState, actor: Actor, x: number, y: number, z = depthOf(actor.location)): void {
  actor.location = { ...actor.location, x, y, z };
  for (const id of actor.carrying) {
    const item = world.entities[id];
    if (item) item.location = { ...actor.location };
  }
}

/** Replay record of a path. Losing reach is an issue of the same motion; a contact replaces its kind. */
export function motion(actor: Actor, kind: SpatialMotion['kind'], points: Point[], target?: string, hit?: Hit): SpatialMotion {
  if (hit?.held) return { actor: actor.id, kind, target, points, issue: 'out-of-reach' };
  return { actor: actor.id, kind: hit?.kind ?? kind, target, points,
    ...(hit ? { contact: { x: hit.x, y: hit.y, ...(hit.entity ? { entity: hit.entity } : {}), ...(hit.surface ? { surface: hit.surface } : {}) } } : {}) };
}

export function motionInPlace(actor: Actor, kind: SpatialMotion['kind'], target?: string, hit?: Hit): SpatialMotion {
  return motion(actor, kind, [{ ...actor.location, t: 0 }], target, hit);
}

/** Where one stride straight toward the goal ends. */
export function strideToward(actor: Actor, goalX: number, goalZ: number): { x: number; z: number } {
  const { x } = actor.location, z = depthOf(actor.location);
  const fraction = Math.min(1, WALK_STEP / Math.hypot(goalX - x, goalZ - z));
  return { x: x + (goalX - x) * fraction, z: z + (goalZ - z) * fraction };
}

export function heldReachHit(world: WorldState, scene: SpatialSceneDefinition, actor: Actor, x: number, y: number, z: number): Hit | null {
  if (!actor.holding) return null;
  const held = world.entities[actor.holding];
  const entry = scene.interactions?.find((item) => item.entity === held?.id);
  // Joint movable objects can travel with their holders; handles and doors stay fixed.
  if (!held || (entry?.kind !== 'handle' && entry?.kind !== 'door')) return null;
  const body = bodyOf(scene, held.id);
  const reach = Math.max(0.48, body ? body.width / 2 + actorRadius(actor) + 0.03 : 0.48, held.reach * 0.6);
  const inReach = Math.hypot(x - held.location.x, z - depthOf(held.location)) <= reach + EPS
    && Math.abs(y - held.location.y) <= 1.3 + EPS;
  return inReach ? null : { kind: 'solid', x, y, z, held: held.id };
}

function applyGravityArches(world: WorldState, scene: SpatialSceneDefinition, actor: Actor, x: number, y: number, z: number): void {
  for (const entry of scene.interactions ?? []) {
    if (entry.kind !== 'gravity') continue;
    const arch = world.entities[entry.entity];
    if (arch && Math.hypot(x - arch.location.x, y - arch.location.y, z - depthOf(arch.location)) <= 0.7) {
      actor.capabilities = actor.capabilities.filter((item) => !item.startsWith('gravity:')).concat(`gravity:${entry.gravity}`);
    }
  }
}

export function windPush(world: WorldState, scene: SpatialSceneDefinition, actor: Actor, from: { x: number; z?: number }, wind?: string, duck = false): Path {
  return sweptWalk(world, scene, actor, Math.max(0, from.x - 1.2), from.z, wind, duck);
}

/** Walks straight to the target, checking the floor, held reach, and bodies at every sample. */
export function sweptWalk(world: WorldState, scene: SpatialSceneDefinition, actor: Actor, targetX: number, targetZ = depthOf(actor.location), ignored?: string, duck = false): Path {
  const start = { x: actor.location.x, y: actor.location.y, z: depthOf(actor.location), t: 0 };
  const points = [start];
  const distance = targetX - start.x, depth = targetZ - start.z;
  const count = Math.max(1, Math.ceil(Math.hypot(distance, depth) / SAMPLE));
  for (let i = 1; i <= count; i++) {
    const t = i / count;
    const x = start.x + distance * i / count;
    const z = start.z + depth * i / count;
    const previous = points[points.length - 1];
    const stopAtPrevious = (hit: Hit): Path => {
      setActor(world, actor, previous.x, previous.y, previous.z);
      return { points, hit: { ...hit, x: previous.x, y: previous.y, z: previous.z }, reached: false };
    };

    const y = supportingFloor(world, scene, x, z, previous.y);
    if (y === null) {
      const hazard = hitBody(world, scene, actor, x, previous.y - 0.05, z, ignored, duck);
      const landsOnHazard = hazard && hazard.kind !== 'solid';
      const endY = previous.y - (landsOnHazard ? 0.05 : 0.3);
      points.push({ x, y: endY, z, t });
      setActor(world, actor, x, endY, z);
      return { points, hit: landsOnHazard ? { ...hazard, x, y: endY, z } : { kind: 'fall', x, y: previous.y, z }, reached: false };
    }
    // Slopes are traversable only where a step changes feet height gently.
    if (Math.abs(y - previous.y) > STEP_HEIGHT) return { points, hit: { kind: 'solid', x: previous.x, y: previous.y }, reached: false };

    const heldHit = heldReachHit(world, scene, actor, x, y, z);
    if (heldHit) return stopAtPrevious(heldHit);
    applyGravityArches(world, scene, actor, x, y, z);

    const hit = hitBody(world, scene, actor, x, y, z, ignored, duck);
    if (hit?.kind === 'wind') {
      setActor(world, actor, previous.x, previous.y, previous.z);
      const pushed = windPush(world, scene, actor, previous, hit.entity, duck);
      const pushedPoints = pushed.points.slice(1).map((point) => ({ ...point, t: t + point.t * (1 - t) }));
      return { points: [...points, ...pushedPoints], hit: pushed.hit ?? { ...hit, x, y, z }, reached: false };
    }
    if (hit) return stopAtPrevious(hit);
    points.push({ x, y, z, t });
  }
  const end = points[points.length - 1];
  setActor(world, actor, end.x, end.y, end.z);
  return { points, reached: true };
}

function between(from: Point, to: Point, fraction: number) {
  const fromZ = from.z ?? 0, toZ = to.z ?? 0;
  return { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction,
    z: fromZ + (toZ - fromZ) * fraction, t: from.t + (to.t - from.t) * fraction };
}

/** Last free point between a free sample and a colliding one. */
function contactPoint(free: Point, colliding: Point, collides: (point: Point) => boolean) {
  let low = 0, high = 1;
  for (let attempt = 0; attempt < 10; attempt++) {
    const fraction = (low + high) / 2;
    if (collides(between(free, colliding, fraction))) high = fraction;
    else low = fraction;
  }
  return between(free, colliding, low);
}

export function jumpArc(world: WorldState, scene: SpatialSceneDefinition, actor: Actor, landingX: number, landingZ = depthOf(actor.location), ignored?: string): Path {
  const start = { x: actor.location.x, y: actor.location.y, z: depthOf(actor.location), t: 0 };
  const points = [start];
  const count = Math.max(12, Math.ceil(Math.abs(landingX - start.x) / SAMPLE));
  const inverted = isInverted(actor);
  const support = supportingFloor(world, scene, landingX, landingZ, start.y + (inverted ? 0 : JUMP_HEIGHT), 2 * JUMP_HEIGHT + 0.3);
  const landing = support !== null && Math.abs(support - start.y) <= JUMP_HEIGHT + EPS ? support : null;
  for (let i = 1; i <= count; i++) {
    const t = i / count;
    const x = start.x + (landingX - start.x) * t;
    const z = start.z + (landingZ - start.z) * t;
    const y = start.y + ((landing ?? start.y) - start.y) * t + (inverted ? -1 : 1) * 4 * JUMP_HEIGHT * t * (1 - t);
    const previous = points[points.length - 1];
    const heldHit = heldReachHit(world, scene, actor, x, y, z);
    if (heldHit) {
      setActor(world, actor, previous.x, previous.y, previous.z);
      return { points, hit: { ...heldHit, x: previous.x, y: previous.y, z: previous.z }, reached: false };
    }
    const hit = hitBody(world, scene, actor, x, y, z, ignored);
    if (hit) {
      const contact = contactPoint(previous, { x, y, z, t }, (point) => !!hitBody(world, scene, actor, point.x, point.y, depthOf(point), ignored));
      points.push(contact);
      setActor(world, actor, contact.x, contact.y, contact.z);
      return { points, hit: { ...hit, x: contact.x, y: contact.y, z: contact.z }, reached: false };
    }
    points.push({ x, y, z, t });
  }
  if (landing === null) {
    const fallY = start.y + (inverted ? 0.5 : -0.5);
    const arcAndDrop = points.map((point) => ({ ...point, t: point.t / (1 + DROP_TIME) }));
    arcAndDrop.push({ x: landingX, y: fallY, z: landingZ, t: 1 });
    setActor(world, actor, landingX, fallY, landingZ);
    return { points: arcAndDrop, hit: { kind: 'fall', x: landingX, y: start.y, z: landingZ }, reached: false };
  }
  setActor(world, actor, landingX, landing, landingZ);
  return { points, reached: true };
}
