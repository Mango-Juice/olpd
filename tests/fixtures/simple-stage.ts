import { makeEntity, makeWorld, type CampaignStageDefinition, type SceneComposition, type SegmentDefinition } from "../../src/campaign/level.ts";
import { isPublicProperty, resolveActionReferences } from "../../src/campaign/conditions.ts";
import type { ActionResult } from "../../src/campaign/program.ts";
import type { PhysicalAction, WorldState } from "../../src/campaign/types.ts";

/** Just enough physics to drive the run, program and storage layers without a real chapter. */
export function executeSimple(source: WorldState, command: PhysicalAction, walkStep = Infinity): ActionResult {
  const resolution = resolveActionReferences(source, command);
  if (resolution.outcome === "clarification") return { world: source, ...resolution };
  const action = resolution.action;
  const world = structuredClone(source);
  const actor = world.actors[action.actor];
  const target = world.entities[action.target];
  const done = (reason = "명령대로 했어요."): ActionResult => ({ world, outcome: "done", reason });
  switch (action.verb) {
    case "observe":
      for (const [property, value] of Object.entries(target.properties)) {
        if (isPublicProperty(property)) world.facts.push({ entity: target.id, property, value, attempt: world.attempt, tick: world.tick });
      }
      return done();
    case "move": {
      const distance = target.location.x - actor.location.x;
      actor.location.x += Math.sign(distance) * Math.min(Math.abs(distance), walkStep);
      return { ...done(), outcome: actor.location.x === target.location.x ? "done" : "progress" };
    }
    case "take":
      if (!target.movable) return { world: source, outcome: "clarification", reason: "움직이지 않음" };
      if (Math.abs(target.location.x - actor.location.x) > target.reach) return { world: source, outcome: "clarification", reason: "손이 닿지 않아요." };
      target.parent = actor.id;
      actor.carrying.push(target.id);
      return done();
    case "place": {
      const destination = world.entities[action.destination!];
      if (target.weight > destination.capacity) return { world, outcome: "failure", reason: "무게를 견디지 못했어요." };
      target.parent = destination.id;
      return done();
    }
    case "open": target.properties.open = true; return done();
    case "hold": actor.holding = target.id; return done();
    case "release": actor.holding = null; return done();
    default: return { world: source, outcome: "clarification", reason: "이 구간에서 쓰지 않는 행동이에요." };
  }
}

/** One tick passes and nothing else changes. */
export const stillWorld = (world: WorldState) => ({ world: { ...world, tick: world.tick + 1 }, events: [], canChange: false });

export const FLAT_SCENE: SceneComposition = { spatial: { bodies: [], surfaces: [{ from: 0, to: 10, y: 0 }] } };

export const SIMPLE_SEGMENT: SegmentDefinition = {
  id: "02-1", title: "연습 구간", goal: "발판까지 가기", description: "코르크 상자와 발판", hints: ["하나", "둘", "셋"],
  scene: FLAT_SCENE,
  enter: () => makeWorld(2, "02-1", [
    makeEntity("start", "출발 돌턱", "02-1", 0),
    makeEntity("cork", "코르크 상자", "02-1", 1, { material: "cork", movable: true, properties: { kind: "object", afloat: false } }),
    makeEntity("platform", "건너편 발판", "02-1", 6),
  ]),
  execute: executeSimple,
  advance: stillWorld,
  complete: (world) => world.actors.hero.location.x === world.entities.platform.location.x,
};

export const SIMPLE_STAGE: CampaignStageDefinition = {
  id: 2, title: "연습 장", contentRevision: "shared-v1",
  segments: Array.from({ length: 5 }, (_, index) => ({ ...SIMPLE_SEGMENT, id: `02-${index + 1}` })),
  story: { afterSegment: "02-1", object: "platform", text: "" },
};
