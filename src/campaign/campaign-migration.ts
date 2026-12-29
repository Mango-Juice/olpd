import type { SaveData } from "../game/types";
import { isRecord } from "../game/values";
import {
  decodeDocument,
  encodeDocument,
  isCurrentDocument,
  parseStoredRun,
  type CampaignDocument,
  type StoredRun,
} from "./campaign-document";
import {
  createCampaignState,
  validateCampaignState,
  type CampaignCompletion,
  type CampaignRunReference,
  type CampaignState,
  type RunCompletionAuthority,
} from "./progress";
import {
  failure,
  sameReference,
  sameReferences,
  validReference,
  type CampaignRepositoryResult,
  type CampaignRepositorySnapshot,
} from "./repository-contract";
import { isRetiredChapterOne, isRetiredRunRecord, readRetiredRun, type RetiredRunRecord } from "./retired-runs";

const PREVIOUS_VERSION = 4;

interface StoredArchive extends StoredRun {
  completedAt: number;
}

/** Version 4 also kept every cleared run whole. */
interface PreviousDocument {
  version: typeof PREVIOUS_VERSION;
  state: CampaignState;
  activeRuns: StoredRun[];
  archives: StoredArchive[];
  recoveries: RetiredRunRecord[];
}

interface PreviousSnapshot<Run> {
  state: CampaignState;
  activeRuns: CampaignRepositorySnapshot<Run>["activeRuns"];
  archives: { reference: CampaignRunReference; completedAt: number; run: Run }[];
  recoveries: RetiredRunRecord[];
}

interface LegacyRun<Run> {
  run: Run;
  reference: CampaignRunReference;
  payload: unknown;
  cleared: boolean;
}

/** Deep equality for the JSON values a run serializes to. */
export function sameStoredValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (typeof left !== "object" || left === null || typeof right !== "object" || right === null
    || Array.isArray(left) !== Array.isArray(right)) return false;
  const leftEntries = Object.entries(left);
  return leftEntries.length === Object.keys(right).length
    && leftEntries.every(([key, value]) => Object.hasOwn(right, key)
      && sameStoredValue(value, (right as Record<string, unknown>)[key]));
}

function isArchive(value: unknown): value is Record<string, unknown> & { completedAt: number } {
  return isRecord(value) && typeof value.completedAt === "number" && Number.isFinite(value.completedAt) && value.completedAt >= 0;
}

function scoreOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

/** The best score a first-chapter save carried along with its run. */
export function rememberedBest(payload: unknown): number | null {
  return isRecord(payload) && payload.kind === "legacy" && isRecord(payload.save) ? scoreOrNull(payload.save.best) : null;
}

function retiredScore({ kind, payload }: RetiredRunRecord): number | null {
  if (kind !== "archive" || !isRecord(payload) || !isRecord(payload.run) || !isRecord(payload.run.notebook)) return null;
  const deaths = scoreOrNull(payload.run.notebook.deaths);
  const penaltyDeaths = scoreOrNull(payload.run.notebook.penaltyDeaths);
  return deaths === null || penaltyDeaths === null ? null : deaths + penaltyDeaths;
}

export function lowerScore(left: number | null, right: number | null): number | null {
  if (left === null || right === null) return left ?? right;
  return Math.min(left, right);
}

/** Turns first-chapter saves and document versions 2 to 4 into the current document. */
export class CampaignMigration<Run extends object> {
  constructor(
    private readonly authority: RunCompletionAuthority<Run>,
    private readonly migrateLegacyRun: ((save: SaveData) => Run | null) | undefined,
  ) {}

  /** Starts a campaign from what the first chapter saved on its own, if anything. */
  createDocument(writer: string, current: SaveData | null, archived: readonly SaveData[]): CampaignRepositoryResult<CampaignDocument> {
    const previous = this.snapshotFromLegacySaves(writer, current, archived);
    return previous.ok ? this.compact(previous.value) : previous;
  }

  /** Current documents pass through; `archived` adds first-chapter clears stored outside the document. */
  upgradeDocument(value: unknown, writer: string, archived: readonly SaveData[] = []): CampaignRepositoryResult<CampaignDocument> {
    if (isCurrentDocument(value)) return { ok: true, value: value as unknown as CampaignDocument };
    const isPrevious = isRecord(value) && value.version === PREVIOUS_VERSION;
    const document = isPrevious ? { ok: true as const, value } : this.detachRetiredRuns(value, writer);
    if (!document.ok) return document;
    const previous = this.decodePrevious(document.value);
    return previous.ok ? this.compact(previous.value, archived) : previous;
  }

