import { clearStageArchives, listStageArchives, type StageArchive } from "../game/archive";
import { browserStorage, loadSave, parseSave, STORAGE_KEY, type StorageLike } from "../game/storage";
import type { SaveData, Settings } from "../game/types";
import { isRecord, sameStoredValue } from "../game/values";
import { lowerScore, rememberedBest } from "./best-score";
import { browserIndexedDB, CampaignDatabase } from "./campaign-database";
import {
  decodeDocument,
  encodeDocument,
  isCurrentDocument,
  type CampaignDocument,
  type StoredRun,
} from "./campaign-document";
import { CampaignMigration } from "./campaign-migration";
import {
  completeVerifiedRun,
  setActiveRun,
  updateCampaignSettings,
  validateCampaignState,
  verifyRunCompletion,
  type CampaignProgressError,
  type CampaignProgressResult,
  type CampaignStamp,
  type RunCompletionAuthority,
} from "./progress";
import {
  failure,
  sameReference,
  validReference,
  type CampaignDocumentMutation,
  type CampaignDocumentStore,
  type CampaignRepositoryResult,
  type CampaignRepositorySnapshot,
} from "./repository-contract";
import { isRetiredChapterOne, isRetiredChapterOnePayload } from "./retired-runs";

const ONBOARDING_KEY = "one-line-per-death:legacy-onboarding:v1";
const NO_LOCAL_SAVE: CampaignRepositoryResult<SaveData | null> = { ok: true, value: null };

interface CampaignWriteOptions {
  /** Preferences accompanying a run are committed with that same atomic transition. */
  settings?: Settings;
  writer: string;
  expected: CampaignStamp;
}

interface CampaignCompletionOptions extends CampaignWriteOptions {
  completedAt?: number;
}

interface CampaignRepositoryOptions<Run extends object = object> {
  indexedDB?: IDBFactory | null;
  legacyStorage?: StorageLike | null;
  /** Converts a semantically valid v1 save into the repository's run union. */
  migrateLegacyRun?: (save: SaveData) => Run | null;
  /** null explicitly disables archive migration (useful outside a browser). */
  legacyArchiveReader?: (() => Promise<readonly SaveData[]>) | null;
  /** Test seam for exercising repository transactions without a browser. */
  documentStore?: CampaignDocumentStore;
}

function progressFailure(error: CampaignProgressError): CampaignRepositoryResult<never> {
  const aboutRun = error.code === "invalid-run" || error.code === "active-run-mismatch";
  return failure(aboutRun ? "invalid-run" : "invalid-state", error.message);
}

function hasRetiredChapterOne(document: unknown): boolean {
  return isRecord(document) && Array.isArray(document.activeRuns)
    && document.activeRuns.some((entry) => isRecord(entry) && isRetiredChapterOnePayload(entry.payload));
}

function isFinishedChapterOne({ state }: SaveData): boolean {
  return state.phase === "cleared" && !state.tutorial;
}

/** Campaign saves with optimistic writer/revision checks: a stale window never overwrites a newer one. */
export class CampaignRepository<Run extends object> {
  private readonly store: CampaignDocumentStore;
  private readonly migration: CampaignMigration<Run>;

  constructor(
    private readonly authority: RunCompletionAuthority<Run>,
    private readonly options: CampaignRepositoryOptions<Run> = {},
  ) {
    this.store = options.documentStore
      ?? new CampaignDatabase(options.indexedDB === undefined ? browserIndexedDB() : options.indexedDB);
    this.migration = new CampaignMigration(authority, options.migrateLegacyRun);
  }

  async loadOrCreate(writer: string): Promise<CampaignRepositoryResult<CampaignRepositorySnapshot<Run>>> {
    const discarded = await this.discardRetiredChapterOne(writer);
    if (!discarded.ok) return discarded;
    const opened = await this.openDocument(writer);
    if (!opened.ok) return opened;
    const loaded = await this.absorbLegacyClears(opened.value, writer);
    if (loaded.ok) this.removeRetiredLocalSave();
    return loaded;
  }

