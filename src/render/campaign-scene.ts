import type { SceneComposition } from "../campaign/level";
import type { StagePresentation } from "../campaign/run";
import type { Actor, EntityId, WorldState } from "../campaign/types";
import {
  campaignActorVerb,
  campaignHeroFrame,
  idleHeroFrame,
  spatialCampaignHeroFrame,
  spatialMotionPoint,
} from "./animation";
import { drawConnection, drawEntityShape, drawKeeper, drawWornLetter } from "./campaign-art";
import { drawBackdrop } from "./campaign-backdrop";
import { cachedLayout, type ActorLayout, type CampaignEntityLayout } from "./campaign-layout";
import { pathTravel, plainTravel, STATE_CHANGE } from "./campaign-timing";
import { PALETTE as C } from "./palette";
import { drawBlockedMotif, drawHero } from "./hero";
import { projectSpatialPoint, spatialBodyRect } from "./spatial-geometry";
import { drawSpatialBody, drawSpatialContactEffect, drawSpatialDeviceSignal } from "./spatial-scene";

interface CampaignSceneOptions {
  world: WorldState;
  scene: SceneComposition;
  time: number;
  reducedMotion: boolean;
  selectedEntityId?: EntityId;
  presentation?: StagePresentation | null;
  playbackProgress?: number;
  labelScale?: number;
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
  const step = settled ? 1 : plainTravel(progress);
  const after = presentation?.after ?? world;
  const before = presentation?.before ?? world;
  return { world: after, previous: before, stateWorld: progress < STATE_CHANGE ? before : after,
    presentation, progress, travel: step * step * (3 - 2 * step), time: reducedMotion ? 0 : time };
}

const traceOf = (frame: Frame, actorId: string) =>
  frame.presentation?.events.find((event) => event.motion?.actor === actorId)?.motion;

function moveActors(frame: Frame, from: ActorLayout[], to: ActorLayout[]): MovingActor[] {
  return to.map((target) => {
    const start = from.find((item) => item.id === target.id) ?? target;
    const trace = traceOf(frame, target.id);
    const sampled = trace && spatialMotionPoint(trace, pathTravel(frame.progress));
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
