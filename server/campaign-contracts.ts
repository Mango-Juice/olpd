import { isRecord } from "../src/game/values.js";
import type { InstructionProgram, StageId, WorldState } from "../src/campaign/types.js";

interface CampaignInterpretRequest {
  text: string;
  stageId: StageId;
  runId: string;
  revision: number;
  attempt: number;
  /** Client snapshot; the route must validate it against the canonical public stage catalog. */
  world: WorldState;
}

export interface CampaignInterpretResult {
  program: InstructionProgram;
  /** Always null: the provider supplies no calibrated probability. */
  confidence: number | null;
  /** Always empty: the provider does not say which words it used. */
  sourceSpans: { actions: never[]; condition: null };
  needsConfirmation: boolean;
}

export function parseCampaignInterpretRequest(value: unknown): CampaignInterpretRequest | null {
  if (!isRecord(value)) return null;
  const keys = Object.keys(value);
  if (keys.length !== 6 || !["text", "stageId", "runId", "revision", "attempt", "world"].every((key) => keys.includes(key))) return null;
  if (typeof value.text !== "string" || typeof value.runId !== "string" || value.runId.trim().length === 0) return null;
  if (!Number.isInteger(value.stageId) || Number(value.stageId) < 1 || Number(value.stageId) > 10) return null;
  if (!Number.isInteger(value.revision) || Number(value.revision) < 0 || !Number.isInteger(value.attempt) || Number(value.attempt) < 1) return null;
  if (!isRecord(value.world) || value.world.stageId !== value.stageId || value.world.attempt !== value.attempt) return null;
  return {
    text: value.text,
    stageId: value.stageId as StageId,
    runId: value.runId,
    revision: Number(value.revision),
    attempt: Number(value.attempt),
    world: value.world as unknown as WorldState,
  };
}
