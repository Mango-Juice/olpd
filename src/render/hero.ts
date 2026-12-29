/** The hero Moru and the marks over their head: pose sprites, gestures, death, revival, joy and a blocked step. */
import { FLOOR_Y, type HeroFrame } from "./animation";
import { PALETTE as C } from "./palette";

interface HeroSpriteSpec {
  x: number;
  y: number;
  width: number;
  height: number;
  baseline: number;
}

const HERO_SHEET_SCALE = 0.3;

const HERO_SPRITES: Record<HeroFrame["pose"], HeroSpriteSpec> = {
  idle: { x: 45, y: 60, width: 340, height: 365, baseline: 344 },
  walk: { x: 500, y: 70, width: 340, height: 355, baseline: 334 },
  jump: { x: 910, y: 40, width: 400, height: 365, baseline: 342 },
  duck: { x: 1370, y: 150, width: 390, height: 270, baseline: 244 },
  detour: { x: 500, y: 70, width: 340, height: 355, baseline: 334 },
  push: { x: 500, y: 70, width: 340, height: 355, baseline: 334 },
  pull: { x: 500, y: 70, width: 340, height: 355, baseline: 334 },
  take: { x: 1370, y: 150, width: 390, height: 270, baseline: 244 },
  place: { x: 1370, y: 150, width: 390, height: 270, baseline: 244 },
  turn: { x: 45, y: 60, width: 340, height: 365, baseline: 344 },
  hold: { x: 45, y: 60, width: 340, height: 365, baseline: 344 },
  pour: { x: 1370, y: 150, width: 390, height: 270, baseline: 244 },
  climb: { x: 500, y: 70, width: 340, height: 355, baseline: 334 },
  interact: { x: 45, y: 60, width: 340, height: 365, baseline: 344 },
  death: { x: 60, y: 520, width: 380, height: 330, baseline: 306 },
  revive: { x: 510, y: 470, width: 420, height: 380, baseline: 356 },
  joy: { x: 990, y: 470, width: 430, height: 380, baseline: 352 },
};
let heroSheet: HTMLImageElement | null = null;

function getHeroSheet() {
  if (!heroSheet && typeof Image !== "undefined") {
    heroSheet = new Image();
    heroSheet.decoding = "async";
    heroSheet.src = "/art/moru-sprite-sheet-v3.png";
  }
  return heroSheet;
}

/** Static canvases redraw once the shared sprite finishes loading. */
export function onHeroSpriteReady(redraw: () => void): () => void {
  const sheet = getHeroSheet();
  if (!sheet) return () => undefined;
  if (sheet.complete && sheet.naturalWidth > 0) { redraw(); return () => undefined; }
  sheet.addEventListener("load", redraw, { once: true });
  return () => sheet.removeEventListener("load", redraw);
}

