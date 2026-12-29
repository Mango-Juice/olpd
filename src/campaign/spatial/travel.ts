/** Actions that only move the actor: walking to a target and jumping toward or onto one. */
import type { ActionResult } from '../program';
import type { Actor } from '../types';
import { finish, result, stoppedBy, type Attempt } from './attempt.js';
import { actorRadius, bodyDepth, bodyOf, bodyTop, HERO_RADIUS, hitBody, isActive, isInverted, STEP_HEIGHT } from './collision.js';
import { depthOf, EPS } from './conditions.js';
import { applyRules } from './mechanisms.js';
import { JUMP_HEIGHT, JUMP_RANGE, jumpArc, motion, motionInPlace, strideToward, sweptWalk, WALK_STEP } from './movement.js';
import type { SpatialBody, SpatialMotion } from './types';

function isAtWaypoint(actor: Actor, point: { x: number; y: number; z?: number }): boolean {
  return Math.hypot(point.x - actor.location.x, depthOf(point) - depthOf(actor.location)) <= 0.08
    && Math.abs(point.y - actor.location.y) <= 0.25;
}

/** One stride toward the target, or toward the next waypoint when the scene gives the target a route. */
export function walkToTarget(attempt: Attempt): ActionResult {
  const { world, scene, actor, target, action } = attempt;
  if (target.location.region !== actor.location.region) return result(world, 'blocked', '다른 방까지 걸어가는 경로가 없어요.');
  const route = scene.routes?.[target.id];
  let next = actor.route?.target === target.id ? actor.route.next : 0;
  while (route && next < route.length && isAtWaypoint(actor, route[next])) next++;
  actor.route = route && { target: target.id, next };

  const waypoint = route?.[next];
  const goalX = waypoint?.x ?? target.location.x, goalZ = waypoint?.z ?? depthOf(target.location);
  const isLevelWithTarget = () => Math.abs(actor.location.y - target.location.y) <= Math.max(0.5, target.reach);
  if (Math.hypot(goalX - actor.location.x, goalZ - depthOf(actor.location)) < EPS) {
    return isLevelWithTarget()
      ? finish(attempt, `${target.name} 앞에 도착했어요.`, motionInPlace(actor, 'walk', target.id))
      : result(world, 'blocked', '목적지가 다른 높이에 있어 오르는 길이 필요해요.');
  }

  const step = strideToward(actor, goalX, goalZ);
  const walk = sweptWalk(world, scene, actor, step.x, step.z, undefined, action.verb === 'duck');
  const trace = motion(actor, 'walk', walk.points, target.id, walk.hit);
  if (walk.hit) return stoppedBy(world, walk.hit, trace);
  if (waypoint && isAtWaypoint(actor, waypoint)) actor.route = { target: target.id, next: next + 1 };
  if (actor.riding) {
    const platform = world.entities[actor.riding];
    const width = bodyOf(scene, actor.riding)?.width ?? 1;
    if (!platform || Math.abs(actor.location.x - platform.location.x) > width / 2) actor.riding = null;
  }
  applyRules(world, scene);
  const reached = Math.hypot(actor.location.x - target.location.x, depthOf(actor.location) - depthOf(target.location)) <= 0.35 && isLevelWithTarget();
  if (reached) actor.route = undefined;
  return result(world, reached ? 'done' : 'progress', reached ? `${target.name} 앞에 도착했어요.` : `${target.name} 쪽으로 걸었어요.`, trace);
}

/** Nearest body between the actor and the target that a jump has to clear, with its near edge. */
function obstacleAhead({ world, scene, actor, target }: Attempt, direction: number): { body: SpatialBody; edge: number } | undefined {
  const { x: actorX, y: actorY } = actor.location, actorZ = depthOf(actor.location);
  return scene.bodies.flatMap((body) => {
    const entity = world.entities[body.entity];
    if (!entity || body.entity === target.id || !isActive(world, body)) return [];
    const { x } = entity.location;
    const offset = Math.abs(x - actorX);
    const isBehind = direction * (x + direction * (body.width / 2 + actorRadius(actor)) - actorX) <= 0;
    const isStoodOn = body.support && Math.abs(bodyTop(entity, body) - actorY) <= STEP_HEIGHT && offset <= body.width / 2;
    const isOutOfLane = Math.abs(depthOf(entity.location) - actorZ) > bodyDepth(body) / 2 + HERO_RADIUS;
    if (isBehind || isStoodOn || isOutOfLane) return [];
    const isOverlappedFreely = offset < body.width / 2 && !hitBody(world, { ...scene, bodies: [body] }, actor, actorX, actorY, actorZ);
    if (isOverlappedFreely) return [];
    const edge = x - direction * (body.width / 2 + HERO_RADIUS + 0.04);
    return direction * (edge - actorX) > -1.6 && direction * (edge - target.location.x) < 0 ? [{ body, edge }] : [];
  }).sort((a, b) => direction * (a.edge - b.edge))[0];
}