  async load(): Promise<CampaignRepositoryResult<CampaignRepositorySnapshot<Run> | null>> {
    const read = await this.store.read();
    if (!read.ok) return read;
    const document = read.value;
    if (document === null) return { ok: true, value: null };
    if (!isCurrentDocument(document) || hasRetiredChapterOne(document)) {
      const state = isRecord(document) ? document.state : null;
      return this.loadOrCreate(isRecord(state) && typeof state.writer === "string" ? state.writer : "migration");
    }
    return decodeDocument(this.authority, document);
  }

  async saveActiveRun(run: Run, options: CampaignWriteOptions): Promise<CampaignRepositoryResult<CampaignRepositorySnapshot<Run>>> {
    let payload: unknown;
    let parsed: Run | null;
    let reference: ReturnType<RunCompletionAuthority<Run>["describe"]>;
    try {
      payload = this.authority.serialize(run);
      parsed = this.authority.parse(payload);
      reference = parsed && this.authority.describe(parsed);
    } catch (cause) {
      return failure("invalid-run", "실행 기록을 검증하지 못했습니다.", cause);
    }
    if (parsed === null || reference === null) return failure("invalid-run", "유효한 실행 기록이 아닙니다.");
    const saved = { reference, run: parsed };

    return this.update(options, "저장할 캠페인 상태가 없습니다.", (snapshot) => {
      const state = setActiveRun(snapshot.state, saved.reference, options.writer);
      if (!state.ok) return state;
      const others = snapshot.activeRuns.filter((item) => item.reference.stageId !== saved.reference.stageId);
      return { ok: true, value: { ...snapshot, state: state.value, activeRuns: [...others, saved] } };
    }, { reference, payload });
  }

  async updateSettings(settings: Settings, options: CampaignWriteOptions): Promise<CampaignRepositoryResult<CampaignRepositorySnapshot<Run>>> {
    return this.update(options, "설정을 저장할 캠페인 상태가 없습니다.", (snapshot) => {
      const state = updateCampaignSettings(snapshot.state, settings, options.writer);
      return state.ok ? { ok: true, value: { ...snapshot, state: state.value } } : state;
    });
  }

  async completeActiveRun(run: Run, options: CampaignCompletionOptions): Promise<CampaignRepositoryResult<CampaignRepositorySnapshot<Run>>> {
    const verified = verifyRunCompletion(run, this.authority);
    if (!verified.ok) return progressFailure(verified.error);
    const { reference } = verified.value;
    const completedAt = options.completedAt ?? Date.now();

    return this.update(options, "완료할 캠페인 상태가 없습니다.", (snapshot) => {
      const state = completeVerifiedRun(snapshot.state, verified.value, options.writer, completedAt);
      if (!state.ok) return state;
      const finished = snapshot.activeRuns.find((item) => sameReference(item.reference, reference));
      const stage = state.value.stages[reference.stageId - 1];
      if (finished) stage.bestScore = lowerScore(stage.bestScore, rememberedBest(this.authority.serialize(finished.run)));
      return {
        ok: true,
        value: {
          ...snapshot,
          state: state.value,
          activeRuns: snapshot.activeRuns.filter((item) => item.reference.stageId !== reference.stageId),
        },
      };
    });
  }

  /** `written` keeps the exact bytes of the run being saved instead of re-serializing its parsed copy. */
  private update(
    options: CampaignWriteOptions,
    missingMessage: string,
    change: (snapshot: CampaignRepositorySnapshot<Run>) => CampaignProgressResult<CampaignRepositorySnapshot<Run>>,
    written?: StoredRun,
  ): Promise<CampaignRepositoryResult<CampaignRepositorySnapshot<Run>>> {
    return this.store.mutate((current) => {
      if (current === null) return failure("invalid-state", missingMessage);
      const decoded = decodeDocument(this.authority, current);
      if (!decoded.ok) return decoded;
      const { writer, revision } = decoded.value.state;
      if (writer !== options.expected.writer || revision !== options.expected.revision) {
        return failure("conflict", "다른 창에서 캠페인이 변경되어 현재 작업을 저장하지 않았습니다.");
      }
      const changed = change(decoded.value);
      if (!changed.ok) return progressFailure(changed.error);
      const snapshot = changed.value;
      if (options.settings !== undefined) {
        const state = validateCampaignState({ ...snapshot.state, settings: options.settings });
        if (!state.ok) return progressFailure(state.error);
        snapshot.state = state.value;
      }
      const document = encodeDocument(this.authority, snapshot);
      if (written) {
        document.activeRuns = document.activeRuns.map((item) => sameReference(item.reference, written.reference) ? written : item);
      }
      return { ok: true, value: { document, result: snapshot } };
    });
  }