  /** Records first-chapter clears stored outside the document in its completion summary. */
  addLegacyClears(
    snapshot: CampaignRepositorySnapshot<Run>,
    saves: readonly SaveData[],
  ): CampaignRepositoryResult<CampaignDocument> {
    return this.compact({ ...snapshot, archives: [] }, saves);
  }

  private readLegacySave(save: SaveData, requireCleared: boolean): CampaignRepositoryResult<LegacyRun<Run>> {
    if (!this.migrateLegacyRun) {
      return failure("invalid-run", "레거시 실행을 옮길 변환기가 없어 기존 기록을 그대로 보존했습니다.");
    }
    try {
      const migrated = this.migrateLegacyRun(save);
      if (!migrated) return failure("invalid-run", "레거시 실행을 현재 형식으로 변환하지 못했습니다.");
      const payload = this.authority.serialize(migrated);
      const run = this.authority.parse(payload);
      const reference = run && this.authority.describe(run);
      const cleared = run !== null && this.authority.isCleared(run);
      if (!run || !validReference(reference) || reference.stageId !== 1
        || reference.runId !== save.state.id || (requireCleared && !cleared)) {
        return failure("invalid-run", "레거시 실행의 의미 검증에 실패했습니다.");
      }
      return { ok: true, value: { run, reference, payload, cleared } };
    } catch (cause) {
      return failure("invalid-run", "레거시 실행을 현재 형식으로 검증하지 못했습니다.", cause);
    }
  }

  private snapshotFromLegacySaves(
    writer: string,
    current: SaveData | null,
    archived: readonly SaveData[],
  ): CampaignRepositoryResult<PreviousSnapshot<Run>> {
    const archives = new Map<string, LegacyRun<Run> & { completedAt: number }>();
    const addArchive = (legacy: LegacyRun<Run>, completedAt: number): CampaignRepositoryResult<void> => {
      const duplicate = archives.get(legacy.reference.runId);
      if (duplicate && (duplicate.completedAt !== completedAt || !sameStoredValue(duplicate.payload, legacy.payload))) {
        return failure("conflict", "같은 ID의 레거시 완료 기록 내용이 서로 달라 마이그레이션하지 않았습니다.");
      }
      if (!duplicate) archives.set(legacy.reference.runId, { ...legacy, completedAt });
      return { ok: true, value: undefined };
    };

    for (const save of archived) {
      const legacy = this.readLegacySave(save, true);
      if (!legacy.ok) return legacy;
      const added = addArchive(legacy.value, save.savedAt);
      if (!added.ok) return added;
    }

    let activeRun: LegacyRun<Run> | null = null;
    const abandoned = current !== null && isRetiredChapterOne(current.state)
      && (current.state.tutorial || current.state.phase !== "cleared");
    if (current !== null && !abandoned) {
      const legacy = this.readLegacySave(current, false);
      if (!legacy.ok) return legacy;
      if (legacy.value.cleared) {
        const added = addArchive(legacy.value, current.savedAt);
        if (!added.ok) return added;
      } else if (archives.has(legacy.value.reference.runId)) {
        return failure("conflict", "진행 중인 레거시 실행 ID가 완료 보관 기록과 겹칩니다.");
      } else {
        activeRun = legacy.value;
      }
    }

    const cleared = [...archives.values()];
    const latest = latestOf(cleared, (item) => item.completedAt);
    const settings = current?.settings ?? latestOf(archived, (save) => save.savedAt)?.settings ?? null;
    let state: CampaignState;
    try {
      state = createCampaignState(writer);
    } catch (cause) {
      return failure("invalid-state", "새 캠페인 상태를 만들지 못했습니다.", cause);
    }
    state.settings = settings;
    state.stages[0].activeRun = activeRun?.reference ?? null;
    if (latest) {
      Object.assign(state.stages[0], {
        status: "completed",
        bestScore: current?.best ?? null,
        completion: { run: latest.reference, completedAt: latest.completedAt, source: "legacy" },
      });
      state.stages[1].status = "unlocked";
    }
    const validated = validateCampaignState(state);
    if (!validated.ok) return failure("invalid-state", validated.error.message);
    return {
      ok: true,
      value: { state: validated.value, activeRuns: activeRun ? [activeRun] : [], archives: cleared, recoveries: [] },
    };
  }

