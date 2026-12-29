import type { SceneComposition } from "../campaign/level";
import type { Actor, Entity, EntityId, WorldState } from "../campaign/types";
import { projectSpatialPoint, spatialBodyRect } from "./spatial-geometry";

export const CAMPAIGN_VIEW_WIDTH = 960;
export const CAMPAIGN_VIEW_HEIGHT = 500;

const LABEL_WIDTH = 116;
const LABEL_HEIGHT = 30;

interface Box { x: number; y: number; width: number; height: number }

interface PlacedEntity {
  id: EntityId;
  entity: Entity;
  /** Where the entity stands in the world, before it is hung on an actor. */
  anchorX: number;
  anchorY: number;
  x: number;
  y: number;
  relation: "world" | "held" | "carried";
  actorId?: Actor["id"];
  bodyBounds?: Box;
}

export interface CampaignEntityLayout extends PlacedEntity {
  labelScale: number;
  labelBounds: Box;
}

export interface ActorLayout {
  id: Actor["id"];
  x: number;
  y: number;
  anchorX: number;
  anchorY: number;
  rotation: number;
}

export interface SceneLayout {
  actors: ActorLayout[];
  entities: CampaignEntityLayout[];
}

export function visibleEntities(world: WorldState): Entity[] {
  return [...new Set(world.visible)]
    .map((id) => world.entities[id])
    .filter((entity) => entity && entity.properties.equipment !== true);
}

/** Maps world coordinates to screen positions for the actors, the entities and their name labels. */
export function layoutScene(world: WorldState, scene: SceneComposition, labelScale = 1): SceneLayout {
  const placed = visibleEntities(world).map((entity) => placeEntity(world, scene, entity));
  const actors = Object.values(world.actors).map((actor) => placeActor(actor, placed));
  return { actors, entities: placeLabels(hangOnActors(world, placed, actors), actors, labelScale) };
}

// Rendering never edits a world in place, so a layout stays valid as long as its world.
const layoutCache = new WeakMap<WorldState, Map<SceneComposition, { labelScale: number; layout: SceneLayout }>>();

export function cachedLayout(world: WorldState, scene: SceneComposition, labelScale: number): SceneLayout {
  const byScene = layoutCache.get(world) ?? new Map();
  layoutCache.set(world, byScene);
  let cached = byScene.get(scene);
  if (cached?.labelScale !== labelScale) {
    cached = { labelScale, layout: layoutScene(world, scene, labelScale) };
    byScene.set(scene, cached);
  }
  return cached.layout;
}

function placeEntity(world: WorldState, scene: SceneComposition, entity: Entity): PlacedEntity {
  const { bodies, surfaces } = scene.spatial;
  const ownBodies = bodies.filter((body) => body.entity === entity.id);
  let anchor = projectSpatialPoint(entity.location);
  // A route name belongs on the path, not on the doorway at its destination.
  if (["bridge", "stairs"].includes(String(entity.properties.kind)) && surfaces.length > 2 && !ownBodies.length) {
    const middle = surfaces[Math.floor(surfaces.length / 2)];
    anchor = projectSpatialPoint({ x: (middle.from + middle.to) / 2,
      y: (middle.y + (middle.endY ?? middle.y)) / 2, z: middle.z });
  }
  const rects = ownBodies.map((body) => spatialBodyRect(world, body)).filter((rect) => rect !== null);
  return { id: entity.id, entity, anchorX: anchor.x, anchorY: anchor.y, x: anchor.x, y: anchor.y,
    relation: "world", bodyBounds: rects.length ? enclosingBox(rects) : undefined };
}

function enclosingBox(boxes: Box[]): Box {
  return boxes.map(({ x, y, width, height }) => ({ x, y, width, height })).reduce((all, box) => {
    const x = Math.min(all.x, box.x), y = Math.min(all.y, box.y);
    return { x, y, width: Math.max(all.x + all.width, box.x + box.width) - x,
      height: Math.max(all.y + all.height, box.y + box.height) - y };
  });
}

