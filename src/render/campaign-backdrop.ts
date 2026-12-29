import type { SceneComposition } from "../campaign/level";
import type { WorldState } from "../campaign/types";
import { CAMPAIGN_VIEW_HEIGHT, CAMPAIGN_VIEW_WIDTH } from "./campaign-layout";
import { drawDungeonBackdrop } from "./dungeon-backdrop";
import { drawSpatialTerrain } from "./spatial-scene";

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

export function drawBackdrop(ctx: CanvasRenderingContext2D, world: WorldState, scene: SceneComposition, time: number, reducedMotion: boolean) {
  drawDungeonBackdrop(ctx, time, reducedMotion);
  ctx.fillStyle = `${SKY[world.stageId]}40`;
  ctx.fillRect(0, 0, CAMPAIGN_VIEW_WIDTH, CAMPAIGN_VIEW_HEIGHT);
  SCENERY[world.stageId]?.(ctx, world, reducedMotion ? 0 : (time * 22) % 28);
  drawSpatialTerrain(ctx, world, scene);
}
