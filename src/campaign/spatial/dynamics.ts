/** One tick of the world with nobody acting: cycles, transports, rules, and contact that harms or pushes. */
import type { EnvironmentStep } from '../run';
import type { WorldState } from '../types';
import { hitBody } from './collision.js';
import { depthOf, spatialCondition } from './conditions.js';
import { letGo } from './handling.js';
import { applyRules, mechanismCrush, ruleMatchedSince } from './mechanisms.js';
import { heldReachHit, motion, motionInPlace, setActor, windPush } from './movement.js';
import type { SpatialChapterDefinition, SpatialInteraction, SpatialMotion, SpatialSceneDefinition } from './types';

type Transport = Extract<SpatialInteraction, { kind: 'transport' }>;

function transportsIn(scene: SpatialSceneDefinition): Transport[] {
  return (scene.interactions ?? []).filter((entry): entry is Transport => entry.kind === 'transport');
}

/** Advances cycles, transports, rules, and harmful contacts by one tick, independent of any action. */
export function advanceSpatialWorld(source: WorldState, chapter: SpatialChapterDefinition): EnvironmentStep {
  const scene = chapter.scenes.find(({ id }) => id === source.segmentId);
  if (!scene) return { world: source, events: [], canChange: false };
  const world = structuredClone(source);
  world.tick++;
  const localTick = world.tick - (world.segmentStartedAt ?? 0);
  moveCycles(world, scene, localTick);
  for (const transport of transportsIn(scene)) moveTransport(world, scene, transport, localTick);
  applyRules(world, scene);
  const waitKey = temporalPhase(world, scene, localTick);

  const crush = mechanismCrush(source, world, scene);
  if (crush) return contactStep(world, 'spatial-crush', crush, crush.target, waitKey, '움직이는 구조물에 끼었어요.');
  for (const actor of Object.values(world.actors)) {
    const { x, y } = actor.location;
    const hit = hitBody(world, scene, actor, x, y, depthOf(actor.location));
    if (hit?.kind === 'wind') {
      const pushed = windPush(world, scene, actor, actor.location, hit.entity);
      const impact = pushed.hit ?? hit;
      const survives = impact.kind === 'solid' || impact.kind === 'wind';
      return contactStep(world, 'spatial-wind', motion(actor, impact.kind, pushed.points, hit.entity, impact), hit.entity, waitKey,
        survives ? undefined : `${impact.kind}에 닿았어요.`);
    }
    if (hit && hit.kind !== 'solid') {
      return contactStep(world, 'spatial', motionInPlace(actor, hit.kind, hit.entity, hit), hit.entity, waitKey, `${hit.kind}에 닿았어요.`);
    }
  }
  const canChange = !!scene.cycles?.length || transportsIn(scene).length > 0 || !!scene.rules?.some((rule) => rule.delayTicks);
  return { world, events: [], canChange, waitKey };
}

/** Reports one contact. Without a failure the actor was only pushed back by wind. */
function contactStep(world: WorldState, idPrefix: string, trace: SpatialMotion, target: string | undefined, waitKey: string | undefined, failure?: string): EnvironmentStep {
  return {
    world,
    events: [{
      // Ticks restart with every life, so the ID needs the attempt to stay unique within a run.
      id: `${idPrefix}-${world.attempt}-${world.tick}-${trace.actor}`, tick: world.tick, attempt: world.attempt, instructionId: null,
      actor: trace.actor, target: target ?? null, outcome: failure ? 'failure' : 'blocked',
      reason: failure ?? '바람에 밀려 돌아왔어요.', changes: [], motion: trace,
    }],
    ...(failure ? { failure } : {}), canChange: true, waitKey,
  };
}

/** Phase of everything periodic or delayed, so a wait can tell a pause from a full repeated cycle. */
function temporalPhase(world: WorldState, scene: SpatialSceneDefinition, localTick: number): string | undefined {
  const cycles = (scene.cycles ?? []).map((cycle) => localTick % (cycle.values.length * Math.max(1, cycle.ticksPerValue ?? 1) || 1));
  const transports = transportsIn(scene).map(({ period }) => localTick % (Math.max(1, period) * 2));
  const delays = (scene.rules ?? []).flatMap((rule, index) => {
    if (!rule.delayTicks) return [];
    const since = ruleMatchedSince(world, rule, index);
    return [since === null ? -1 : Math.min(rule.delayTicks, world.tick - since)];
  });
  const phases = [...cycles, ...transports, ...delays];
  return phases.length ? JSON.stringify(phases) : undefined;
}

function moveCycles(world: WorldState, scene: SpatialSceneDefinition, localTick: number): void {
  for (const cycle of scene.cycles ?? []) {
    const item = world.entities[cycle.entity];
    if (!item || !cycle.values.length) continue;
    const index = Math.floor(localTick / Math.max(1, cycle.ticksPerValue ?? 1)) % cycle.values.length;
    item.properties[cycle.property] = cycle.values[index];
    const location = cycle.locations?.[index];
    if (location) item.location = { ...item.location, x: location.x, y: location.y, z: location.z ?? 0 };
  }
}

/** Moves a platform back and forth together with its riders and the objects on it. */
function moveTransport(world: WorldState, scene: SpatialSceneDefinition, { entity, from, to, period: authoredPeriod, enabled }: Transport, localTick: number): void {
  const platform = world.entities[entity];
  if (!platform || (enabled && !spatialCondition(world, enabled))) return;
  const period = Math.max(1, authoredPeriod), phase = (localTick % (period * 2)) / period;
  const fraction = phase <= 1 ? phase : 2 - phase;
  const before = platform.location;
  const x = from.x + (to.x - from.x) * fraction, y = from.y + (to.y - from.y) * fraction, z = depthOf(from) + (depthOf(to) - depthOf(from)) * fraction;
  platform.location = { ...before, x, y, z };
  const isAt = (end: Transport['from']) => Math.hypot(x - end.x, y - end.y, z - depthOf(end)) <= 0.8;
  platform.properties.position = isAt(from) ? 'near' : isAt(to) ? 'far' : 'moving';

  const dx = x - before.x, dy = y - before.y;
  for (const rider of Object.values(world.actors)) {
    if (rider.riding !== platform.id) continue;
    setActor(world, rider, rider.location.x + dx, rider.location.y + dy, depthOf(rider.location) + z - depthOf(before));
    if (rider.holding && heldReachHit(world, scene, rider, rider.location.x, rider.location.y, depthOf(rider.location))) {
      const held = world.entities[rider.holding];
      rider.holding = null;
      letGo(held, scene.interactions?.find((item) => item.entity === held.id));
    }
  }
  for (const item of Object.values(world.entities)) {
    if (item.parent === platform.id) item.location = { ...item.location, x: item.location.x + dx, y: item.location.y + dy };
  }
}
