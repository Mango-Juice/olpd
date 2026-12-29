/** Whether a condition written in a scene declaration holds in the current world. */
import type { Location, WorldState } from '../types';
import type { SpatialCondition } from './types';

/** Tolerance for comparing positions and distances. */
export const EPS = 0.001;

export const depthOf = (location: { z?: number }): number => location.z ?? 0;

function position(world: WorldState, id: string): Location | null {
  return world.actors[id]?.location ?? world.entities[id]?.location ?? null;
}

export function spatialCondition(world: WorldState, condition: SpatialCondition): boolean {
  switch (condition.kind) {
    case 'property': return world.entities[condition.entity]?.properties[condition.property] === condition.value;
    case 'near': {
      const a = position(world, condition.entity), b = position(world, condition.target);
      return !!a && !!b && a.region === b.region && Math.hypot(a.x - b.x, a.y - b.y, depthOf(a) - depthOf(b)) <= (condition.distance ?? 0.65) + EPS;
    }
    case 'at': {
      const at = position(world, condition.entity);
      return !!at && Math.hypot(at.x - condition.x, at.y - condition.y, condition.z === undefined ? 0 : depthOf(at) - condition.z) <= (condition.distance ?? 0.35) + EPS;
    }
    case 'parent': return world.entities[condition.entity]?.parent === condition.parent;
    case 'holding': return world.actors[condition.actor]?.holding === condition.entity;
    case 'carrying': return world.actors[condition.actor]?.carrying.includes(condition.entity) ?? false;
    case 'all': return condition.conditions.every((item) => spatialCondition(world, item));
    case 'any': return condition.conditions.some((item) => spatialCondition(world, item));
    case 'not': return !spatialCondition(world, condition.condition);
  }
}

export function conditionReferences(condition: SpatialCondition, entity: string): boolean {
  switch (condition.kind) {
    case 'property': case 'at': case 'parent': case 'holding': case 'carrying': return condition.entity === entity;
    case 'near': return condition.entity === entity || condition.target === entity;
    case 'all': case 'any': return condition.conditions.some((item) => conditionReferences(item, entity));
    case 'not': return conditionReferences(condition.condition, entity);
  }
}
