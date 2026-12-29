import type { Entity } from "../campaign/types";
import type { CampaignEntityLayout } from "./campaign-layout";
import { PALETTE as C } from "./palette";
import { roundedRect } from "./shapes";

type Shape = (ctx: CanvasRenderingContext2D, entity: Entity) => void;

const LINE = "rgba(240,237,220,.48)";
const MATERIAL: Record<Entity["material"], string> = {
  wood: "#9d6b45",
  cork: "#c79762",
  stone: C.stoneLight,
  metal: "#8f94aa",
  glass: "rgba(184,220,222,.45)",
  cloth: "#c78382",
  water: "#4b91ac",
  light: C.gold,
};

/** Joins an object to the fixture it was placed on. */
export function drawConnection(ctx: CanvasRenderingContext2D, from: CampaignEntityLayout, to: CampaignEntityLayout) {
  const rope = from.entity.properties.kind === "rope";
  ctx.save();
  ctx.strokeStyle = rope ? "#c89b6b" : "rgba(128,215,182,.58)";
  ctx.lineWidth = rope ? 4 : 3;
  ctx.setLineDash(rope ? [] : [7, 6]);
  ctx.beginPath();
  ctx.moveTo(from.x, from.y - 18);
  const midpoint = (from.x + to.x) / 2;
  ctx.bezierCurveTo(midpoint, from.y + 28, midpoint, to.y + 28, to.x, to.y - 18);
  ctx.stroke();
  ctx.restore();
}

function drawStateRing(
  ctx: CanvasRenderingContext2D,
  on: unknown,
  x = 27,
  y = -59,
) {
  ctx.save();
  ctx.strokeStyle = on ? C.gold : "rgba(240,237,220,.55)";
  ctx.fillStyle = on ? C.gold : C.abyss;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, Math.PI * 2);
  on ? ctx.fill() : ctx.stroke();
  if (!on) {
    ctx.beginPath(); ctx.moveTo(x - 5, y + 5); ctx.lineTo(x + 5, y - 5); ctx.stroke();
  }
  ctx.restore();
}