/** Chooses a launch point by trying actual sampled arcs, not by an obstacle name. */
function launchPoint(attempt: Attempt, direction: number): number {
  const { world, scene, actor, target } = attempt;
  const obstacle = obstacleAhead(attempt, direction);
  if (!obstacle) return actor.location.x;
  const farSide = obstacle.edge + direction * (obstacle.body.width + HERO_RADIUS);
  const clears = (x: number) => {
    const trial = structuredClone(world), trialActor = trial.actors[actor.id];
    if (!sweptWalk(trial, scene, trialActor, x).reached || isInverted(trialActor) !== isInverted(actor)) return false;
    const landingX = x + direction * Math.min(JUMP_RANGE, Math.abs(target.location.x - x));
    return jumpArc(trial, scene, trialActor, landingX).reached && direction * (landingX - farSide) > 0;
  };
  return Array.from({ length: 26 }, (_, index) => obstacle.edge - direction * index * 0.06)
    .filter((x) => direction * (target.location.x - x) > 0.45)
    .sort((a, b) => Math.abs(a - actor.location.x) - Math.abs(b - actor.location.x))
    .find(clears) ?? obstacle.edge - direction * 0.3;
}

/** Walks to a launch point first when something is in the way, then jumps toward the target. */
export function jumpTowardTarget(attempt: Attempt): ActionResult {
  const { world, scene, actor, target } = attempt;
  if (actor.id !== 'hero') return result(world, 'blocked', '이 주체는 점프할 수 없어요.');
  if (target.location.region !== actor.location.region) return result(world, 'blocked', '다른 방으로 뛰어넘을 수 없어요.');
  const direction = Math.sign(target.location.x - actor.location.x);
  if (!direction) return result(world, 'blocked', '뛰어넘을 방향을 정할 수 없어요.');

  const runUp = launchPoint(attempt, direction) - actor.location.x;
  if (Math.abs(runUp) > 0.07) {
    const walk = sweptWalk(world, scene, actor, actor.location.x + Math.sign(runUp) * Math.min(WALK_STEP, Math.abs(runUp)));
    const trace = motion(actor, 'walk', walk.points, target.id, walk.hit);
    return walk.hit ? stoppedBy(world, walk.hit, trace) : result(world, 'progress', '도약할 가장자리로 다가갔어요.', trace);
  }

  const landingX = actor.location.x + direction * Math.min(JUMP_RANGE, Math.abs(target.location.x - actor.location.x));
  const arc = jumpArc(world, scene, actor, landingX);
  const trace = motion(actor, 'jump', arc.points, target.id, arc.hit);
  if (arc.hit) return stoppedBy(world, arc.hit, trace);
  actor.riding = null;
  applyRules(world, scene);
  const reached = Math.abs(actor.location.x - target.location.x) <= 0.35;
  return result(world, reached ? 'done' : 'progress', reached ? `${target.name} 쪽에 착지했어요.` : '범위 안에서 점프해 착지했어요.', trace);
}

export function approachPlatform(attempt: Attempt, body: SpatialBody): ActionResult {
  const { world, scene, actor, target, action } = attempt;
  const goalZ = depthOf(target.location);
  if (Math.hypot(target.location.x - actor.location.x, goalZ - depthOf(actor.location)) > JUMP_RANGE - 0.1) {
    const step = strideToward(actor, target.location.x, goalZ);
    const walk = sweptWalk(world, scene, actor, step.x, step.z);
    const trace = motion(actor, 'walk', walk.points, target.id, walk.hit);
    return walk.hit ? stoppedBy(world, walk.hit, trace) : result(world, 'progress', '발판의 도약 범위로 다가갔어요.', trace);
  }
  return jumpOnto(attempt, body, action.verb === 'board');
}

export function jumpOnto(attempt: Attempt, body: SpatialBody, ride = false, blockedTrace?: SpatialMotion): ActionResult {
  const { world, scene, actor, target } = attempt;
  if (bodyTop(target, body) - actor.location.y > JUMP_HEIGHT + EPS) return result(world, 'blocked', '오를 수 있는 높이를 넘어요.', blockedTrace);
  // An actor can walk away from a long object while still holding it.
  if (Math.hypot(target.location.x - actor.location.x, depthOf(target.location) - depthOf(actor.location)) > JUMP_RANGE) {
    return result(world, 'blocked', '오를 수 있는 거리를 넘어요.', blockedTrace);
  }
  const arc = jumpArc(world, scene, actor, target.location.x, depthOf(target.location), target.id);
  const trace = motion(actor, 'jump', arc.points, target.id, arc.hit);
  if (arc.hit) return stoppedBy(world, arc.hit, trace);
  if (ride) actor.riding = target.id;
  return finish(attempt, `${target.name} 위에 올랐어요.`, trace);
}
