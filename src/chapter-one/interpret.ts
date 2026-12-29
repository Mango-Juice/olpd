import { DUNGEON_VERSION, RULES_VERSION } from "../game/content";
import { isInterpretation } from "../game/interpretation";
import type { Interpretation } from "../game/types";
import { postInterpretJson } from "../services/interpret-api";

export async function interpretChapterLine(text: string, signal: AbortSignal): Promise<Interpretation> {
  const data = await postInterpretJson("/api/interpret", { text, dungeonVersion: DUNGEON_VERSION, rulesVersion: RULES_VERSION }, signal);
  const value: unknown = data && typeof data === "object" && "interpretation" in data ? data.interpretation : data;
  if (!isInterpretation(value)) throw new Error("해석 응답이 올바르지 않아요. 다시 시도해 주세요.");
  return value;
}