const drawDoor: Shape = (ctx, entity) => {
  ctx.save();
  ctx.scale(1.55, 1.7);
  ctx.lineWidth = 5;
  ctx.strokeRect(-28, -70, 56, 70);
  if (entity.properties.open) {
    ctx.fillStyle = C.abyss;
    ctx.fillRect(-21, -62, 42, 62);
    ctx.strokeStyle = C.gold;
    ctx.beginPath(); ctx.moveTo(20, -62); ctx.lineTo(34, -70); ctx.lineTo(34, -8); ctx.lineTo(20, 0); ctx.stroke();
  } else {
    ctx.fillStyle = "#686b7f";
    roundedRect(ctx, -22, -62, 44, 62, 3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = C.gold; ctx.beginPath(); ctx.arc(11, -30, 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
};

const drawLatch: Shape = (ctx) => {
  ctx.lineWidth = 6;
  ctx.strokeRect(-28, -43, 56, 20);
  ctx.save();
  ctx.translate(15, -33);
  ctx.rotate(-0.65);
  ctx.fillRect(-31, -5, 62, 10);
  ctx.restore();
  ctx.beginPath(); ctx.arc(-27, -33, 7, 0, Math.PI * 2); ctx.arc(27, -33, 7, 0, Math.PI * 2); ctx.stroke();
  drawStateRing(ctx, false, 0, -61);
};

const drawPinwheel: Shape = (ctx, entity) => {
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(0, 0); ctx.stroke();
  for (let index = 0; index < 4; index++) {
    ctx.save(); ctx.translate(0, -43); ctx.rotate(index * Math.PI / 2);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(11, -24, 29, -16); ctx.lineTo(13, 4); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  ctx.fillStyle = C.gold; ctx.beginPath(); ctx.arc(0, -43, 6, 0, Math.PI * 2); ctx.fill();
  drawStateRing(ctx, entity.properties.spinning);
};

const drawKey: Shape = (ctx) => {
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(-13, -39, 13, 0, Math.PI * 2); ctx.moveTo(-2, -31); ctx.lineTo(28, -4); ctx.lineTo(20, 4); ctx.moveTo(16, -15); ctx.lineTo(25, -24); ctx.stroke();
};

const drawWeight: Shape = (ctx) => {
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(0, -72); ctx.lineTo(0, -50); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -55, 7, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-20, -45); ctx.lineTo(20, -45); ctx.lineTo(28, 0); ctx.lineTo(-28, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = C.abyss; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-10, -32); ctx.lineTo(-10, -12); ctx.stroke();
};

const drawFlag: Shape = (ctx, entity) => {
  ctx.strokeStyle = "#bba785"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -76); ctx.stroke();
  ctx.fillStyle = "#e2b772"; ctx.beginPath(); ctx.moveTo(2, -74);
  if (entity.properties.phase === "drooped") { ctx.quadraticCurveTo(20, -60, 10, -32); ctx.lineTo(2, -47); }
  else { ctx.quadraticCurveTo(25, -83, 45, -69); ctx.lineTo(36, -45); ctx.quadraticCurveTo(18, -58, 2, -49); }
  ctx.closePath(); ctx.fill();
};

const drawRatchet: Shape = (ctx, entity) => {
  const locked = entity.properties.locked;
  ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(0, -82); ctx.lineTo(0, 0); ctx.stroke();
  ctx.lineWidth = 3;
  for (const y of [-64, -34]) { ctx.beginPath(); ctx.arc(0, y, 16, 0, Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = C.gold;
  if (locked) { ctx.fillRect(-26, -57, 10, 46); ctx.fillRect(16, -57, 10, 46); }
  else { ctx.beginPath(); ctx.moveTo(-24, -56); ctx.lineTo(-9, -35); ctx.lineTo(-24, -15); ctx.stroke(); }
  drawStateRing(ctx, locked);
};

const drawArm: Shape = (ctx) => {
  ctx.lineWidth = 13; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-24, -58); ctx.lineTo(2, -38); ctx.lineTo(-18, -18); ctx.stroke();
  ctx.lineCap = "butt";
  ctx.fillStyle = C.gold;
  ctx.beginPath(); ctx.arc(-31, -65, 8, 0, Math.PI * 2); ctx.fill();
};

const drawPlate: Shape = (ctx) => {
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(-37, -5); ctx.lineTo(37, -5); ctx.lineTo(29, 5); ctx.lineTo(-29, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = C.gold; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.rect(-15, -21, 10, 10); ctx.fill();
  ctx.beginPath(); ctx.rect(5, -21, 10, 10); ctx.stroke();
};

const drawFog: Shape = (ctx, entity) => {
  ctx.lineWidth = 4;
  for (let row = 0; row < 3; row++) {
    const y = -54 + row * 18;
    ctx.globalAlpha = (0.38 + row * 0.15) * Math.max(.12, 1 - Number(entity.properties.visibleRange) / 6);
    ctx.beginPath(); ctx.moveTo(-36, y); ctx.bezierCurveTo(-12, y - 9, 12, y + 9, 36, y); ctx.stroke();
  }
};

/** A carried plank keeps the length it spans across the gap, in the world position of that gap. */
const drawPlank: Shape = (ctx, entity) => {
  const from = (4 - entity.location.x) * 80;
  const to = (6 - entity.location.x) * 80;
  ctx.strokeStyle = "rgba(240,237,220,.62)"; ctx.lineWidth = 12;
  ctx.beginPath(); ctx.moveTo(from, 0); ctx.lineTo(to, 0); ctx.stroke();
  ctx.strokeStyle = "rgba(240,237,220,.35)"; ctx.lineWidth = 2;
  for (let step = 0; step <= 8; step++) {
    const x = from + (to - from) * step / 8;
    ctx.beginPath(); ctx.moveTo(x - 7, -5); ctx.lineTo(x + 7, 5); ctx.stroke();
  }
};

const drawCurtain: Shape = (ctx, entity) => {
  const open = entity.properties.open || entity.properties.raised;
  ctx.strokeStyle = "#d9b46e";
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-42, -84); ctx.lineTo(42, -84); ctx.stroke();
  ctx.fillStyle = "#8d5879";
  if (open) {
    for (const x of [-31, 31]) {
      ctx.beginPath(); ctx.moveTo(x - 10, -82); ctx.quadraticCurveTo(x, -44, x - 4, 0); ctx.lineTo(x + 10, 0); ctx.quadraticCurveTo(x + 5, -45, x + 10, -82); ctx.closePath(); ctx.fill();
    }
  } else {
    roundedRect(ctx, -39, -82, 78, 82, 4); ctx.fill();
    ctx.strokeStyle = "rgba(240,237,220,.22)"; ctx.lineWidth = 2;
    for (let x = -26; x <= 26; x += 13) { ctx.beginPath(); ctx.moveTo(x, -79); ctx.lineTo(x, -3); ctx.stroke(); }
  }
  drawStateRing(ctx, open);
};

const drawFlower: Shape = (ctx) => {
  ctx.strokeStyle = C.mint; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -42); ctx.stroke();
  ctx.fillStyle = "#be7fa1";
  for (let index = 0; index < 6; index++) {
    ctx.save(); ctx.translate(0, -48); ctx.rotate(index * Math.PI / 3);
    ctx.beginPath(); ctx.ellipse(0, -13, 8, 17, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  ctx.fillStyle = C.gold; ctx.beginPath(); ctx.arc(0, -48, 8, 0, Math.PI * 2); ctx.fill();
};

const drawLantern: Shape = (ctx, entity) => {
  const lit = entity.properties.lit;
  if (lit) {
    const radius = Math.max(60, Number(entity.properties.lightRadius) * 80);
    const glow = ctx.createRadialGradient(0, -26, 4, 0, -26, radius);
    glow.addColorStop(0, "rgba(246,199,109,.3)"); glow.addColorStop(1, "rgba(246,199,109,0)");
    ctx.fillStyle = glow; ctx.fillRect(-radius, -26 - radius, radius * 2, radius * 2);
  }
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(0, -56, 15, Math.PI, 0); ctx.stroke();
  ctx.strokeRect(-22, -48, 44, 43);
  ctx.fillStyle = lit ? "rgba(246,199,109,.72)" : "rgba(184,220,222,.16)";
  ctx.beginPath(); ctx.moveTo(0, -42); ctx.quadraticCurveTo(17, -21, 0, -9); ctx.quadraticCurveTo(-17, -21, 0, -42); ctx.fill();
  drawStateRing(ctx, lit);
};

const drawExit: Shape = (ctx) => {
  const glow = ctx.createRadialGradient(0, -49, 3, 0, -49, 54);
  glow.addColorStop(0, "rgba(128,215,182,.45)");
  glow.addColorStop(1, "rgba(128,215,182,0)");
  ctx.fillStyle = glow; ctx.fillRect(-58, -112, 116, 116);
  ctx.fillStyle = "rgba(8,11,31,.9)";
  ctx.strokeStyle = "#777894"; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(-42, 0); ctx.lineTo(-42, -57); ctx.arc(0, -57, 42, Math.PI, 0); ctx.lineTo(42, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = C.mint; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(0, -46, 16, .15, Math.PI * 1.75); ctx.stroke();
  ctx.fillStyle = C.gold; ctx.beginPath(); ctx.arc(12, -48, 4, 0, Math.PI * 2); ctx.fill();
};

const drawHook: Shape = (ctx) => {
  ctx.strokeStyle = "#c89b6b"; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, -91); ctx.lineTo(0, -61); ctx.stroke();
  ctx.strokeStyle = "#b8dcde"; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(0, -62); ctx.lineTo(0, -38); ctx.bezierCurveTo(-32, -31, -27, 0, -5, -3); ctx.quadraticCurveTo(17, -6, 14, -27); ctx.stroke();
};

const drawBench: Shape = (ctx) => {
  roundedRect(ctx, -34, -35, 68, 12, 3); ctx.fill(); ctx.stroke();
  for (const px of [-25, 19]) { ctx.fillRect(px, -24, 7, 24); ctx.strokeRect(px, -24, 7, 24); }
};

const drawVent: Shape = (ctx, entity) => {
  roundedRect(ctx, -34, -62, 68, 58, 5); ctx.fill(); ctx.stroke(); ctx.strokeStyle = C.abyss; ctx.lineWidth = 5;
  for (let py = -51; py < -8; py += 11) { ctx.beginPath(); ctx.moveTo(-25, py); ctx.lineTo(25, py); ctx.stroke(); }
  if (entity.properties.active || entity.properties.flowing) {
    ctx.strokeStyle = "rgba(240,237,220,.78)"; ctx.lineWidth = 4;
    for (const x of [-18, 0, 18]) { ctx.beginPath(); ctx.moveTo(x, -66); ctx.bezierCurveTo(x - 9, -78, x + 9, -89, x, -104); ctx.stroke(); }
  }
};

const drawWedge: Shape = (ctx) => {
  ctx.beginPath(); ctx.moveTo(-32, 0); ctx.lineTo(31, 0); ctx.lineTo(20, -25); ctx.closePath(); ctx.fill(); ctx.stroke();
};

const drawLadder: Shape = (ctx) => {
  ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-20, 3); ctx.lineTo(-20, -92); ctx.moveTo(20, 3); ctx.lineTo(20, -92);
  for (let y = -9; y >= -85; y -= 17) { ctx.moveTo(-20, y); ctx.lineTo(20, y); }
  ctx.stroke();
  ctx.fillStyle = "#6f7289"; ctx.fillRect(-29, -99, 58, 10);
};

const drawWindow: Shape = (ctx) => {
  ctx.lineWidth = 4;
  for (let level = 0; level < 3; level++) ctx.strokeRect(-34 + level * 4, -level * 24 - 22, 68 - level * 8, 20);
  ctx.fillStyle = C.gold; ctx.beginPath(); ctx.moveTo(-38, -70); ctx.lineTo(0, -91); ctx.lineTo(38, -70); ctx.closePath(); ctx.fill(); ctx.stroke();
};

const drawPath: Shape = (ctx, entity) => {
  roundedRect(ctx, -40, -16, 80, 18, 5); ctx.fill(); ctx.stroke();
  if (entity.properties.cooled) {
    ctx.strokeStyle = C.mint;
    ctx.beginPath(); ctx.arc(0, -18, 9, 0.2, Math.PI * 1.75); ctx.stroke();
  }
};

const drawCrate: Shape = (ctx) => {
  ctx.beginPath(); ctx.moveTo(-34, -45); ctx.lineTo(-24, -54); ctx.lineTo(34, -54); ctx.lineTo(42, -45); ctx.lineTo(34, 0); ctx.lineTo(-34, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "rgba(240,237,220,.09)";
  ctx.beginPath(); ctx.moveTo(-24, -54); ctx.lineTo(34, -54); ctx.lineTo(42, -45); ctx.lineTo(-34, -45); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#6e5138"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-27, -40); ctx.lineTo(29, -5); ctx.moveTo(29, -40); ctx.lineTo(-27, -5); ctx.stroke();
  ctx.fillStyle = "#b9a26f";
  for (const x of [-30, 26]) for (const y of [-39, -9]) ctx.fillRect(x, y, 5, 5);
};

const drawWater: Shape = (ctx) => {
  ctx.strokeStyle = "#86c9d1"; ctx.lineWidth = 8;
  ctx.beginPath();
  for (let x = -32; x <= 32; x += 8) {
    const y = Math.sin(x / 8) * 3 - 5;
    if (x === -32) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
};

const drawRope: Shape = (ctx) => {
  ctx.strokeStyle = "#c89b6b";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-20, -46);
  ctx.bezierCurveTo(24, -32, -18, -9, 20, 0);
  ctx.stroke();
};

const drawHandle: Shape = (ctx, entity) => {
  ctx.fillStyle = "#5f6378"; ctx.strokeStyle = "rgba(240,237,220,.52)"; ctx.lineWidth = 3;
  roundedRect(ctx, -29, -59, 58, 58, 9); ctx.fill(); ctx.stroke();
  ctx.fillStyle = C.gold;
  for (const [x, y] of [[-20, -50], [20, -50], [-20, -10], [20, -10]] as const) { ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill(); }
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(240,237,220,.7)";
  ctx.beginPath();
  ctx.arc(0, -20, 17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save(); ctx.translate(0, -20); ctx.rotate(entity.properties.open ? Math.PI / 4 : -Math.PI / 4);
  ctx.strokeStyle = C.gold; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -31); ctx.stroke(); ctx.restore();
  if (entity.properties.held || entity.properties.open) drawStateRing(ctx, true, 27, -49);
};

const drawOven: Shape = (ctx, entity) => {
  ctx.beginPath();
  ctx.arc(0, -31, 36, Math.PI, 0);
  ctx.lineTo(36, 0);
  ctx.lineTo(-36, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = C.abyss;
  ctx.beginPath();
  ctx.arc(0, -17, 18, Math.PI, 0);
  ctx.lineTo(18, 0);
  ctx.lineTo(-18, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = C.gold;
  ctx.beginPath();
  ctx.moveTo(0, -53);
  ctx.lineTo(entity.properties.open === true ? 13 : -9, -67);
  ctx.stroke();
};

const drawShelf: Shape = (ctx) => {
  roundedRect(ctx, -35, -12, 70, 12, 3); ctx.fill(); ctx.stroke();
  ctx.fillRect(-30, -50, 6, 39);
  ctx.fillRect(24, -50, 6, 39);
};

const drawBread: Shape = (ctx) => {
  ctx.fillStyle = "#d8aa6c";
  ctx.beginPath(); ctx.ellipse(0, -17, 30, 18, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = "#8b5b3b"; ctx.lineWidth = 3;
  for (const x of [-12, 0, 12]) { ctx.beginPath(); ctx.moveTo(x - 5, -30); ctx.lineTo(x + 2, -7); ctx.stroke(); }
};

const drawWing: Shape = (ctx, entity) => {
  ctx.fillStyle = "#8f94aa";
  ctx.beginPath(); ctx.moveTo(-44, 0); ctx.quadraticCurveTo(-20, -76, 0, -44); ctx.quadraticCurveTo(20, -76, 44, 0); ctx.quadraticCurveTo(0, -28, -44, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  drawStateRing(ctx, entity.properties.folded);
};

/**
 * Kinds without an entry are drawn as a body by `drawSpatialBody`, except `gap`, which only shows its label.
 * A shape is needed even where a body always exists: a revive draws the objects of the entrance
 * while the world is still that of the fatal scene, so they have no body yet.
 */
export const SHAPES: Record<string, Shape | undefined> = {
  alcove: drawPath, bank: drawPath, heat: drawPath, "heated-path": drawPath, meeting: drawPath,
  passage: drawPath, path: drawPath, platform: drawPath, stage: drawPath,
  arm: drawArm, arrival: drawExit, bench: drawBench, "closed-flower": drawFlower, control: drawHandle, crate: drawCrate,
  curtain: drawCurtain, door: drawDoor, duct: drawVent, exit: drawExit, flag: drawFlag, fog: drawFog, handle: drawHandle,
  hook: drawHook, key: drawKey, ladder: drawLadder, lantern: drawLantern, latch: drawLatch, object: drawBread,
  oven: drawOven, plank: drawPlank, plate: drawPlate, ratchet: drawRatchet, rope: drawRope, shelf: drawShelf,
  stairs: drawLadder, vent: drawVent, wall: drawDoor, water: drawWater, wedge: drawWedge, weight: drawWeight,
  wind: drawPinwheel, "wind-panel": drawWing, windmill: drawPinwheel, window: drawWindow, wing: drawWing,
};

export function drawEntityShape(
  ctx: CanvasRenderingContext2D,
  layout: CampaignEntityLayout,
  selected: boolean,
  bodyDrawn = false,
) {
  const { entity, x, y } = layout;
  ctx.save();
  ctx.translate(x, y);
  if (x !== layout.anchorX || y !== layout.anchorY) {
    ctx.strokeStyle = "rgba(184,220,222,.28)";
    ctx.lineWidth = layout.relation === "world" ? 1.5 : 3;
    ctx.setLineDash(layout.relation === "world" ? [3, 4] : []);
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(layout.anchorX - x, layout.anchorY - y + 8);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (!bodyDrawn) {
    ctx.save();
    ctx.fillStyle = MATERIAL[entity.material];
    ctx.strokeStyle = entity.movable ? C.mint : LINE;
    ctx.lineWidth = entity.movable ? 3 : 2;
    SHAPES[String(entity.properties.kind)]?.(ctx, entity);
    ctx.restore();
  }

  const shortName = entity.name.length > 10 ? `${entity.name.slice(0, 9)}…` : entity.name;
  const box = layout.labelBounds;
  const bx = box.x - x;
  const by = box.y - y;
  const labelCenterX = bx + box.width / 2;
  const labelCenterY = by + box.height / 2;
  if (Math.hypot(labelCenterX, labelCenterY + 36) > 86) {
    const angle = Math.atan2(labelCenterY + 36, labelCenterX);
    const startX = Math.cos(angle) * 39;
    const startY = -36 + Math.sin(angle) * 39;
    const endX = labelCenterX - Math.cos(angle) * Math.min(box.width / 2, 34);
    const endY = labelCenterY - Math.sin(angle) * Math.min(box.height / 2, 24);
    ctx.strokeStyle = "rgba(184,220,222,.42)";
    ctx.lineWidth = Math.max(1.5, layout.labelScale);
    ctx.setLineDash([4, 5]);
    ctx.beginPath(); ctx.moveTo(startX, startY); ctx.lineTo(endX, endY); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.fillStyle = selected ? "rgba(33,57,46,.97)" : "rgba(9,11,29,.9)";
  ctx.strokeStyle = selected ? C.mint : layout.relation === "world" ? "rgba(184,220,222,.5)" : C.mint;
  ctx.lineWidth = selected ? 2.5 : 1.5;
  roundedRect(ctx, bx, by, box.width, box.height, 7 * layout.labelScale); ctx.fill(); ctx.stroke();
  if (layout.relation !== "world") {
    ctx.fillStyle = C.mint; ctx.beginPath(); ctx.arc(bx + 9, by + 9, 3.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = "#f0eddc";
  ctx.font = `600 ${14 * layout.labelScale}px "Noto Sans KR", sans-serif`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(shortName, bx + box.width / 2, by + box.height / 2);
  ctx.restore();
}

export function drawKeeper(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = "#6e5138";
  ctx.fillStyle = "#9d6b45";
  ctx.lineWidth = 4;
  roundedRect(ctx, -23, -53, 46, 43, 11); ctx.fill(); ctx.stroke();
  ctx.fillStyle = C.moon;
  ctx.beginPath(); ctx.arc(-8, -39, 3, 0, Math.PI * 2); ctx.arc(8, -39, 3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = C.gold;
  ctx.beginPath(); ctx.arc(0, -63, 15, Math.PI, 0); ctx.lineTo(15, -49); ctx.moveTo(-15, -49); ctx.lineTo(-15, -63); ctx.stroke();
  ctx.fillStyle = "rgba(246,199,109,.7)"; ctx.beginPath(); ctx.moveTo(0, -60); ctx.quadraticCurveTo(9, -51, 0, -45); ctx.quadraticCurveTo(-9, -51, 0, -60); ctx.fill();
  ctx.strokeStyle = "#8f94aa"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(-21, -34); ctx.lineTo(-33, -17); ctx.lineTo(-25, -9); ctx.moveTo(21, -34); ctx.lineTo(34, -23); ctx.moveTo(34, -23); ctx.lineTo(29, -13); ctx.moveTo(34, -23); ctx.lineTo(40, -14); ctx.stroke();
  ctx.strokeStyle = C.gold; ctx.lineWidth = 4;
  for (const foot of [-12, 12]) {
    ctx.beginPath(); ctx.moveTo(foot, -10); ctx.lineTo(foot, 0); ctx.lineTo(foot + 8, 0); ctx.moveTo(foot - 4, -2); ctx.lineTo(foot, -7); ctx.lineTo(foot + 4, -2); ctx.stroke();
  }
  ctx.restore();
}

export function drawWornLetter(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x + 24, y - 39);
  ctx.fillStyle = "#c78382";
  ctx.strokeStyle = "#f0eddc";
  ctx.lineWidth = 2;
  roundedRect(ctx, -10, -8, 20, 15, 3); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-9, -6); ctx.lineTo(0, 1); ctx.lineTo(9, -6); ctx.stroke();
  ctx.restore();
}
