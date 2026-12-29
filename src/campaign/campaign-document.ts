import { isRecord } from "../game/values";
import { validateCampaignState, type CampaignRunReference, type CampaignState, type RunCompletionAuthority } from "./progress";
import {
  failure,
  sameReference,
  sameReferences,
  validReference,
  type CampaignRecoveryRecord,
  type CampaignRepositoryResult,
  type CampaignRepositorySnapshot,
} from "./repository-contract";
import { isRetiredRunRecord } from "./retired-runs";

export const DOCUMENT_VERSION = 5;

export interface StoredRun {
  reference: CampaignRunReference;
  payload: unknown;
}

export interface CampaignDocument {
  version: typeof DOCUMENT_VERSION;
  state: CampaignState;
  activeRuns: StoredRun[];
  recoveries: CampaignRecoveryRecord[];
}

export function isCurrentDocument(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && value.version === DOCUMENT_VERSION;
}

export function parseStoredRun<Run>(
  authority: RunCompletionAuthority<Run>,
  payload: unknown,
): CampaignRepositoryResult<{ run: Run; reference: CampaignRunReference }> {
  const message = "저장된 실행 기록을 검증하지 못했습니다.";
  try {
    const run = authority.parse(payload);
    const reference = run === null ? null : authority.describe(run);
    return run === null || !validReference(reference)
      ? failure("corrupt", message)
      : { ok: true, value: { run, reference } };
  } catch (cause) {
    return failure("corrupt", message, cause);
  }
}

export function encodeDocument<Run>(
  authority: RunCompletionAuthority<Run>,
  { state, activeRuns, recoveries }: CampaignRepositorySnapshot<Run>,
): CampaignDocument {
  return {
    version: DOCUMENT_VERSION,
    state,
    activeRuns: activeRuns.map(({ reference, run }) => ({ reference, payload: authority.serialize(run) })),
    recoveries: structuredClone(recoveries),
  };
}

/** Accepts a stored document only when progression and every run it refers to agree. */
export function decodeDocument<Run>(
  authority: RunCompletionAuthority<Run>,
  value: unknown,
): CampaignRepositoryResult<CampaignRepositorySnapshot<Run>> {
  if (!isCurrentDocument(value) || !Array.isArray(value.activeRuns) || !Array.isArray(value.recoveries)
    || Object.hasOwn(value, "archives")) {
    return failure("corrupt", "캠페인 저장 데이터의 구조가 올바르지 않습니다.");
  }
  const validated = validateCampaignState(value.state);
  if (!validated.ok) return failure("corrupt", validated.error.message);
  const state = validated.value;

  const activeRuns: CampaignRepositorySnapshot<Run>["activeRuns"] = [];
  const seen = new Set<string>();
  for (const stored of value.activeRuns) {
    if (!isRecord(stored) || !validReference(stored.reference) || !Object.hasOwn(stored, "payload") || seen.has(stored.reference.runId)) {
      return failure("corrupt", "활성 실행 기록의 구조가 올바르지 않습니다.");
    }
    const parsed = parseStoredRun(authority, stored.payload);
    if (!parsed.ok) return parsed;
    if (!sameReference(parsed.value.reference, stored.reference)) return failure("corrupt", "활성 실행 기록을 검증하지 못했습니다.");
    seen.add(stored.reference.runId);
    activeRuns.push({ reference: stored.reference, run: parsed.value.run });
  }

  const recoveries: CampaignRecoveryRecord[] = [];
  const completedIds = new Set(state.stages.flatMap(({ completion }) => completion ? [completion.run.runId] : []));
  for (const stored of value.recoveries) {
    if (!isRetiredRunRecord(stored) || stored.kind !== "active"
      || seen.has(stored.reference.runId) || completedIds.has(stored.reference.runId)) {
      return failure("corrupt", "개편 전 활성 실행 기록을 검증하지 못했습니다.");
    }
    seen.add(stored.reference.runId);
    recoveries.push(structuredClone(stored));
  }

  const expected = state.stages.flatMap(({ activeRun }) => activeRun ? [activeRun] : []);
  if (!sameReferences(expected, activeRuns.map(({ reference }) => reference))) {
    return failure("corrupt", "캠페인 진행 상태와 활성 실행 기록이 서로 맞지 않습니다.");
  }
  return { ok: true, value: { state, activeRuns, recoveries } };
}
