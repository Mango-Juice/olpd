/** Turns the scene declarations of a chapter into the stage that the run engine plays. */
import { makeHero, makeWorld, type CampaignStageDefinition } from '../level.js';
import type { Actor, WorldState } from '../types';
import { executeSpatialAction } from './actions.js';
import { isCarried } from './collision.js';
import { depthOf, spatialCondition } from './conditions.js';
import { advanceSpatialWorld } from './dynamics.js';
import { applyRules } from './mechanisms.js';
import type { SceneActor, SpatialChapterDefinition, SpatialSceneDefinition } from './types';

type CarryLink = NonNullable<SpatialSceneDefinition['carry']>[number];

export function createSpatialStage(chapter: SpatialChapterDefinition): CampaignStageDefinition {
  return {
    id: chapter.id, title: chapter.title, objective: chapter.objective, contentRevision: 'spatial-v1',
    segments: chapter.scenes.map((scene) => ({
      id: scene.id, title: scene.title, goal: scene.goal, description: scene.goal, hints: scene.hints ?? ['', '', ''],
      scene: { spatial: { bodies: scene.bodies, surfaces: scene.surfaces, ceiling: scene.ceiling } },
      enter: (previous) => enterScene(chapter, scene, previous),
      execute: (world, action) => executeSpatialAction(world, action, chapter),
      advance: (world) => advanceSpatialWorld(world, chapter),
      complete: (world) => scene.goals.every((condition) => spatialCondition(world, condition)),
    })),
    story: chapter.story,
  };
}

function enterScene(chapter: SpatialChapterDefinition, scene: SpatialSceneDefinition, previous: WorldState | null | undefined): WorldState {
  const entities = structuredClone(scene.entities);
  for (const entity of entities) entity.location.region = scene.id;
  const world = makeWorld(chapter.id, scene.id, entities, startActor(scene, 'hero', scene.hero));
  if (scene.keeper) world.actors.keeper = startActor(scene, 'keeper', scene.keeper);
  for (const link of scene.carry ?? []) carryOver(link, previous, world);
  for (const actor of Object.values(world.actors)) {
    actor.carrying = actor.carrying.filter((id) => world.entities[id]?.parent === actor.id);
    for (const entity of Object.values(world.entities)) {
      if (entity.parent === actor.id && !actor.carrying.includes(entity.id)) actor.carrying.push(entity.id);
    }
  }
  applyRules(world, scene);
  return world;
}

function startActor(scene: SpatialSceneDefinition, id: 'hero' | 'keeper', { x, y = 0, ...rest }: SceneActor): Actor {
  return { ...makeHero(scene.id), id, ...rest, location: { region: scene.id, x, y } };
}

/** Continues an object of the previous scene in this one: its state, and its place when it is the same object. */
function carryOver(link: CarryLink, previous: WorldState | null | undefined, world: WorldState): void {
  const source = previous?.entities[link.from], destination = world.entities[link.to];
  if (!source || !destination) return;
  const isSameObject = link.from === link.to;
  if (link.properties) {
    for (const [from, to] of Object.entries(link.properties)) {
      const value = source.properties[from];
      if (value !== undefined) destination.properties[to] = value;
    }
  } else destination.properties = { ...destination.properties, ...source.properties };
  if (link.location ?? isSameObject) {
    destination.location = { ...destination.location, x: source.location.x, y: source.location.y, z: depthOf(source.location) };
  }
  if (isSameObject) destination.parent = isCarried(source) || (source.parent && world.entities[source.parent]) ? source.parent : null;
}
