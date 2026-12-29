/** What travel.ts and handling.ts share: the action being attempted, and the ways it can end. */
import type { ActionResult } from '../program';
import type { Actor, Entity, PhysicalAction, WorldState } from '../types';
import type { Hit } from './collision.js';
import { applyRules, mechanismCrush } from './mechanisms.js';
import type { ContactKind, SpatialMotion, SpatialSceneDefinition } from './types';

/** One action under way. `world`, `actor`, and `target` belong to a copy that the action may change. */
export interface Attempt {
  world: WorldState;
  scene: SpatialSceneDefinition;
  actor: Actor;
  target: Entity;
  action: PhysicalAction;
}

export const HELD_TOO_FAR = '잡고 있는 대상에서 더 멀어질 수 없어요.';
const CONTACT_REASONS: Record<ContactKind, string> = {
  solid: '몸이 닿아 더 갈 수 없어요.', spikes: '가시에 닿았어요.', steam: '뜨거운 김에 닿았어요.',
  heat: '뜨거운 표면에 닿았어요.', crush: '움직이는 구조물에 끼었어요.', water: '물에 빠졌어요.',
  wind: '바람에 밀려 돌아왔어요.', fall: '발 디딜 곳 없이 추락했어요.',
};

export function result(world: WorldState, outcome: ActionResult['outcome'], reason: string, motion?: SpatialMotion): ActionResult {
  return motion ? { world, outcome, reason, motion } : { world, outcome, reason };
}

/** Ends an action whose path was cut short: walls, wind, and lost reach stop the actor; anything else kills. */
export function stoppedBy(world: WorldState, hit: Hit, motion: SpatialMotion): ActionResult {
  if (hit.held) return result(world, 'blocked', HELD_TOO_FAR, motion);
  const survives = hit.kind === 'solid' || hit.kind === 'wind';
  return result(world, survives ? 'blocked' : 'failure', CONTACT_REASONS[hit.kind], motion);
}

/** Completes an action and lets mechanisms answer it, including one that closes on an actor. */
export function finish({ world, scene }: Attempt, reason: string, motion?: SpatialMotion): ActionResult {
  const before = structuredClone(world);
  applyRules(world, scene);
  const crush = mechanismCrush(before, world, scene);
  return crush ? result(world, 'failure', '닫히는 구조물에 끼었어요.', crush) : result(world, 'done', reason, motion);
}
