import { isRecord, isText } from "../game/values";
import { isStageId } from "./catalog";
import type { CampaignRunReference, CampaignState } from "./progress";

export type CampaignRepositoryErrorCode =
  | "unavailable"
  | "blocked"
  | "read"
  | "write"
  | "corrupt"
  | "conflict"
  | "invalid-run"
  | "invalid-state";

export interface CampaignRepositoryError {
  code: CampaignRepositoryErrorCode;
  message: string;
  cause?: unknown;
}

export type CampaignRepositoryResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: CampaignRepositoryError };

export interface CampaignRecoveryRecord {
  kind: "active";
  reference: CampaignRunReference;
  payload: unknown;
  recoveredAt: number;
}

export interface CampaignRepositorySnapshot<Run> {
  state: CampaignState;
  activeRuns: { reference: CampaignRunReference; run: Run }[];
  /** Raw runs from retired content retained outside the current playable campaign. */
  recoveries: CampaignRecoveryRecord[];
}

export interface CampaignDocumentMutation<Result> {
  document: unknown;
  result: Result;
}

/** Where the single campaign document lives. A mutation reads and writes in one transaction. */
export interface CampaignDocumentStore {
  read(): Promise<CampaignRepositoryResult<unknown | null>>;
  mutate<Result>(
    transform: (current: unknown | null) => CampaignRepositoryResult<CampaignDocumentMutation<Result>>,
  ): Promise<CampaignRepositoryResult<Result>>;
}

export function failure(
  code: CampaignRepositoryErrorCode,
  message: string,
  cause?: unknown,
): CampaignRepositoryResult<never> {
  return { ok: false, error: { code, message, ...(cause === undefined ? {} : { cause }) } };
}

export function sameReference(left: CampaignRunReference, right: CampaignRunReference): boolean {
  return left.runId === right.runId && left.stageId === right.stageId;
}

export function sameReferences(left: CampaignRunReference[], right: CampaignRunReference[]): boolean {
  return left.length === right.length
    && left.every((reference) => right.some((candidate) => sameReference(reference, candidate)));
}

export function validReference(value: unknown): value is CampaignRunReference {
  return isRecord(value) && isText(value.runId) && isStageId(value.stageId);
}
