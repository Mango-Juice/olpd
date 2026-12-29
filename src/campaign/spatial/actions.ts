/** Runs one action of an actor: checks who and what it names, then hands it to travel.ts or handling.ts. */
import type { ActionResult } from '../program';
import type { PhysicalAction, WorldState } from '../types';
import { finish, result, type Attempt } from './attempt.js';
import { isActive } from './collision.js';
import { handleTarget } from './handling.js';
import { approachPlatform, jumpTowardTarget, walkToTarget } from './travel.js';
import type { SpatialChapterDefinition } from './types';

/** Performs one tick of an action on a copy of the world. */
export function executeSpatialAction(source: WorldState, action: PhysicalAction, chapter: SpatialChapterDefinition): ActionResult {
  const scene = chapter.scenes.find(({ id }) => id === source.segmentId);
  if (!scene) return result(source, 'blocked', '현재 공간 정의를 찾을 수 없어요.');
  if (!source.actors[action.actor] || !source.entities[action.target]) return result(source, 'clarification', '현재 공간에 없는 주체나 대상이에요.');
  const world = structuredClone(source);
  const attempt: Attempt = { world, scene, action, actor: world.actors[action.actor], target: world.entities[action.target] };

  switch (action.verb) {
    case 'observe': case 'remember': return observe(attempt);
    case 'move': case 'duck': return walkToTarget(attempt);
    case 'jump': return jumpTowardTarget(attempt);
    case 'board': case 'climb': {
      const platform = scene.bodies.find((body) => body.entity === action.target && body.support && isActive(world, body));
      return platform ? approachPlatform(attempt, platform) : handleTarget(attempt);
    }
    default: return handleTarget(attempt);
  }
}

function observe(attempt: Attempt): ActionResult {
  const { world, target } = attempt;
  if (!world.visible.includes(target.id)) return result(world, 'clarification', '보이는 대상이 아니에요.');
  for (const [property, value] of Object.entries(target.properties)) {
    world.facts.push({ entity: target.id, property, value, attempt: world.attempt, tick: world.tick });
  }
  return finish(attempt, `${target.name}의 상태를 확인했어요.`);
}
