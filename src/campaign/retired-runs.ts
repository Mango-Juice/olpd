import { isFiniteNumber, isOneOf, isRecord, isText } from "../game/values";
import { isStageId } from "./catalog";
import type { CampaignRunReference } from "./progress";
import { sameReference, validReference, type CampaignRecoveryRecord } from "./repository-contract";
import { parseStageRun } from "./run-validation";

/** Up to document version 4, cleared runs of retired content were kept whole as well. */
export type RetiredRunRecord =
  | CampaignRecoveryRecord
  | (Omit<CampaignRecoveryRecord, "kind"> & { kind: "archive"; completedAt: number });

/** A first chapter whose rooms no longer exist: the tutorial and layouts before version 2. */
export function isRetiredChapterOne(state: unknown): boolean {
  return isRecord(state) && typeof state.id === "string"
    && (state.tutorial === true || state.layoutVersion === undefined || state.layoutVersion === 1);
}

export interface ChapterOnePayload {
  kind: "legacy";
  save: { state: Record<string, unknown> };
}

export function isRetiredChapterOnePayload(payload: unknown): payload is ChapterOnePayload {
  return isRecord(payload) && payload.kind === "legacy" && isRecord(payload.save) && isRetiredChapterOne(payload.save.state);
}

interface RetiredRun {
  reference: CampaignRunReference;
  cleared: boolean;
}

/** Version 2 runs can no longer be parsed, so only their identity and phase are read. */
function readVersion2Run(run: unknown): RetiredRun | null {
  if (!isRecord(run) || run.version !== 2 || !isText(run.id)
    || !isStageId(run.stageId) || run.stageId === 1
    || (run.contentRevision !== undefined && run.contentRevision !== "quiet-v1")
    || !isOneOf(run.phase, ["bookmark", "running", "waiting", "blocked", "failed", "cleared"])) return null;
  return { reference: { runId: run.id, stageId: run.stageId }, cleared: run.phase === "cleared" };
}

/** Describes a stage 2+ run played on scenes that have since been replaced. */
export function readRetiredRun(payload: unknown): RetiredRun | null {
  if (!isRecord(payload) || payload.kind !== "world") return null;
  const version2 = readVersion2Run(payload.run);
  if (version2) return version2;
  const run = parseStageRun(payload.run);
  if (run?.contentRevision !== "shared-v1") return null;
  return { reference: { runId: run.id, stageId: run.stageId }, cleared: run.phase === "cleared" };
}

function isTimestamp(value: unknown): boolean {
  return isFiniteNumber(value) && value >= 0;
}

export function isRetiredRunRecord(value: unknown): value is RetiredRunRecord {
  if (!isRecord(value) || !validReference(value.reference) || value.reference.stageId === 1 || !isTimestamp(value.recoveredAt)) return false;
  const run = readRetiredRun(value.payload);
  if (!run || !sameReference(run.reference, value.reference)) return false;
  return run.cleared
    ? value.kind === "archive" && isTimestamp(value.completedAt)
    : value.kind === "active" && value.completedAt === undefined;
}
