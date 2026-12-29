/** Where bodies and floors are: what an actor touches or stands on at one point. */
import type { Actor, Entity, WorldState } from '../types';
import { conditionReferences, depthOf, EPS, spatialCondition } from './conditions.js';
import type { ContactKind, SpatialBody, SpatialSceneDefinition, SpatialSurface } from './types';

export const HERO_RADIUS = 0.28;
const DEFAULT_SURFACE_DEPTH = 1.2;
const DEFAULT_BODY_DEPTH = 0.8;
/** Feet rise or drop this much in one step without a jump. */
export const STEP_HEIGHT = 0.18;

export type Hit = {
  kind: ContactKind; x: number; y: number; z?: number;
  entity?: string; surface?: 'ceiling';
  /** Set when the actor would lose reach of this held object, not when something is touched. */
  held?: string;
};

export const actorRadius = (actor: Actor): number => actor.id === 'keeper' ? 0.2 : HERO_RADIUS;
export const isInverted = (actor: Actor): boolean => actor.capabilities.includes('gravity:up');
export const isCarried = (entity: Entity): boolean => entity.parent === 'hero' || entity.parent === 'keeper';
export const bodyDepth = (body?: SpatialBody): number => body?.depth ?? DEFAULT_BODY_DEPTH;

function actorHeight(actor: Actor, duck: boolean): number {
  if (actor.id === 'keeper') return 0.45;
  return duck ? 0.6 : 1;
}

export function isActive(world: WorldState, body: SpatialBody): boolean {
  return !body.active || spatialCondition(world, body.active);
}

export function bodyOf(scene: SpatialSceneDefinition, entity: string): SpatialBody | undefined {
  return scene.bodies.find((body) => body.entity === entity);
}

export function bodyTop(entity: Entity, body: SpatialBody): number {
  return entity.location.y + (body.offsetY ?? 0) + body.height;
}

export function bodyLeft(entity: Entity, body: SpatialBody): number {
  return entity.location.x + (body.offsetX ?? 0) - body.width / 2;
}

function surfaceHeight(surface: SpatialSurface, x: number): number {
  const ratio = (x - surface.from) / (surface.to - surface.from || 1);
  return surface.y + ((surface.endY ?? surface.y) - surface.y) * ratio;
}

/** Highest floor or body top within reach of the feet. `ignored` cannot support itself while it moves. */
export function supportingFloor(world: WorldState, scene: SpatialSceneDefinition, x: number, z: number, feetY: number, maxDrop = 0.16, ignored?: string): number | null {
  const inReach = (y: number) => y <= feetY + STEP_HEIGHT && y >= feetY - maxDrop;
  const floors = scene.surfaces
    .filter((surface) => x >= surface.from - EPS && x <= surface.to + EPS
      && Math.abs(z - (surface.z ?? 0)) <= (surface.depth ?? DEFAULT_SURFACE_DEPTH) / 2 + EPS
      && !(ignored && surface.enabled && conditionReferences(surface.enabled, ignored))
      && (!surface.enabled || spatialCondition(world, surface.enabled)))
    .map((surface) => surfaceHeight(surface, x))
    .filter(inReach);
  for (const body of scene.bodies) {
    if (!body.support || body.entity === ignored || !isActive(world, body)) continue;
    const entity = world.entities[body.entity];
    if (!entity || isCarried(entity)) continue;
    const left = bodyLeft(entity, body), top = bodyTop(entity, body);
    if (Math.abs(z - depthOf(entity.location)) <= bodyDepth(body) / 2 + HERO_RADIUS
      && x + HERO_RADIUS > left + EPS && x - HERO_RADIUS < left + body.width - EPS && inReach(top)) floors.push(top);
  }
  return floors.length ? Math.max(...floors) : null;
}

/** First ceiling or body the actor would overlap with its feet at the given point. */
export function hitBody(world: WorldState, scene: SpatialSceneDefinition, actor: Actor, x: number, y: number, z: number, ignored?: string, duck = false): Hit | null {
  const height = actorHeight(actor, duck), radius = actorRadius(actor), inverted = isInverted(actor);
  if (scene.ceiling !== undefined && (inverted ? y : y + height) > scene.ceiling + EPS) {
    return { kind: 'solid', x, y: scene.ceiling - (inverted ? 0 : height), z, surface: 'ceiling' };
  }
  for (const body of scene.bodies) {
    if (body.entity === ignored || !isActive(world, body)) continue;
    const entity = world.entities[body.entity];
    if (!entity || isCarried(entity)) continue;
    const left = bodyLeft(entity, body);
    const bottom = entity.location.y + (body.offsetY ?? 0);
    const overlapsDepth = Math.abs(z - depthOf(entity.location)) < bodyDepth(body) / 2 + radius - EPS;
    const overlapsWidth = x + radius > left + EPS && x - radius < left + body.width - EPS;
    // Standing on a support touches only its top edge, which is not a collision.
    const overlapsHeight = inverted
      ? y > bottom + EPS && y - height < bottom + body.height - EPS
      : y + height > bottom + EPS && y < bottom + body.height - EPS;
    if (overlapsDepth && overlapsWidth && overlapsHeight) return { kind: body.kind, x, y, z, entity: body.entity };
  }
  return null;
}
