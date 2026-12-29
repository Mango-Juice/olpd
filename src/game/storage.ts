import {
  CONFIG,
  DUNGEON_VERSION,
  GAME_VERSION,
  OBSERVATIONS,
  RULES_VERSION,
  TUTORIAL_ROOM,
} from "./content";
import { roomsForRun } from "./chapter-layout";
import type {
  Action,
  ExecutionEvent,
  Instruction,
  ObservationId,
  Room,
  RunState,
  SaveData,
  Settings,
} from "./types";
import { isRecord } from "./values";

export const STORAGE_KEY = "one-line-per-death:save";

export interface StorageLike {
  getItem(key: string): string | null;
  removeItem?(key: string): void;
}

export type StorageErrorCode =
  | "unavailable"
  | "read"
  | "write"
  | "damaged"
  | "schema"
  | "incompatible"
  | "semantic"
  | "conflict";

interface StorageError {
  code: StorageErrorCode;
  message: string;
  cause?: unknown;
}

export type StorageResult<T> =
  { ok: true; value: T } | { ok: false; error: StorageError };

interface MakeSaveOptions {
  writer: string;
  settings?: Settings;
  tutorialCompleted?: boolean;
  best?: number | null;
  savedAt?: number;
}

const ACTIONS = new Set<Action>(["advance", "jump", "duck", "detour"]);
const OBSERVATION_IDS = new Set<ObservationId>(
  Object.keys(OBSERVATIONS) as ObservationId[],
);
const OUTCOMES = new Set(["safe", "death", "blocked"]);
const PHASES = new Set([
  "title",
  "ready",
  "running",
  "dead",
  "blocked",
  "practice",
  "cleared",
]);
const MAX_ACCEPTED_UNCERTAINTY = 0.4;

function characterCount(value: string): number {
  return [...value].length;
}

export function browserStorage(): StorageLike | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function isInteger(value: unknown, minimum = 0): value is number {
  return Number.isInteger(value) && (value as number) >= minimum;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function validInterpretation(value: unknown): boolean {
  if (
    !isRecord(value) ||
    !ACTIONS.has(value.action as Action) ||
    !Array.isArray(value.appliesTo)
  )
    return false;
  if (!value.appliesTo.every((id) => OBSERVATION_IDS.has(id as ObservationId)))
    return false;
  if (new Set(value.appliesTo).size !== value.appliesTo.length) return false;
  return (
    typeof value.uncertainty === "number" &&
    Number.isFinite(value.uncertainty) &&
    value.uncertainty >= 0 &&
    value.uncertainty <= MAX_ACCEPTED_UNCERTAINTY &&
    isNonEmptyString(value.model) &&
    value.model.trim().length > 0 &&
    value.rulesVersion === RULES_VERSION
  );
}

function validInstruction(value: unknown): value is Instruction {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.text) &&
    characterCount(value.text) <= 80 &&
    isInteger(value.createdAt) &&
    validInterpretation(value.interpretation)
  );
}

function validEvent(value: unknown): value is ExecutionEvent {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    isInteger(value.room) &&
    isInteger(value.point) &&
    OBSERVATION_IDS.has(value.observation as ObservationId) &&
    ACTIONS.has(value.action as Action) &&
    (value.instructionId === null || isNonEmptyString(value.instructionId)) &&
    (value.instructionText === undefined ||
      value.instructionText === null ||
      (isNonEmptyString(value.instructionText) &&
        characterCount(value.instructionText) <= 80)) &&
    OUTCOMES.has(value.outcome as string) &&
    typeof value.reason === "string" &&
    typeof value.repeated === "boolean"
  );
}

function sameEvent(left: ExecutionEvent, right: ExecutionEvent): boolean {
  return (
    left.id === right.id &&
    left.room === right.room &&
    left.point === right.point &&
    left.observation === right.observation &&
    left.action === right.action &&
    left.instructionId === right.instructionId &&
    left.instructionText === right.instructionText &&
    left.outcome === right.outcome &&
    left.reason === right.reason &&
    left.repeated === right.repeated
  );
}

