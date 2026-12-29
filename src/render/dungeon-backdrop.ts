/** The dungeon hall behind every scene. The still part is drawn once and kept as a bitmap. */
import { PALETTE as C } from "./palette";
import { roundedRect, stonePath } from "./shapes";

export const VIEW_WIDTH = 960;
export const VIEW_HEIGHT = 500;

const BACKDROP_ARCHES = [102, 386, 774] as const;
const BACKDROP_PILLARS = [23, 272, 889] as const;

const VINE_LEAVES = [
  [826, 55, -0.5],
  [842, 94, 0.35],
  [827, 135, -0.45],
  [836, 180, 0.35],
  [824, 227, -0.4],
] as const;
const FLOOR_LEAVES = [
  [78, 379],
  [97, 386],
  [748, 389],
  [781, 381],
  [904, 388],
] as const;

function drawStaticBackdrop(ctx: CanvasRenderingContext2D) {
  const bg = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
  bg.addColorStop(0, "#11132f");
  bg.addColorStop(0.42, "#1b1d48");
  bg.addColorStop(0.75, "#2a2852");
  bg.addColorStop(1, "#18162f");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

  // Far cavern silhouettes and a broad shaft make the room feel deep while
  // keeping the upper-left caption area calm.
  ctx.fillStyle = "rgba(7,9,29,.52)";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (let x = 0; x <= VIEW_WIDTH; x += 64) {
    ctx.lineTo(x, 38 + ((x / 64) % 3) * 19);
  }
  ctx.lineTo(VIEW_WIDTH, 0);
  ctx.closePath();
  ctx.fill();

  const shaft = ctx.createLinearGradient(544, 24, 746, 412);
  shaft.addColorStop(0, "rgba(202,238,231,.24)");
  shaft.addColorStop(0.46, "rgba(128,215,182,.10)");
  shaft.addColorStop(1, "rgba(125,158,177,0)");
  ctx.fillStyle = shaft;
  ctx.beginPath();
  ctx.moveTo(596, 0);
  ctx.lineTo(782, 0);
  ctx.lineTo(700, 405);
  ctx.lineTo(484, 405);
  ctx.closePath();
  ctx.fill();

  // Rounded masonry catches dim lavender light instead of reading as stripes.
  for (let row = 0; row < 5; row++) {
    const y = 54 + row * 55;
    const offset = row % 2 ? -35 : 8;
    for (let x = offset; x < VIEW_WIDTH; x += 105) {
      const light = 0.055 + row * 0.009;
      ctx.fillStyle = `rgba(164,157,199,${light})`;
      roundedRect(ctx, x, y, 91, 41, 12);
      ctx.fill();
      ctx.strokeStyle = "rgba(8,9,31,.22)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  ctx.lineWidth = 11;
  for (const x of BACKDROP_ARCHES) {
    const archGlow = ctx.createLinearGradient(x - 100, 160, x + 100, 390);
    archGlow.addColorStop(0, "rgba(112,105,164,.35)");
    archGlow.addColorStop(1, "rgba(44,41,91,.68)");
    ctx.strokeStyle = archGlow;
    ctx.beginPath();
    ctx.arc(x, 258, 98, Math.PI, 0);
    ctx.lineTo(x + 98, 392);
    ctx.moveTo(x - 98, 258);
    ctx.lineTo(x - 98, 392);
    ctx.stroke();
    ctx.fillStyle = "rgba(6,8,29,.42)";
    ctx.beginPath();
    ctx.arc(x, 258, 82, Math.PI, 0);
    ctx.lineTo(x + 82, 392);
    ctx.lineTo(x - 82, 392);
    ctx.closePath();
    ctx.fill();
  }

  // Broken pillars and moss sit in the middle plane.
  for (const x of BACKDROP_PILLARS) {
    ctx.fillStyle = "#302e5b";
    stonePath(ctx, x, 144, 32, 245, 5);
    ctx.fill();
    ctx.fillStyle = "#4c4775";
    ctx.fillRect(x - 7, 140, 46, 9);
    ctx.fillStyle = "rgba(188,180,222,.12)";
    ctx.fillRect(x + 5, 154, 5, 226);
  }

  const mist = ctx.createLinearGradient(0, 300, 0, 408);
  mist.addColorStop(0, "rgba(128,215,182,0)");
  mist.addColorStop(0.62, "rgba(128,215,182,.055)");
  mist.addColorStop(1, "rgba(184,220,222,.11)");
  ctx.fillStyle = mist;
  ctx.fillRect(0, 278, VIEW_WIDTH, 130);
}

type BackdropRaster = {
  image: OffscreenCanvas | HTMLCanvasElement;
  scaleX: number;
  scaleY: number;
  phaseX: number;
  phaseY: number;
};
const backdropRasters = new WeakMap<CanvasRenderingContext2D, BackdropRaster>();

// A 960x500 tile at 3x consumes 17.3 MiB. Larger transforms draw directly.
const MAX_BACKDROP_RASTER_BYTES = 20 * 1024 * 1024;

function drawCachedStaticBackdrop(ctx: CanvasRenderingContext2D) {
  const transform = ctx.getTransform?.();
  const scaleX = transform?.a;
  const scaleY = transform?.d;
  const pixelWidth = scaleX === undefined ? 0 : VIEW_WIDTH * scaleX;
  const pixelHeight = scaleY === undefined ? 0 : VIEW_HEIGHT * scaleY;
  const phaseX = transform ? transform.e - Math.floor(transform.e) : 0;
  const phaseY = transform ? transform.f - Math.floor(transform.f) : 0;
  const cacheable = transform && scaleX > 0 && scaleY > 0
    && transform.b === 0 && transform.c === 0
    && Number.isFinite(transform.e) && Number.isFinite(transform.f)
    && Number.isFinite(pixelWidth) && Number.isFinite(pixelHeight)
    && Math.ceil(phaseX + pixelWidth) * Math.ceil(phaseY + pixelHeight) * 4 <= MAX_BACKDROP_RASTER_BYTES
    && ctx.globalAlpha === 1 && ctx.globalCompositeOperation === "source-over"
    && (!ctx.filter || ctx.filter === "none") && ctx.shadowBlur === 0;
  if (!cacheable || typeof ctx.drawImage !== "function") {
    drawStaticBackdrop(ctx);
    return;
  }

  let raster = backdropRasters.get(ctx);
  if (!raster || raster.scaleX !== scaleX || raster.scaleY !== scaleY
    || Math.abs(raster.phaseX - phaseX) > 1e-9 || Math.abs(raster.phaseY - phaseY) > 1e-9) {
    const rasterWidth = Math.ceil(phaseX + pixelWidth);
    const rasterHeight = Math.ceil(phaseY + pixelHeight);
    const image = typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(rasterWidth, rasterHeight)
      : typeof document !== "undefined" ? document.createElement("canvas") : null;
    if (!image) {
      drawStaticBackdrop(ctx);
      return;
    }
    image.width = rasterWidth;
    image.height = rasterHeight;
    const imageContext = image.getContext("2d") as CanvasRenderingContext2D | null;
    if (!imageContext) {
      drawStaticBackdrop(ctx);
      return;
    }
    imageContext.setTransform(scaleX, 0, 0, scaleY, phaseX, phaseY);
    drawStaticBackdrop(imageContext);
    raster = { image, scaleX, scaleY, phaseX, phaseY };
    backdropRasters.set(ctx, raster);
  }
  // Rasterize at the exact device-pixel phase, then copy pixels without scaling.
  // The existing clip remains in device coordinates across setTransform.
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(raster.image, Math.floor(transform.e), Math.floor(transform.f));
  ctx.restore();
}

export function drawBackdrop(ctx: CanvasRenderingContext2D, t: number, reducedMotion: boolean) {
  drawCachedStaticBackdrop(ctx);
  drawVines(ctx, t, reducedMotion);
}

/** The dungeon wall behind every chapter, clipped to the scene. */
export function drawDungeonBackdrop(ctx: CanvasRenderingContext2D, time: number, reducedMotion: boolean) {
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, VIEW_WIDTH, VIEW_HEIGHT); ctx.clip();
  drawBackdrop(ctx, time, reducedMotion); ctx.restore();
}

function drawVines(
  ctx: CanvasRenderingContext2D,
  t: number,
  reducedMotion: boolean,
) {
  const sway = reducedMotion ? 0 : Math.sin(t * 0.7) * 2;
  ctx.strokeStyle = C.moss;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(820, 0);
  ctx.bezierCurveTo(818 + sway, 55, 852 - sway, 96, 833, 156);
  ctx.bezierCurveTo(818, 195, 846 + sway, 224, 826, 274);
  ctx.stroke();
  ctx.fillStyle = C.leaf;
  for (const [x, y, r] of VINE_LEAVES) {
    ctx.save();
    ctx.translate(x + sway, y);
    ctx.rotate(r);
    ctx.beginPath();
    ctx.ellipse(0, 0, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = "#477764";
  for (const [x, y] of FLOOR_LEAVES) {
    ctx.beginPath();
    ctx.ellipse(x, y, 11, 4, -0.4, 0, Math.PI * 2);
    ctx.fill();
  }
}