  /**
   * Upgrades versions 2 and 3 to 4 by moving stage 2+ runs of replaced scenes aside,
   * before anything validates them against the current content.
   */
  private detachRetiredRuns(value: unknown, writer: string): CampaignRepositoryResult<PreviousDocument> {
    if (!isRecord(value) || (Object.hasOwn(value, "version") && value.version !== 2 && value.version !== 3)
      || !Array.isArray(value.activeRuns) || !Array.isArray(value.archives)
      || (value.recoveries !== undefined && !Array.isArray(value.recoveries))) {
      return failure("corrupt", "캠페인 저장 데이터의 구조가 올바르지 않습니다.");
    }
    const validated = validateCampaignState(value.state);
    if (!validated.ok) return failure("corrupt", validated.error.message);
    const state = validated.value;

    const activeRuns: StoredRun[] = [];
    const archives: StoredArchive[] = [];
    const recoveries: RetiredRunRecord[] = [];
    const seen = new Set<string>();
    const recoveredAt = Date.now();

    for (const stored of value.activeRuns) {
      if (!isRecord(stored) || !validReference(stored.reference) || !Object.hasOwn(stored, "payload") || seen.has(stored.reference.runId)) {
        return failure("corrupt", "활성 실행 기록의 구조가 올바르지 않습니다.");
      }
      const { reference, payload } = stored;
      seen.add(reference.runId);
      const retired = reference.stageId === 1 ? null : readRetiredRun(payload);
      if (retired) {
        if (retired.cleared || !sameReference(retired.reference, reference)) {
          return failure("corrupt", "개편 전 활성 실행 기록을 검증하지 못했습니다.");
        }
        recoveries.push({ kind: "active", reference, payload, recoveredAt });
        continue;
      }
      if (reference.stageId !== 1) {
        const parsed = parseStoredRun(this.authority, payload);
        if (!parsed.ok || !sameReference(parsed.value.reference, reference)) {
          return failure("corrupt", "활성 실행 기록을 검증하지 못했습니다.");
        }
      }
      activeRuns.push({ reference, payload });
    }
    const activeReferences = [...activeRuns, ...recoveries].map(({ reference }) => reference);

    for (const stored of value.archives) {
      if (!isArchive(stored) || !validReference(stored.reference) || !Object.hasOwn(stored, "payload") || seen.has(stored.reference.runId)) {
        return failure("corrupt", "완료 실행 기록의 구조가 올바르지 않습니다.");
      }
      const { reference, payload, completedAt } = stored;
      seen.add(reference.runId);
      if (state.stages[reference.stageId - 1].status !== "completed") {
        return failure("corrupt", "완료 실행 기록이 완료되지 않은 장에 연결되어 있습니다.");
      }
      const retired = reference.stageId === 1 ? null : readRetiredRun(payload);
      if (retired) {
        if (!retired.cleared || !sameReference(retired.reference, reference)) {
          return failure("corrupt", "개편 전 완료 실행 기록을 검증하지 못했습니다.");
        }
        recoveries.push({ kind: "archive", reference, payload, recoveredAt, completedAt });
        continue;
      }
      if (reference.stageId !== 1 && !this.isClearedRun(payload, reference)) {
        return failure("corrupt", "완료 실행 기록을 검증하지 못했습니다.");
      }
      archives.push({ reference, payload, completedAt });
    }

    for (const stored of value.recoveries ?? []) {
      if (!isRetiredRunRecord(stored) || seen.has(stored.reference.runId)) {
        return failure("corrupt", "기존 실행 보관 기록을 검증하지 못했습니다.");
      }
      seen.add(stored.reference.runId);
      recoveries.push(stored);
    }

    const expected = state.stages.flatMap(({ activeRun }) => activeRun ? [activeRun] : []);
    if (!sameReferences(expected, activeReferences)) {
      return failure("corrupt", "캠페인 진행 상태와 활성 실행 기록이 서로 맞지 않습니다.");
    }
    const retiredClears = recoveries.filter((item) => item.kind === "archive");
    if (!state.stages.every(({ completion }) => completion?.source !== "campaign"
      || hasClear([...archives, ...retiredClears], completion))) {
      return failure("corrupt", "완료 증거를 보관 기록에서 확인하지 못했습니다.");
    }

    const retiredActiveIds = recoveries.filter((item) => item.kind === "active").map((item) => item.reference.runId);
    const retiredClearIds = retiredClears.map((item) => item.reference.runId);
    const migrated = validateCampaignState({
      ...state,
      writer,
      revision: state.revision + 1,
      stages: state.stages.map((stage) => ({
        ...stage,
        activeRun: stage.activeRun && retiredActiveIds.includes(stage.activeRun.runId) ? null : stage.activeRun,
        completion: stage.completion && retiredClearIds.includes(stage.completion.run.runId)
          ? { ...stage.completion, source: "content-recovery" }
          : stage.completion,
      })),
    });
    if (!migrated.ok) return failure("corrupt", migrated.error.message);
    return { ok: true, value: { version: PREVIOUS_VERSION, state: migrated.value, activeRuns, archives, recoveries } };
  }