/** Keeps the note list (highest priority first) that the entries so far describe. */
function applyHistoryEntry(entry: Record<string, unknown>, notes: Instruction[], usedIds: Set<string>): boolean {
  switch (entry.kind) {
    case "write": {
      const { instruction } = entry;
      if (!validInstruction(instruction) || usedIds.has(instruction.id)) return false;
      usedIds.add(instruction.id);
      notes.unshift(instruction);
      return true;
    }
    case "delete": {
      const index = notes.findIndex(({ id }) => id === entry.instructionId);
      const paidWithEraser = entry.eraserCost === 1 && entry.deathCost === 0;
      const paidWithDeaths = entry.eraserCost === 0 && entry.deathCost === CONFIG.deletionPenalty;
      if (index < 0 || notes[index].text !== entry.instructionText || (!paidWithEraser && !paidWithDeaths)) return false;
      notes.splice(index, 1);
      return true;
    }
    case "reorder": {
      const { from, to } = entry;
      if (!isInteger(from) || !isInteger(to) || from === to || from >= notes.length || to >= notes.length) return false;
      if (notes[from].id !== entry.instructionId || notes[from].text !== entry.instructionText) return false;
      notes.splice(to, 0, ...notes.splice(from, 1));
      return true;
    }
    case "action":
    case "revive":
    case "abandon":
      return true;
    default:
      return false;
  }
}

/** The history must lead from its first notes to exactly the saved notes and events. */
function validHistory(value: unknown, state: RunState): boolean {
  if (
    !isRecord(value) ||
    value.version !== 1 ||
    typeof value.complete !== "boolean" ||
    !Array.isArray(value.initialInstructions) ||
    !value.initialInstructions.every(validInstruction) ||
    !hasDistinctIds(value.initialInstructions) ||
    !Array.isArray(value.entries)
  )
    return false;

  const notes = [...value.initialInstructions].reverse();
  const usedIds = new Set(notes.map(({ id }) => id));
  const eventIds: unknown[] = [];
  let previousRevision = 0;
  for (const entry of value.entries as unknown[]) {
    if (
      !isRecord(entry) ||
      !isInteger(entry.revision) ||
      entry.revision <= previousRevision ||
      entry.revision > state.revision ||
      !isInteger(entry.life, 1) ||
      entry.life > state.deaths + 1 ||
      !applyHistoryEntry(entry, notes, usedIds)
    )
      return false;
    previousRevision = entry.revision;
    if (entry.kind === "action") eventIds.push(entry.eventId);
  }

  const savedNotes = [...state.instructions].reverse();
  return (
    eventIds.length === state.events.length &&
    eventIds.every((id, index) => id === state.events[index].id) &&
    notes.length === savedNotes.length &&
    notes.every(({ id, text }, index) => id === savedNotes[index].id && text === savedNotes[index].text)
  );
}

function hasDistinctIds(items: readonly { id: string }[]): boolean {
  return new Set(items.map(({ id }) => id)).size === items.length;
}

/** Every field has its own type and range. How the fields fit together is checked afterwards. */
function hasStateFields(value: unknown): value is RunState {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    PHASES.has(value.phase as string) &&
    [undefined, 1, 2, 3].includes(value.layoutVersion as number | undefined) &&
    typeof value.tutorial === "boolean" &&
    typeof value.canWrite === "boolean" &&
    [value.tutorialStep, value.room, value.point, value.deaths, value.penaltyDeaths, value.erasers, value.revision]
      .every((count) => isInteger(count)) &&
    (value.erasers as number) <= CONFIG.initialErasers &&
    (value.penaltyDeaths as number) % CONFIG.deletionPenalty === 0 &&
    Array.isArray(value.instructions) &&
    value.instructions.every(validInstruction) &&
    hasDistinctIds(value.instructions) &&
    Array.isArray(value.events) &&
    value.events.every(validEvent) &&
    hasDistinctIds(value.events) &&
    (value.lastEvent === null || validEvent(value.lastEvent)) &&
    Array.isArray(value.seen) &&
    value.seen.every((item) => typeof item === "string") &&
    new Set(value.seen).size === value.seen.length
  );
}

/** Only a cleared run stands past the last point, and only in the last room. */
function validPosition({ phase, room, point }: RunState, rooms: readonly Room[]): boolean {
  if (phase === "practice" || room >= rooms.length) return false;
  const { length } = rooms[room].points;
  const cleared = phase === "cleared";
  return point <= length && (point === length) === cleared && (!cleared || room === rooms.length - 1);
}

function validTutorialPosition({ phase, room, point, layoutVersion, instructions, tutorialStep }: RunState): boolean {
  if (phase === "cleared" || room !== 0 || layoutVersion === 2 || layoutVersion === 3) return false;
  const { length } = TUTORIAL_ROOM.points;
  const practicing = phase === "practice";
  return point <= length && (point === length) === practicing
    && (!practicing || (instructions.length === 2 && tutorialStep >= 5 && tutorialStep <= 8));
}

