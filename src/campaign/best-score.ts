/** Reading and combining best scores, both when a chapter is completed and when an old document is converted. */
import { isRecord } from "../game/values";

/** A stored score, or null when it is missing or damaged. */
export function scoreOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

/** The best score a first-chapter save carried along with its run. */
export function rememberedBest(payload: unknown): number | null {
  return isRecord(payload) && payload.kind === "legacy" && isRecord(payload.save) ? scoreOrNull(payload.save.best) : null;
}

export function lowerScore(left: number | null, right: number | null): number | null {
  if (left === null || right === null) return left ?? right;
  return Math.min(left, right);
}