  private isClearedRun(payload: unknown, reference: CampaignRunReference): boolean {
    const parsed = parseStoredRun(this.authority, payload);
    if (!parsed.ok || !sameReference(parsed.value.reference, reference)) return false;
    try { return this.authority.isCleared(parsed.value.run); } catch { return false; }
  }

  private decodePrevious(value: Record<string, unknown> | PreviousDocument): CampaignRepositoryResult<PreviousSnapshot<Run>> {
    if (!Array.isArray(value.activeRuns) || !Array.isArray(value.archives) || !Array.isArray(value.recoveries)) {
      return failure("corrupt", "캠페인 저장 데이터의 구조가 올바르지 않습니다.");
    }
    const validated = validateCampaignState(value.state);
    if (!validated.ok) return failure("corrupt", validated.error.message);
    const state = validated.value;

    const activeRuns: PreviousSnapshot<Run>["activeRuns"] = [];
    for (const stored of value.activeRuns) {
      if (!isRecord(stored) || !isRecord(stored.reference)) {
        return failure("corrupt", "활성 실행 기록의 구조가 올바르지 않습니다.");
      }
      const parsed = parseStoredRun(this.authority, stored.payload);
      if (!parsed.ok) return parsed;
      if (!sameReference(stored.reference as unknown as CampaignRunReference, parsed.value.reference)) {
        return failure("corrupt", "활성 실행 기록을 검증하지 못했습니다.");
      }
      activeRuns.push(parsed.value);
    }

    const archives: PreviousSnapshot<Run>["archives"] = [];
    const runIds = new Set(activeRuns.map(({ reference }) => reference.runId));
    for (const stored of value.archives) {
      if (!isArchive(stored) || !isRecord(stored.reference)) {
        return failure("corrupt", "완료 실행 기록의 구조가 올바르지 않습니다.");
      }
      const parsed = parseStoredRun(this.authority, stored.payload);
      if (!parsed.ok) return parsed;
      const { run, reference } = parsed.value;
      let cleared: boolean;
      try {
        cleared = this.authority.isCleared(run);
      } catch (cause) {
        return failure("corrupt", "완료 실행 기록을 검증하지 못했습니다.", cause);
      }
      if (!cleared || !sameReference(stored.reference as unknown as CampaignRunReference, reference)) {
        return failure("corrupt", "완료 실행 기록을 검증하지 못했습니다.");
      }
      if (runIds.has(reference.runId)) return failure("corrupt", "같은 실행 ID가 저장소에서 중복되었습니다.");
      runIds.add(reference.runId);
      archives.push({ reference, completedAt: stored.completedAt, run });
    }

    const recoveries: RetiredRunRecord[] = [];
    for (const stored of value.recoveries) {
      if (!isRetiredRunRecord(stored) || runIds.has(stored.reference.runId)) {
        return failure("corrupt", "개편 전 실행 보관 기록을 검증하지 못했습니다.");
      }
      runIds.add(stored.reference.runId);
      recoveries.push(stored);
    }

    const expected = state.stages.flatMap(({ activeRun }) => activeRun ? [activeRun] : []);
    const retiredClears = recoveries.filter((item) => item.kind === "archive");
    const completionsRecorded = state.stages.every(({ completion }) => {
      if (completion?.source === "campaign") return hasClear(archives, completion);
      if (completion?.source === "content-recovery") return hasClear(retiredClears, completion);
      return true;
    });
    if (!sameReferences(expected, activeRuns.map(({ reference }) => reference)) || !completionsRecorded
      || archives.some(({ reference }) => state.stages[reference.stageId - 1].status !== "completed")) {
      return failure("corrupt", "캠페인 진행 상태와 실행 기록이 서로 맞지 않습니다.");
    }
    return { ok: true, value: { state, activeRuns, archives, recoveries } };
  }

