/** Links between objects: applies a scene's rules, and finds an actor a closing part has crushed. */
import type { Entity, WorldState } from '../types';
import { hitBody, isActive } from './collision.js';
import { depthOf, EPS, spatialCondition } from './conditions.js';
import { motionInPlace, SAMPLE } from './movement.js';
import type { SpatialMotion, SpatialRule, SpatialSceneDefinition } from './types';

/** The entity that stores since when a rule has matched, so delayed rules survive saving. */
function ruleOwner(world: WorldState, rule: SpatialRule): Entity | undefined {
  return world.entities[rule.effects[0]?.entity ?? rule.locations?.[0]?.entity ?? ''];
}
const sinceKey = (ruleIndex: number): string => `__spatialRuleSince${ruleIndex}`;

export function ruleMatchedSince(world: WorldState, rule: SpatialRule, ruleIndex: number): number | null {
  const since = ruleOwner(world, rule)?.properties[sinceKey(ruleIndex)];
  return typeof since === 'number' ? since : null;
}

/** Every rule judges the same world, so the order of rules does not chain their effects in one tick. */
export function applyRules(world: WorldState, scene: SpatialSceneDefinition): void {
  const source = structuredClone(world);
  for (const [index, rule] of (scene.rules ?? []).entries()) {
    const matched = spatialCondition(source, rule.when);
    const owner = ruleOwner(world, rule);
    if (owner && matched && ruleMatchedSince(world, rule, index) === null) owner.properties[sinceKey(index)] = world.tick;
    if (owner && !matched) delete owner.properties[sinceKey(index)];
    const since = ruleMatchedSince(world, rule, index);
    const enabled = matched && (!rule.delayTicks || (since !== null && world.tick - since >= rule.delayTicks));
    for (const effect of rule.effects) {
      const target = world.entities[effect.entity];
      const value = enabled ? effect.value : effect.otherwise;
      if (target && value !== undefined) target.properties[effect.property] = value;
    }
    for (const location of rule.locations ?? []) {
      const entity = world.entities[location.entity];
      const selected = enabled ? location : location.otherwise;
      if (entity && selected) entity.location = { ...entity.location, x: selected.x, y: selected.y, z: selected.z ?? 0 };
    }
  }
}

/** Finds an actor touched by a kinematic body that moved or closed between the two worlds. */
export function mechanismCrush(before: WorldState, after: WorldState, scene: SpatialSceneDefinition): SpatialMotion | null {
  for (const body of scene.bodies) {
    if (!body.kinematic || !isActive(after, body)) continue;
    const oldEntity = before.entities[body.entity], newEntity = after.entities[body.entity];
    if (!oldEntity || !newEntity) continue;
    const from = oldEntity.location, to = newEntity.location;
    const wasActive = isActive(before, body);
    const distance = Math.hypot(from.x - to.x, from.y - to.y, depthOf(from) - depthOf(to));
    if (wasActive && distance < EPS) continue;
    const samples = Math.max(1, Math.min(80, Math.ceil(distance / SAMPLE)));
    // A body that just closed appears at its final place; a moving one sweeps the whole path.
    for (let index = wasActive ? 0 : samples; index <= samples; index++) {
      const t = index / samples;
      const location = { ...to, x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: depthOf(from) + (depthOf(to) - depthOf(from)) * t };
      const probe = { ...after, entities: { ...after.entities, [body.entity]: { ...newEntity, location } } };
      for (const actor of Object.values(after.actors)) {
        const { x, y } = actor.location, z = depthOf(actor.location);
        if (hitBody(probe, { ...scene, bodies: [body] }, actor, x, y, z)) {
          return motionInPlace(actor, 'crush', body.entity, { kind: 'crush', x, y, z, entity: body.entity });
        }
      }
    }
  }
  return null;
}