/** A dead or blocked run needs a cause: its last event, a missing instruction, or giving up. */
function validStop({ phase, room, point, instructions, lastEvent, history }: RunState, rooms: readonly Room[]): boolean {
  if (phase !== "dead" && phase !== "blocked") return true;
  if (lastEvent?.outcome === "blocked") return true;
  if (phase === "dead" && lastEvent?.outcome === "death") return true;
  // A missing instruction stops the run without creating an action event.
  // Earlier safe events may remain in lastEvent, but none may describe the
  // current position.
  const actedHere = lastEvent !== null
    && (lastEvent.outcome !== "safe" || (lastEvent.room === room && lastEvent.point === point));
  if (actedHere) return false;
  if (phase === "dead") {
    const lastMove = history?.entries.filter(({ kind }) => kind === "action" || kind === "revive" || kind === "abandon").at(-1);
    return lastMove?.kind === "abandon";
  }
  const observation = rooms[room]?.points[point];
  return !instructions.some(({ interpretation }) => observation !== undefined && interpretation.appliesTo.includes(observation));
}

function validState(value: unknown): value is RunState {
  if (!hasStateFields(value)) return false;
  const { tutorial, phase, events, lastEvent, history } = value;
  const rooms = tutorial ? [TUTORIAL_ROOM] : roomsForRun(value);
  const newest = events.at(-1);
  return (
    (tutorial ? validTutorialPosition(value) : validPosition(value, rooms)) &&
    events.every((event) => rooms[event.room]?.points[event.point] === event.observation) &&
    (lastEvent === null || (newest !== undefined && sameEvent(newest, lastEvent))) &&
    (!value.canWrite || phase === "ready" || phase === "dead") &&
    (history === undefined || validHistory(history, value)) &&
    validStop(value, rooms)
  );
}

function validSettings(value: unknown): value is Settings {
  return (
    isRecord(value) &&
    typeof value.muted === "boolean" &&
    typeof value.reducedMotion === "boolean"
  );
}

function validateSave(value: unknown): StorageResult<SaveData> {
  if (!isRecord(value) || !("state" in value) || !("settings" in value)) {
    return failure("schema", "저장 데이터 구조가 올바르지 않습니다.");
  }
  if (
    value.gameVersion !== GAME_VERSION ||
    value.dungeonVersion !== DUNGEON_VERSION ||
    value.rulesVersion !== RULES_VERSION
  ) {
    return failure(
      "incompatible",
      "현재 게임 버전과 호환되지 않는 저장 데이터입니다.",
    );
  }
  if (!validState(value.state) || !validSettings(value.settings)) {
    return failure("semantic", "저장 데이터의 게임 상태가 유효하지 않습니다.");
  }
  if (
    typeof value.tutorialCompleted !== "boolean" ||
    !(value.best === null || isInteger(value.best)) ||
    typeof value.savedAt !== "number" ||
    !Number.isFinite(value.savedAt) ||
    value.savedAt < 0 ||
    !isNonEmptyString(value.writer)
  ) {
    return failure("semantic", "저장 데이터 값이 유효 범위를 벗어났습니다.");
  }
  return { ok: true, value: value as unknown as SaveData };
}

function failure(
  code: StorageErrorCode,
  message: string,
  cause?: unknown,
): StorageResult<never> {
  return {
    ok: false,
    error: { code, message, ...(cause === undefined ? {} : { cause }) },
  };
}

export function parseSave(raw: string): StorageResult<SaveData> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (cause) {
    return failure(
      "damaged",
      "저장 데이터를 읽을 수 없습니다. 기존 데이터는 보존했습니다.",
      cause,
    );
  }
  return validateSave(parsed);
}

export function makeSave(state: RunState, options: MakeSaveOptions): SaveData {
  return {
    gameVersion: GAME_VERSION,
    dungeonVersion: DUNGEON_VERSION,
    rulesVersion: RULES_VERSION,
    state,
    settings: options.settings ?? { muted: false, reducedMotion: false },
    tutorialCompleted: options.tutorialCompleted ?? false,
    best: options.best ?? null,
    savedAt: options.savedAt ?? Date.now(),
    writer: options.writer,
  };
}

export function loadSave(
  storage: StorageLike | null = browserStorage(),
): StorageResult<SaveData | null> {
  if (!storage)
    return failure(
      "unavailable",
      "이 브라우저에서는 저장소를 사용할 수 없습니다.",
    );
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch (cause) {
    return failure("read", "저장 데이터를 읽지 못했습니다.", cause);
  }
  if (raw === null) return { ok: true, value: null };
  return parseSave(raw);
}
