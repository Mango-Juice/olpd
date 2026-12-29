import type { SceneComposition } from "../campaign/level";
import type { StagePresentation } from "../campaign/run";
import type { Actor, Entity, EntityId, WorldState } from "../campaign/types";
import {
  campaignActorVerb,
  campaignHeroFrame,
  idleHeroFrame,
  spatialCampaignHeroFrame,
  spatialMotionPoint,
} from "./animation";
import { drawConnection, drawEntityShape, drawKeeper, drawWornLetter } from "./campaign-art";
import { PALETTE as C } from "./palette";
import { drawBlockedMotif, drawDungeonBackdrop, drawHero } from "./scene";
import { projectSpatialPoint, spatialBodyRect } from "./spatial-geometry";
import { drawSpatialBody, drawSpatialContactEffect, drawSpatialDeviceSignal, drawSpatialTerrain } from "./spatial-scene";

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

interface ActorLayout {
  id: Actor["id"];
  x: number;
  y: number;
  anchorX: number;
  anchorY: number;
  rotation: number;
}

export interface CampaignSceneOptions {
  world: WorldState;
  scene: SceneComposition;
  time: number;
  reducedMotion: boolean;
  selectedEntityId?: EntityId;
  presentation?: StagePresentation | null;
  playbackProgress?: number;
  labelScale?: number;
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

function cachedLayout(world: WorldState, scene: SceneComposition, labelScale: number): SceneLayout {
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

type Backdrop = (ctx: CanvasRenderingContext2D, world: WorldState, drift: number) => void;

const SKY: Partial<Record<number, string>> = {
  2: "#111b38", 3: "#241a31", 4: "#2d1b29", 5: "#172d31", 6: "#30261f",
  7: "#2a1c35", 8: "#24203c", 9: "#241b37", 10: "#321c2d",
};

/** Faint chapter scenery behind the terrain. */
const SCENERY: Partial<Record<number, Backdrop>> = {
  2: (ctx, _world, drift) => {
    ctx.strokeStyle = "rgba(184,220,222,.28)";
    ctx.lineWidth = 1.5;
    for (let x = -30; x < CAMPAIGN_VIEW_WIDTH + 30; x += 31) {
      ctx.beginPath();
      ctx.moveTo(x + drift, 82);
      ctx.lineTo(x - 8 + drift, 112);
      ctx.stroke();
    }
  },
  3: (ctx) => {
    ctx.strokeStyle = "rgba(246,199,109,.13)";
    ctx.lineWidth = 2;
    for (let y = 105; y < 390; y += 55) {
      ctx.beginPath();
      ctx.moveTo(40, y);
      ctx.lineTo(CAMPAIGN_VIEW_WIDTH - 40, y);
      ctx.stroke();
    }
  },
  4: (ctx) => {
    ctx.strokeStyle = "rgba(246,199,109,.17)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    for (let x = 30; x < CAMPAIGN_VIEW_WIDTH; x += 420) {
      ctx.moveTo(x, 344); ctx.lineTo(x + 180, 344); ctx.quadraticCurveTo(x + 220, 344, x + 220, 304); ctx.lineTo(x + 220, 126);
    }
    ctx.stroke();
  },
  5: (ctx) => {
    ctx.strokeStyle = "rgba(128,215,182,.18)";
    ctx.lineWidth = 3;
    for (let x = 150; x < CAMPAIGN_VIEW_WIDTH; x += 330) {
      ctx.beginPath(); ctx.moveTo(x, 96); ctx.bezierCurveTo(x - 60, 180, x + 70, 260, x, 405); ctx.stroke();
    }
    ctx.fillStyle = "rgba(246,199,109,.65)";
    for (let x = 92; x < CAMPAIGN_VIEW_WIDTH; x += 388) {
      const rotation = (x / 388) % 4 * Math.PI / 2;
      ctx.save(); ctx.translate(x, 146); ctx.rotate(rotation); ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(9, 6); ctx.lineTo(-9, 6); ctx.closePath(); ctx.fill(); ctx.restore();
    }
  },
  6: (ctx) => {
    ctx.fillStyle = "rgba(246,199,109,.08)";
    for (let x = 55; x < CAMPAIGN_VIEW_WIDTH; x += 150) ctx.fillRect(x, 122, 88, 8);
    ctx.strokeStyle = "rgba(246,199,109,.2)";
    ctx.lineWidth = 2;
    for (let x = 98; x < CAMPAIGN_VIEW_WIDTH; x += 150) { ctx.beginPath(); ctx.arc(x, 115, 18, Math.PI, 0); ctx.stroke(); }
  },
  7: (ctx) => {
    ctx.strokeStyle = "rgba(199,131,130,.18)";
    ctx.lineWidth = 12;
    for (let x = 26; x < CAMPAIGN_VIEW_WIDTH; x += 520) { ctx.beginPath(); ctx.moveTo(x, 82); ctx.quadraticCurveTo(x + 124, 180, x + 36, 402); ctx.stroke(); }
    ctx.strokeStyle = "rgba(246,199,109,.16)"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(70, 394); ctx.lineTo(CAMPAIGN_VIEW_WIDTH - 70, 394); ctx.stroke();
  },
  8: (ctx, world) => {
    const fog = Object.values(world.entities).find((entity) => typeof entity.properties.visibleRange === "number");
    const opacity = fog ? Math.max(.025, .22 - Number(fog.properties.visibleRange) * .035) : .08;
    ctx.fillStyle = `rgba(117,190,190,${opacity})`;
    for (let y = 150; y <= 330; y += 72) { ctx.beginPath(); ctx.ellipse(420, y, 390, 23, 0, 0, Math.PI * 2); ctx.fill(); }
  },
  9: (ctx) => {
    ctx.strokeStyle = "rgba(246,199,109,.23)"; ctx.lineWidth = 9;
    for (let x = 380; x < CAMPAIGN_VIEW_WIDTH; x += 520) { ctx.beginPath(); ctx.moveTo(x, 92); ctx.lineTo(x, 406); ctx.stroke(); }
    ctx.lineWidth = 3;
    for (let y = 142; y < 390; y += 74) { for (let x = 380; x < CAMPAIGN_VIEW_WIDTH; x += 520) { ctx.beginPath(); ctx.moveTo(x - 50, y); ctx.lineTo(x + 50, y); ctx.stroke(); } }
  },
  10: (ctx) => {
    ctx.strokeStyle = "rgba(199,131,130,.2)"; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(320, 305, 184, Math.PI, 0); ctx.lineTo(504, 406); ctx.moveTo(136, 305); ctx.lineTo(136, 406); ctx.stroke();
    ctx.strokeStyle = "rgba(246,199,109,.22)"; ctx.lineWidth = 3;
    for (let x = 245; x < CAMPAIGN_VIEW_WIDTH; x += 75) { ctx.beginPath(); ctx.arc(x, 118, 18, 0, Math.PI * 2); ctx.stroke(); }
    // The final mechanisms belong to one dormant warden, even when only a
    // latch or ring is interactive in the foreground.
    ctx.save();
    ctx.translate(560, 386);
    ctx.fillStyle = "rgba(111,116,143,.18)";
    ctx.strokeStyle = "rgba(199,131,130,.26)";
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(-92, 0); ctx.lineTo(-72, -148); ctx.quadraticCurveTo(0, -214, 72, -148); ctx.lineTo(92, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-48, -145); ctx.quadraticCurveTo(0, -192, 48, -145); ctx.lineTo(36, -92); ctx.lineTo(-36, -92); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "rgba(246,199,109,.25)"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-18, -128); ctx.lineTo(-5, -122); ctx.moveTo(18, -128); ctx.lineTo(5, -122); ctx.stroke();
    ctx.restore();
  },
};