  /** Replaces whole cleared runs with each stage's best score and latest completion. */
  private compact(previous: PreviousSnapshot<Run>, legacyClears: readonly SaveData[] = []): CampaignRepositoryResult<CampaignDocument> {
    const stages = previous.state.stages.map((stage) => ({ ...stage }));
    const addScore = (stageId: number, score: number | null) => {
      stages[stageId - 1].bestScore = lowerScore(stages[stageId - 1].bestScore, score);
    };
    const addCompletion = (completion: CampaignCompletion) => {
      const stage = stages[completion.run.stageId - 1];
      if (stage.completion !== null && completion.completedAt <= stage.completion.completedAt) return false;
      stage.completion = completion;
      return true;
    };

    for (const { reference, run, completedAt } of previous.archives) {
      addScore(reference.stageId, this.scoreOf(run));
      addScore(reference.stageId, rememberedBest(this.authority.serialize(run)));
      addCompletion({ run: reference, completedAt, source: "campaign" });
    }
    for (const recovery of previous.recoveries) {
      addScore(recovery.reference.stageId, retiredScore(recovery));
      if (recovery.kind === "archive") {
        addCompletion({ run: recovery.reference, completedAt: recovery.completedAt, source: "content-recovery" });
      }
    }
    for (const { reference, run } of previous.activeRuns) {
      if (previous.state.stages[reference.stageId - 1].completion !== null) {
        addScore(reference.stageId, rememberedBest(this.authority.serialize(run)));
      }
    }

    const added = new Map<string, { completedAt: number; payload: unknown }>();
    for (const save of legacyClears) {
      const legacy = this.readLegacySave(save, true);
      if (!legacy.ok) return legacy;
      const { reference, payload, run } = legacy.value;
      const completedAt = save.savedAt;
      const duplicate = added.get(reference.runId);
      if (duplicate && (duplicate.completedAt !== completedAt || !sameStoredValue(duplicate.payload, payload))) {
        return failure("conflict", "같은 ID의 완료 기록 내용이 서로 달라 마이그레이션하지 않았습니다.");
      }
      const archive = previous.archives.find((item) => item.reference.runId === reference.runId);
      if (archive && (archive.completedAt !== completedAt || !sameStoredValue(this.authority.serialize(archive.run), payload))) {
        return failure("conflict", "보관함과 캠페인의 완료 기록 내용이 서로 다릅니다.");
      }
      if (previous.activeRuns.some((item) => item.reference.runId === reference.runId)) {
        return failure("conflict", "진행 중인 실행 ID가 완료 보관 기록과 겹칩니다.");
      }
      added.set(reference.runId, { completedAt, payload });
      addScore(1, this.scoreOf(run));
      addScore(1, save.best);
      if (addCompletion({ run: reference, completedAt, source: "legacy" })) {
        stages[0].status = "completed";
        if (stages[1].status === "locked") stages[1].status = "unlocked";
      }
    }

    const state = validateCampaignState({ ...previous.state, stages });
    if (!state.ok) return failure("corrupt", state.error.message);
    const document = encodeDocument(this.authority, {
      state: state.value,
      activeRuns: previous.activeRuns,
      recoveries: previous.recoveries.filter((item) => item.kind === "active"),
    });
    const decoded = decodeDocument(this.authority, document);
    return decoded.ok ? { ok: true, value: document } : decoded;
  }

  private scoreOf(run: Run): number | null {
    try {
      return scoreOrNull(this.authority.score?.(run));
    } catch {
      return null;
    }
  }
}

/** The first of the latest items, or null when there are none. */
function latestOf<T>(items: readonly T[], time: (item: T) => number): T | null {
  return items.reduce<T | null>((latest, item) => latest === null || time(item) > time(latest) ? item : latest, null);
}

function hasClear(
  clears: { reference: CampaignRunReference; completedAt: number }[],
  completion: CampaignCompletion,
): boolean {
  return clears.some((clear) => sameReference(clear.reference, completion.run) && clear.completedAt === completion.completedAt);
}