  /** Accepts a document for writing only if the current runtime can read it back. */
  private commit(document: CampaignRepositoryResult<CampaignDocument>): CampaignRepositoryResult<CampaignDocumentMutation<CampaignRepositorySnapshot<Run>>> {
    if (!document.ok) return document;
    const decoded = decodeDocument(this.authority, document.value);
    return decoded.ok ? { ok: true, value: { document: document.value, result: decoded.value } } : decoded;
  }

  /** Drops retired first-chapter progress before the current runtime tries to parse it. */
  private async discardRetiredChapterOne(writer: string): Promise<CampaignRepositoryResult<unknown>> {
    const read = await this.store.read();
    if (!read.ok || !hasRetiredChapterOne(read.value)) return read;
    return this.store.mutate((current) => {
      if (!isRecord(current) || !Array.isArray(current.activeRuns)) return failure("conflict", "캠페인 기록이 다른 창에서 바뀌었습니다.");
      const state = validateCampaignState(current.state);
      if (!state.ok) return failure("corrupt", state.error.message);
      const [chapterOne, ...laterStages] = state.value.stages;
      const kept: unknown[] = [];
      for (const entry of current.activeRuns) {
        if (!isRecord(entry) || !isRetiredChapterOnePayload(entry.payload)) {
          kept.push(entry);
        } else if (!validReference(entry.reference) || entry.reference.runId !== entry.payload.save.state.id
          || !chapterOne.activeRun || !sameReference(chapterOne.activeRun, entry.reference)) {
          return failure("corrupt", "이전 1장 기록의 연결을 확인하지 못했습니다.");
        }
      }
      const discarded = kept.length < current.activeRuns.length;
      const cleaned = {
        ...current,
        activeRuns: kept,
        state: {
          ...state.value,
          writer,
          revision: state.value.revision + (discarded ? 1 : 0),
          stages: [discarded ? { ...chapterOne, activeRun: null } : chapterOne, ...laterStages],
        },
      };
      return this.commit(this.migration.upgradeDocument(cleaned, writer));
    });
  }

  /** Reads the campaign document, creating it or upgrading an older version first when needed. */
  private async openDocument(writer: string): Promise<CampaignRepositoryResult<CampaignRepositorySnapshot<Run>>> {
    const read = await this.store.read();
    if (!read.ok) return read;
    if (read.value === null) return this.createDocument(writer);
    if (isCurrentDocument(read.value)) return decodeDocument(this.authority, read.value);

    const saved = this.localStorage() ? this.readLocalSave() : NO_LOCAL_SAVE;
    if (!saved.ok) return saved;
    const archived = await this.readLegacyArchives();
    if (!archived.ok) return archived;
    const clears = saved.value && isFinishedChapterOne(saved.value) ? [saved.value, ...archived.value] : archived.value;
    return this.store.mutate((current) => current === null
      ? failure("conflict", "캠페인 저장 데이터가 다른 창에서 바뀌었습니다.")
      : this.commit(this.migration.upgradeDocument(current, writer, clears)));
  }

  private async createDocument(writer: string): Promise<CampaignRepositoryResult<CampaignRepositorySnapshot<Run>>> {
    // A browser that blocks localStorage may be hiding a save, so nothing new is created over it.
    const saved = this.options.legacyStorage === null ? NO_LOCAL_SAVE : this.readLocalSave();
    if (!saved.ok) return saved;
    const archived = await this.readLegacyArchives();
    if (!archived.ok) return archived;
    const initial = this.migration.createDocument(writer, saved.value, archived.value);
    if (!initial.ok) return initial;
    // Another window may have created the document in the meantime; then that one is kept.
    const created = await this.store.mutate((current) =>
      this.commit(current === null ? initial : this.migration.upgradeDocument(current, writer)));
    if (!created.ok) return created;
    const reread = await this.store.read();
    if (!reread.ok) return reread;
    return reread.value === null
      ? failure("write", "저장한 캠페인 상태를 다시 확인하지 못했습니다.")
      : decodeDocument(this.authority, reread.value);
  }