function drawBackdrop(ctx: CanvasRenderingContext2D, world: WorldState, scene: SceneComposition, time: number, reducedMotion: boolean) {
  drawDungeonBackdrop(ctx, time, reducedMotion);
  ctx.fillStyle = `${SKY[world.stageId]}40`;
  ctx.fillRect(0, 0, CAMPAIGN_VIEW_WIDTH, CAMPAIGN_VIEW_HEIGHT);
  SCENERY[world.stageId]?.(ctx, world, reducedMotion ? 0 : (time * 22) % 28);
  drawSpatialTerrain(ctx, world, scene);
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** One presentation frame: the recorded worlds on both sides of the step and how far playback has come. */
interface Frame {
  world: WorldState;
  previous: WorldState;
  /** Physical states flip halfway, while positions move smoothly. */
  stateWorld: WorldState;
  presentation: StagePresentation | null;
  progress: number;
  /** Eased share of the way from the previous positions to the final ones. */
  travel: number;
  time: number;
}

/** An actor on its way from its previous position to its final one. */
interface MovingActor extends ActorLayout {
  from: ActorLayout;
  to: ActorLayout;
  moving: boolean;
}

function createFrame({ world, presentation = null, playbackProgress, time, reducedMotion }: CampaignSceneOptions): Frame {
  const progress = clamp(playbackProgress ?? 1);
  const settled = !presentation || presentation.outcome === "revive";
  const step = settled ? 1 : clamp((progress - 0.18) / 0.58);
  const after = presentation?.after ?? world;
  const before = presentation?.before ?? world;
  return { world: after, previous: before, stateWorld: progress < 0.53 ? before : after,
    presentation, progress, travel: step * step * (3 - 2 * step), time: reducedMotion ? 0 : time };
}

const traceOf = (frame: Frame, actorId: string) =>
  frame.presentation?.events.find((event) => event.motion?.actor === actorId)?.motion;

function moveActors(frame: Frame, from: ActorLayout[], to: ActorLayout[]): MovingActor[] {
  return to.map((target) => {
    const start = from.find((item) => item.id === target.id) ?? target;
    const trace = traceOf(frame, target.id);
    const sampled = trace && spatialMotionPoint(trace, clamp((frame.progress - .08) / .64));
    const point = sampled ? projectSpatialPoint(sampled) : {
      x: start.x + (target.x - start.x) * frame.travel,
      y: start.y + (target.y - start.y) * frame.travel,
    };
    return { ...target, ...point, from: start, to: target,
      moving: Math.hypot(target.x - start.x, target.y - start.y) > 1 && frame.travel < 1 };
  });
}

function moveEntities(frame: Frame, from: CampaignEntityLayout[], to: CampaignEntityLayout[], actors: MovingActor[]): CampaignEntityLayout[] {
  return to.map((target) => {
    const actor = actors.find((item) => item.id === target.actorId);
    const finalX = actor ? target.x + (actor.x - actor.to.x) : target.x;
    const finalY = actor ? target.y + (actor.y - actor.to.y) : target.y;
    const start = frame.travel < 1 ? from.find((item) => item.id === target.id) : undefined;
    const x = start ? start.x + (finalX - start.x) * frame.travel : finalX;
    const y = start ? start.y + (finalY - start.y) * frame.travel : finalY;
    return { ...shifted(target, x - target.x, y - target.y), x, y,
      entity: frame.stateWorld.entities[target.id] ?? target.entity };
  });
}

function shifted(layout: CampaignEntityLayout, dx: number, dy: number): CampaignEntityLayout {
  return { ...layout, x: layout.x + dx, y: layout.y + dy,
    labelBounds: { ...layout.labelBounds, x: layout.labelBounds.x + dx, y: layout.labelBounds.y + dy } };
}

function drawConnections(ctx: CanvasRenderingContext2D, entities: CampaignEntityLayout[]) {
  for (const entity of entities) {
    const parent = entities.find((item) => item.id === entity.entity.parent);
    if (parent) drawConnection(ctx, parent, entity);
  }
}

function drawEntity(ctx: CanvasRenderingContext2D, frame: Frame, scene: SceneComposition, layout: CampaignEntityLayout, selected: boolean) {
  const state = frame.stateWorld.entities[layout.id];
  const origin = state ? projectSpatialPoint(state.location) : layout;
  const dx = layout.x - origin.x, dy = layout.y - origin.y;
  drawSpatialBody(ctx, frame.stateWorld, scene, layout.id, dx, dy);
  if (frame.presentation) drawSpatialDeviceSignal(ctx, frame.previous, frame.world, scene, layout.id, frame.progress, dx, dy);
  const bodyDrawn = scene.spatial.bodies.some((body) => body.entity === layout.id && spatialBodyRect(frame.stateWorld, body));
  drawEntityShape(ctx, layout, selected, bodyDrawn);
}

function heroFrame(frame: Frame, actor: MovingActor, entities: CampaignEntityLayout[]) {
  const { presentation, progress } = frame;
  if (!presentation) return { ...idleHeroFrame(frame.time), x: actor.x, y: actor.y, rotation: actor.rotation };
  const motion = { presentation, progress, from: actor.from, to: actor.to, verb: campaignActorVerb(presentation, "hero") };
  const trace = traceOf(frame, "hero");
  if (trace) return spatialCampaignHeroFrame({ ...motion, trace });
  const target = targetOf(frame, "hero", entities);
  return campaignHeroFrame({ ...motion, ...(target ? { contact: { x: target.x, y: target.y - 34 } } : {}) });
}

const targetOf = (frame: Frame, actorId: string, entities: CampaignEntityLayout[]) => {
  const id = frame.presentation?.events.find((event) => event.actor === actorId && event.target)?.target;
  return entities.find((entity) => entity.id === id);
};

/** Draws the hero and returns the pose actually shown, which the carried objects and labels follow. */
function drawHeroActor(ctx: CanvasRenderingContext2D, frame: Frame, actor: MovingActor, entities: CampaignEntityLayout[]) {
  const hero = heroFrame(frame, actor, entities);
  ctx.save(); ctx.translate(hero.x, hero.y); ctx.scale(.64, .64); ctx.translate(-hero.x, -hero.y);
  drawHero(ctx, { ...hero, dust: 0, shadow: 0 }, frame.time); ctx.restore();
  if (frame.presentation?.outcome === "blocked" && frame.progress > 0.76) drawBlockedMotif(ctx, hero, frame.time);
  const wearsLetter = frame.world.visible.some((id) => {
    const entity = frame.world.entities[id];
    return entity?.properties.equipment === true && entity.parent === "hero";
  });
  if (wearsLetter) {
    ctx.save(); ctx.globalAlpha = hero.opacity; ctx.translate(hero.x, hero.y); ctx.rotate(hero.rotation);
    drawWornLetter(ctx, 0, 0); ctx.restore();
  }
  return hero;
}

const KEEPER_STILL_VERBS = ["move", "jump", "duck", "climb", "board", "dismount", "observe", "remember"];

function drawKeeperActor(ctx: CanvasRenderingContext2D, frame: Frame, actor: MovingActor, entities: CampaignEntityLayout[]) {
  const verb = frame.presentation ? campaignActorVerb(frame.presentation, actor.id) : null;
  if (!riding(frame, actor) && !(actor.moving && verb === "jump")) {
    ctx.save(); ctx.translate(actor.x, actor.y); ctx.rotate(actor.rotation);
    ctx.fillStyle = "rgba(5,8,20,.25)"; ctx.beginPath(); ctx.ellipse(0, 2, 29, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  const effort = verb && !KEEPER_STILL_VERBS.includes(verb)
    ? Math.sin(clamp((frame.progress - 0.2) / 0.72) * Math.PI) : 0;
  ctx.save();
  ctx.translate(actor.x, actor.y);
  ctx.rotate(actor.rotation + effort * 0.045);
  ctx.scale(1 - effort * 0.025, 1 + effort * 0.025);
  ctx.scale(.42, .42);
  drawKeeper(ctx, 0, 0); ctx.restore();
  const target = targetOf(frame, actor.id, entities);
  if (target && effort > 0.01 && Math.hypot(target.x - actor.x, target.y - actor.y) < 95) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.85, effort);
    ctx.strokeStyle = C.mintDark;
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(actor.x - 18, actor.y - 35);
    ctx.quadraticCurveTo((actor.x + target.x) / 2, actor.y - 26, target.x, target.y - 34);
    ctx.stroke();
    ctx.fillStyle = C.peachLight;
    ctx.beginPath(); ctx.arc(target.x, target.y - 34, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

const actorState = (frame: Frame, id: Actor["id"]) => frame.stateWorld.actors[id] ?? frame.world.actors[id];
const riding = (frame: Frame, actor: MovingActor) => actorState(frame, actor.id).riding;

/** The arm that keeps hold of a handle once the step has finished playing. */
function drawHoldingArm(ctx: CanvasRenderingContext2D, frame: Frame, actor: { id: Actor["id"]; x: number; y: number; rotation: number }, entities: CampaignEntityLayout[]) {
  if (frame.presentation && frame.progress < 1) return;
  const target = entities.find((entity) => entity.id === actorState(frame, actor.id).holding);
  if (!target) return;
  const cosine = Math.cos(actor.rotation), sine = Math.sin(actor.rotation);
  const contactX = target.x + sine * 25, contactY = target.y - cosine * 25;
  const handX = actor.x + cosine * 23 + sine * 35, handY = actor.y + sine * 23 - cosine * 35;
  ctx.save(); ctx.lineCap = "round";
  for (const [color, width] of [[C.mintDark, 9], ["#dcebc9", 4]] as const) {
    ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(handX, handY); ctx.lineTo(contactX, contactY); ctx.stroke();
  }
  ctx.fillStyle = C.peachLight; ctx.beginPath(); ctx.arc(contactX, contactY, 4, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}

function drawActorName(ctx: CanvasRenderingContext2D, name: string, color: string, x: number, y: number, opacity: number) {
  ctx.save(); ctx.globalAlpha = opacity; ctx.fillStyle = color;
  ctx.font = '600 13px "Noto Sans KR", sans-serif'; ctx.textAlign = "center";
  ctx.fillText(name, x, y);
  ctx.restore();
}

export function renderCampaignScene(ctx: CanvasRenderingContext2D, options: CampaignSceneOptions): CampaignEntityLayout[] {
  const { scene, selectedEntityId } = options;
  const frame = createFrame(options);
  const labelScale = Math.max(1, Math.min(2.3, options.labelScale ?? 1));
  const from = cachedLayout(frame.previous, scene, labelScale);
  const to = cachedLayout(frame.world, scene, labelScale);
  const actors = moveActors(frame, from.actors, to.actors);
  const entities = moveEntities(frame, from.entities, to.entities, actors);

  drawBackdrop(ctx, frame.stateWorld, scene, options.time, options.reducedMotion);
  drawConnections(ctx, entities);
  for (const entity of entities) {
    if (entity.relation !== "carried") drawEntity(ctx, frame, scene, entity, entity.id === selectedEntityId);
  }

  let heroShift = { x: 0, y: 0, opacity: 1 };
  for (const actor of actors) {
    if (actor.id === "hero") {
      const hero = drawHeroActor(ctx, frame, actor, entities);
      heroShift = { x: hero.x - actor.x, y: hero.y - actor.y, opacity: hero.opacity };
      drawHoldingArm(ctx, frame, { ...hero, id: "hero" }, entities);
      drawActorName(ctx, "용사", "#dcebc9", hero.x, hero.y + (hero.rotation === Math.PI ? 78 : -78), hero.opacity);
    } else {
      drawKeeperActor(ctx, frame, actor, entities);
      drawHoldingArm(ctx, frame, actor, entities);
      drawActorName(ctx, "등지기", C.gold, actor.x, actor.y + (actor.rotation === Math.PI ? 47 : -47), 1);
    }
  }
  for (const entity of entities) {
    if (entity.relation !== "carried") continue;
    const shift = entity.actorId === "hero" ? heroShift : { x: 0, y: 0, opacity: 1 };
    ctx.save();
    ctx.globalAlpha = shift.opacity;
    drawEntityShape(ctx, shifted(entity, shift.x, shift.y), entity.id === selectedEntityId);
    ctx.restore();
  }
  drawSpatialContactEffect(ctx, frame.presentation, traceOf(frame, "hero") ?? traceOf(frame, "keeper"), frame.progress);
  return entities;
}