function drawHeroLoadingSilhouette(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = C.mintDark;
  ctx.beginPath();
  ctx.ellipse(0, -45, 42, 48, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff1d9";
  ctx.beginPath();
  ctx.ellipse(0, -42, 30, 29, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.ink;
  ctx.beginPath();
  ctx.arc(-10, -45, 4, 0, Math.PI * 2);
  ctx.arc(10, -45, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawInteractionGesture(
  ctx: CanvasRenderingContext2D,
  hero: HeroFrame,
) {
  if (!hero.contact || hero.contact.amount <= 0) return;
  const { x, y, rotation, facing, pose, contact } = hero;
  const cosine = Math.cos(rotation);
  const sine = Math.sin(rotation);
  const shoulder = {
    x: x + cosine * facing * 9 + sine * 43,
    y: y + sine * facing * 9 - cosine * 43,
  };
  const distance = Math.hypot(contact.x - shoulder.x, contact.y - shoulder.y);
  if (distance > 92) return;
  const bend = pose === "pull" ? -facing * 18 : facing * 8;
  const elbow = {
    x: (shoulder.x + contact.x) / 2 + bend,
    y: (shoulder.y + contact.y) / 2 + (pose === "place" || pose === "take" ? 9 : -5),
  };
  const drawArm = (verticalOffset: number) => {
    ctx.beginPath();
    ctx.moveTo(shoulder.x, shoulder.y + verticalOffset);
    ctx.quadraticCurveTo(elbow.x, elbow.y + verticalOffset, contact.x, contact.y + verticalOffset);
    ctx.stroke();
  };
  ctx.save();
  ctx.globalAlpha = hero.opacity * Math.min(1, contact.amount);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = C.mintDark;
  ctx.lineWidth = 10;
  drawArm(pose === "push" || pose === "hold" ? -5 : 0);
  if (pose === "push" || pose === "hold") drawArm(5);
  ctx.strokeStyle = "#dcebc9";
  ctx.lineWidth = 5;
  drawArm(pose === "push" || pose === "hold" ? -5 : 0);
  if (pose === "push" || pose === "hold") drawArm(5);
  ctx.fillStyle = C.peachLight;
  for (const offset of pose === "push" || pose === "hold" ? [-5, 5] : [0]) {
    ctx.beginPath();
    ctx.arc(contact.x, contact.y + offset, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  if (pose === "turn") {
    ctx.strokeStyle = C.gold;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(contact.x, contact.y, 13, -0.9, 1.65);
    ctx.stroke();
  }
  if (pose === "pour") {
    ctx.save();
    ctx.translate(elbow.x, elbow.y);
    ctx.rotate(facing * 0.65);
    ctx.fillStyle = C.moonSoft;
    ctx.fillRect(-8, -6, 16, 12);
    ctx.restore();
    ctx.strokeStyle = C.moon;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(elbow.x + facing * 7, elbow.y + 5);
    ctx.quadraticCurveTo(elbow.x + facing * 14, elbow.y + 8, contact.x, contact.y);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawHero(ctx: CanvasRenderingContext2D, hero: HeroFrame, t: number) {
  const { x, y, pose, phase, facing, opacity, scale, rotation } = hero;
  ctx.save();
  ctx.globalAlpha = opacity;
  // Shadow and dust stay smooth; the character itself is a native-resolution sprite.
  if (hero.shadow > 0) {
    const shadowY = pose === "detour" ? y + 3 : FLOOR_Y + 2;
    ctx.fillStyle = `rgba(5,6,18,${0.3 * hero.shadow})`;
    ctx.beginPath();
    ctx.ellipse(
      x,
      shadowY,
      25 * hero.shadow,
      6 * hero.shadow,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  if (hero.dust > 0 && pose !== "death") {
    const dustY = pose === "detour" ? y : FLOOR_Y;
    ctx.fillStyle = "rgba(159,151,178,.25)";
    for (let i = 0; i < 3; i++) {
      const p = (phase * 1.7 + i * 0.31) % 1;
      ctx.beginPath();
      ctx.arc(
        x - facing * (16 + p * 17),
        dustY - p * 8,
        (1 - p) * 3.2,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }
  const sheet = getHeroSheet();
  if (sheet?.complete && sheet.naturalWidth > 0) {
    const sprite = HERO_SPRITES[pose];
    const idleBreathe = pose === "idle" ? Math.sin(t * 2.2) * 0.006 : 0;
    const deathSquash = pose === "death" ? 1 - phase * 0.14 : 1;
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.scale(
      facing * scale * (1 - idleBreathe),
      scale * (1 + idleBreathe) * deathSquash,
    );
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      sheet,
      sprite.x,
      sprite.y,
      sprite.width,
      sprite.height,
      -(sprite.width * HERO_SHEET_SCALE) / 2,
      -sprite.baseline * HERO_SHEET_SCALE,
      sprite.width * HERO_SHEET_SCALE,
      sprite.height * HERO_SHEET_SCALE,
    );
  } else {
    // Avoid an empty first frame while the local PNG is decoding.
    drawHeroLoadingSilhouette(ctx, x, y, scale);
  }
  ctx.restore();
  drawInteractionGesture(ctx, hero);

  if (pose === "death" && hero.fatalKind)
    drawDeathMotif(ctx, x, y, phase, hero.opacity, hero.fatalKind);
  if (pose === "revive") drawReviveMotif(ctx, x, y, phase);
  if (pose === "joy") drawJoyMotif(ctx, x, y, phase);
}

export function drawDeathMotif(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  phase: number,
  opacity: number,
  kind: NonNullable<HeroFrame["fatalKind"]>,
) {
  ctx.save();
  ctx.globalAlpha = Math.min(1, 0.35 + opacity);
  const colors =
    kind === "fall"
      ? ["#b8dcde", "#80d7b6", "#f4f1dc"]
      : ["#f6c76d", "#ffd1aa", "#f4f1dc"];
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + phase * 0.6;
    const distance = 18 + phase * 34;
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.arc(
      x + Math.cos(a) * distance,
      Math.min(y, 414) - 40 + Math.sin(a) * distance * 0.55,
      2 + (i % 3) * 1.5,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.restore();
}

export function drawReviveMotif(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  phase: number,
) {
  const p = Math.min(1, phase / 0.82);
  ctx.save();
  const beam = ctx.createLinearGradient(x, y - 145, x, y + 10);
  beam.addColorStop(0, "rgba(128,215,182,0)");
  beam.addColorStop(0.55, `rgba(128,215,182,${0.13 * (1 - p)})`);
  beam.addColorStop(1, "rgba(128,215,182,0)");
  ctx.fillStyle = beam;
  ctx.fillRect(x - 48, y - 145, 96, 155);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.1 + p * Math.PI * 3;
    const radius = 18 + (i % 4) * 8;
    ctx.globalAlpha = Math.max(0, 0.9 - p * 0.45);
    ctx.fillStyle = i % 3 === 0 ? C.gold : C.mint;
    ctx.beginPath();
    ctx.arc(
      x + Math.cos(a) * radius,
      y - 16 - p * 92 + Math.sin(a) * 11,
      i % 2 === 0 ? 3 : 1.8,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.restore();
}

export function drawJoyMotif(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  phase: number,
) {
  const colors = [C.gold, C.mint, C.peach];
  for (let i = 0; i < 7; i++) {
    const angle = i * 0.9;
    const dist = 18 + phase * 26;
    ctx.fillStyle = colors[i % colors.length];
    ctx.save();
    ctx.translate(x + Math.cos(angle) * dist, y - 42 + Math.sin(angle) * dist);
    ctx.rotate(angle);
    ctx.fillRect(-2, -5, 4, 9);
    ctx.restore();
  }
}

export function drawBlockedMotif(
  ctx: CanvasRenderingContext2D,
  hero: HeroFrame,
  t: number,
) {
  ctx.save();
  ctx.fillStyle = C.gold;
  ctx.globalAlpha = 0.62 + Math.sin(t * 3) * 0.08;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(
      hero.x - 12 + i * 11,
      hero.y - 88 - Math.sin(t * 2 + i) * 2,
      2.5,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  ctx.restore();
}
