import { describe, expect, it } from "vitest";
import { makeEntity, makeHero, makeWorld } from "../src/campaign/level";
import { SPATIAL_STAGES } from "../src/campaign/spatial/catalog";
import { SHAPES } from "../src/render/campaign-art";
import { hitTestCampaignLayout, layoutScene } from "../src/render/campaign-layout";
import { FLAT_SCENE } from "./fixtures/simple-stage";

describe("campaign scene layout", () => {
  it("lists visible entities once, in declared order, without worn equipment", () => {
    const world = makeWorld(2, "order", [makeEntity("box", "상자", "order", 2), makeEntity("exit", "출구", "order", 9)]);
    world.visible = ["exit", "letter", "box", "exit"];
    expect(world.entities.letter.properties.equipment).toBe(true);
    expect(layoutScene(world, FLAT_SCENE).entities.map((layout) => layout.id)).toEqual(["exit", "box"]);
  });

  it("mounts riders and carried objects on the actor", () => {
    const world = makeWorld(2, "relations", [
      makeEntity("lift", "승강기", "relations", 2),
      makeEntity("bag", "작은 가방", "relations", 7, { movable: true, parent: "hero" }),
    ], makeHero("relations", 2));
    world.actors.hero.riding = "lift";
    world.actors.hero.carrying.push("bag");
    const { actors: [actor], entities: [lift, bag] } = layoutScene(world, FLAT_SCENE);
    expect(actor.x).toBe(lift.x);
    expect(actor.y).toBeLessThan(lift.y);
    expect(bag.relation).toBe("carried");
    expect(Math.abs(bag.x - actor.x)).toBeLessThan(80);
  });

  it("leaves a fixed handle where it is while an actor holds it", () => {
    const world = makeWorld(7, "fixed-hold", [makeEntity("handle", "고정 손잡이", "fixed-hold", 3)]);
    world.actors.hero.holding = "handle";
    expect(layoutScene(world, FLAT_SCENE).entities[0].relation).toBe("world");
  });

  it("turns an actor upside down under reversed gravity", () => {
    const world = makeWorld(5, "gravity", []);
    expect(layoutScene(world, FLAT_SCENE).actors[0].rotation).toBe(0);
    world.actors.hero.capabilities.push("gravity:up");
    expect(layoutScene(world, FLAT_SCENE).actors[0].rotation).toBe(Math.PI);
  });

  it("hit-tests names and shapes in the fixed view", () => {
    const world = makeWorld(2, "hit", [makeEntity("door", "문", "hit", 7)]);
    const { entities } = layoutScene(world, FLAT_SCENE);
    const [{ labelBounds: label, x, y }] = entities;
    expect(hitTestCampaignLayout(entities, label.x + label.width / 2, label.y + label.height / 2)).toBe("door");
    expect(hitTestCampaignLayout(entities, x, y - 30)).toBe("door");
    expect(hitTestCampaignLayout(entities, x + 200, y - 30)).toBeNull();
  });

  it("can draw every authored object, as a shape or as a permanent body", () => {
    const missing = SPATIAL_STAGES.flatMap((stage) => stage.segments).flatMap((segment) => {
      const permanent = segment.scene.spatial.bodies.filter((body) => !body.active).map((body) => body.entity);
      return Object.values(segment.enter(null).entities).filter((entity) => !permanent.includes(entity.id)
        && !SHAPES[String(entity.properties.kind)]).map((entity) => `${segment.id} ${entity.properties.kind}`);
    });
    // Bridges and gaps are part of the terrain; only their names are drawn.
    expect(missing.filter((item) => !/ (bridge|gap)$/.test(item))).toEqual([]);
  });

  it("can draw the objects at a chapter entrance without a body, as the start of a revive does", () => {
    const missing = SPATIAL_STAGES.flatMap((stage) => Object.values(stage.segments[0].enter(null).entities))
      .map((entity) => String(entity.properties.kind)).filter((kind) => !SHAPES[kind]);
    // These have never had a shape: they are only named until their body appears.
    expect(missing).toEqual(["rail", "bridge", "gap"]);
  });
});