  private localStorage(): StorageLike | null {
    return this.options.legacyStorage === undefined ? browserStorage() : this.options.legacyStorage;
  }

  private readLocalSave(): CampaignRepositoryResult<SaveData | null> {
    const loaded = loadSave(this.localStorage());
    if (loaded.ok) return loaded;
    const { code, message, cause } = loaded.error;
    return failure(code === "read" ? "read" : "corrupt", message, cause);
  }

  private async readLegacyArchives(): Promise<CampaignRepositoryResult<readonly SaveData[]>> {
    const { legacyArchiveReader: read = async () => (await listStageArchives()).map(({ save }) => save) } = this.options;
    if (read === null) return { ok: true, value: [] };
    try {
      const archived = await read();
      return Array.isArray(archived)
        ? { ok: true, value: archived }
        : failure("corrupt", "기존 모험 보관함 응답이 올바르지 않습니다.");
    } catch (cause) {
      return failure("read", "기존 모험 보관함을 모두 읽지 못해 마이그레이션하지 않았습니다.", cause);
    }
  }

  /**
   * Adds first-chapter clears still stored outside the document to its summary, and
   * removes those originals only after the document holding the summary is written.
   */
  private async absorbLegacyClears(
    snapshot: CampaignRepositorySnapshot<Run>,
    writer: string,
  ): Promise<CampaignRepositoryResult<CampaignRepositorySnapshot<Run>>> {
    let archives: StageArchive[] = [];
    if (this.options.legacyArchiveReader === undefined) {
      try { archives = await listStageArchives(); }
      catch { return { ok: true, value: snapshot }; }
    }
    const local = this.readFinishedLocalSave();
    if (archives.length === 0 && local === null) return { ok: true, value: snapshot };

    const saves = archives.map(({ save }) => save);
    if (local) saves.push(local.save);
    const committed = await this.store.mutate((current) => {
      if (current === null) return failure("conflict", "캠페인 저장 데이터가 다른 창에서 바뀌었습니다.");
      const decoded = decodeDocument(this.authority, current);
      if (!decoded.ok) return decoded;
      const document = this.migration.addLegacyClears(decoded.value, saves);
      if (!document.ok) return document;
      const { state } = document.value;
      if (!sameStoredValue(state.stages, decoded.value.state.stages)) {
        Object.assign(state, { writer, revision: state.revision + 1 });
      }
      return this.commit(document);
    });
    if (!committed.ok) return committed;
    try { await clearStageArchives(archives); } catch { /* Retry after a later load. */ }
    if (local) this.removeLocalSave(local.bytes);
    return committed;
  }

  private readFinishedLocalSave(): { save: SaveData; bytes: string } | null {
    if (!this.options.migrateLegacyRun) return null;
    try {
      const bytes = this.localStorage()?.getItem(STORAGE_KEY) ?? null;
      const loaded = bytes === null ? null : parseSave(bytes);
      return bytes !== null && loaded?.ok && isFinishedChapterOne(loaded.value) ? { save: loaded.value, bytes } : null;
    } catch {
      return null; // Keep a local save that cannot be read safely.
    }
  }

  /** Only removes the exact save that was read; another window may have replaced it. */
  private removeLocalSave(bytes: string): void {
    try {
      const storage = this.localStorage();
      if (storage?.getItem(STORAGE_KEY) === bytes) storage.removeItem?.(STORAGE_KEY);
    } catch { /* Retry after a later load. */ }
  }

  private removeRetiredLocalSave(): void {
    try {
      const storage = this.localStorage();
      const bytes = storage?.getItem(STORAGE_KEY) ?? null;
      // A finished save still here was not summarized: the archive could not be read. A later load tries again.
      if (bytes !== null && !this.readFinishedLocalSave()) {
        const save: unknown = JSON.parse(bytes);
        if (isRecord(save) && isRetiredChapterOne(save.state)) this.removeLocalSave(bytes);
      }
      storage?.removeItem?.(ONBOARDING_KEY);
    } catch { /* Retry cleanup after a later successful load. */ }
  }
}