function placeActor(actor: Actor, placed: PlacedEntity[]): ActorLayout {
  const point = projectSpatialPoint(actor.location);
  const mount = placed.find((entity) => entity.id === actor.riding);
  return { id: actor.id, x: mount?.x ?? point.x, y: mount ? mount.y - 20 : point.y,
    anchorX: point.x, anchorY: point.y,
    rotation: actor.capabilities.includes("gravity:up") ? Math.PI : 0 };
}

/** Held and carried objects follow their actor instead of their own world position. */
function hangOnActors(world: WorldState, placed: PlacedEntity[], actors: ActorLayout[]): PlacedEntity[] {
  const hung = new Map<Actor["id"], number>();
  return placed.map((item) => {
    const owner = Object.values(world.actors).find((actor) => actor.carrying.includes(item.id)
      || item.entity.parent === actor.id || (actor.holding === item.id && item.entity.movable));
    const actor = owner && actors.find((layout) => layout.id === owner.id);
    if (!actor) return item;
    const count = hung.get(owner.id) ?? 0;
    hung.set(owner.id, count + 1);
    const localX = owner.id === "hero" ? 55 : -55;
    const localY = -27 - count * 46;
    const cosine = Math.cos(actor.rotation), sine = Math.sin(actor.rotation);
    return { ...item, actorId: owner.id, relation: owner.holding === item.id ? "held" : "carried",
      x: actor.x + cosine * localX - sine * localY, y: actor.y + sine * localX + cosine * localY,
      anchorX: actor.anchorX, anchorY: actor.anchorY };
  });
}

function overlaps(a: Box, b: Box, padding = 5) {
  return a.x < b.x + b.width + padding && a.x + a.width + padding > b.x
    && a.y < b.y + b.height + padding && a.y + a.height + padding > b.y;
}

function placeLabels(layouts: PlacedEntity[], actors: ActorLayout[], labelScale: number): CampaignEntityLayout[] {
  const labelWidth = LABEL_WIDTH * labelScale;
  const labelHeight = LABEL_HEIGHT * labelScale;
  const occupied = actors.map((actor) => ({ x: actor.x - 36, y: actor.y - 100, width: 72, height: 106 }));
  return layouts.map((layout, index) => {
    const row = index % 2;
    const candidates = [
      { x: layout.x - labelWidth / 2, y: layout.y - 82 - labelHeight - row * (labelHeight + 5) },
      { x: layout.x - labelWidth / 2, y: layout.y + 12 + row * (labelHeight + 5) },
      { x: layout.x + 42, y: layout.y - 54 - labelHeight / 2 },
      { x: layout.x - labelWidth - 42, y: layout.y - 54 - labelHeight / 2 },
      { x: index % 2 ? CAMPAIGN_VIEW_WIDTH - labelWidth - 10 : 10,
        y: 70 + Math.floor(index / 2) * (labelHeight + 8) },
    ];
    const boxes = candidates.map((candidate) => ({
      x: Math.max(8, Math.min(CAMPAIGN_VIEW_WIDTH - labelWidth - 8, candidate.x)),
      y: Math.max(8, Math.min(CAMPAIGN_VIEW_HEIGHT - labelHeight - 8, candidate.y)),
      width: labelWidth,
      height: labelHeight,
    }));
    const chosen = boxes.find((box) => !occupied.some((other) => overlaps(box, other, 3))) ?? boxes[boxes.length - 1];
    occupied.push(chosen);
    return { ...layout, labelScale, labelBounds: chosen };
  });
}

export function hitTestCampaignLayout(layouts: CampaignEntityLayout[], x: number, y: number): EntityId | null {
  const label = [...layouts].reverse().find((layout) => {
    const box = layout.labelBounds;
    return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
  });
  if (label) return label.id;
  const body = [...layouts].reverse().find((layout) => {
    const box = layout.bodyBounds;
    if (!box) return false;
    const dx = layout.x - layout.anchorX, dy = layout.y - layout.anchorY;
    return x >= box.x + dx && x <= box.x + box.width + dx
      && y >= box.y + dy && y <= box.y + box.height + dy;
  });
  if (body) return body.id;
  return [...layouts].reverse().find((layout) => Math.hypot(layout.x - x, layout.y - 30 - y) <= 48)?.id ?? null;
}
