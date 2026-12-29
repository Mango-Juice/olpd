import { isCount, isOneOf, isRecord, isText } from "../game/values.js";
import { isStageId, stageSummary } from "./catalog.js";
import { validCursor } from "./cursor-validation.js";
import { STAGNATION_LIMIT } from "./stagnation.js";
import { parsePhysicalAction, parseProgram } from "./validation.js";
import { isUniqueTextList, validWorld, validWorldEvent } from "./world-validation.js";
import type { Notebook } from "./notebook";
import type { StagePresentation, StageRun } from "./run";
import type { InstructionProgram, StageId, WorldEvent } from "./types";

type Entries = Record<string, unknown>;

function isProgramList(value: unknown): value is InstructionProgram[] {
  return Array.isArray(value) && value.every((item) => parseProgram(item) !== null);
}

function validStagnation(value: unknown): boolean {
  return isRecord(value) && typeof value.key === "string"
    && isCount(value.count) && value.count >= 1 && value.count < STAGNATION_LIMIT;
}

function validSeal(seal: unknown, stageId: StageId): boolean {
  return isCount(seal) && seal <= (stageId === 10 ? 3 : 0);
}

function validNotebook(book: unknown, phase: unknown): book is Notebook {
  return isRecord(book) && isProgramList(book.instructions)
    && typeof book.canWrite === "boolean" && typeof book.departed === "boolean"
    && typeof book.editing === "boolean" && typeof book.canDelete === "boolean"
    && isCount(book.erasers) && book.erasers <= 2
    && isCount(book.penaltyDeaths) && book.penaltyDeaths % 3 === 0 && isCount(book.deaths)
    && new Set(book.instructions.map((item) => item.id)).size === book.instructions.length
    && book.canDelete === (phase === "failed")
    && (!book.canWrite || phase === "bookmark" || phase === "failed");
}

function validExecution(execution: unknown, instructions: InstructionProgram[], phase: unknown): boolean {
  const validProcedure = (value: unknown) => {
    if (!isRecord(value)) return false;
    const program = instructions.find((item) => item.id === value.instructionId);
    return program !== undefined && validCursor(value.cursor, program);
  };
  if (!isRecord(execution) || !isCount(execution.epoch) || !isUniqueTextList(execution.completed)
    || !isRecord(execution.matches) || !Object.values(execution.matches).every((item) => typeof item === "boolean")
    || !(execution.active === null || validProcedure(execution.active))
    || !Array.isArray(execution.suspended) || !execution.suspended.every(validProcedure)) return false;
  const moving = phase === "running" || phase === "waiting";
  return moving || (execution.active === null && execution.suspended.length === 0);
}

function validEvents(events: unknown, maxAttempt: number): events is WorldEvent[] {
  return Array.isArray(events)
    && events.every((event) => validWorldEvent(event, maxAttempt)
      && (event.verb === undefined
        || parsePhysicalAction({ kind: "action", actor: event.actor, target: event.target, verb: event.verb }) !== null))
    && new Set(events.map((event) => event.id)).size === events.length;
}

interface ReplayedHistory {
  /** What the notebook must contain now, in the high-to-low order shown to the player. */
  instructions: InstructionProgram[];
  erasersSpent: number;
  deathsSpent: number;
  eventIds: string[];
}

function replayDelete(entry: Entries, replayed: ReplayedHistory): boolean {
  const { eraserCost, deathCost } = entry;
  const index = replayed.instructions.findIndex((item) => item.id === entry.instructionId && item.text === entry.instructionText);
  const paidWithEraser = eraserCost === 1 && deathCost === 0;
  const paidWithDeaths = eraserCost === 0 && deathCost === 3;
  if (index < 0 || (!paidWithEraser && !paidWithDeaths)) return false;
  replayed.instructions.splice(index, 1);
  replayed.erasersSpent += eraserCost;
  replayed.deathsSpent += deathCost;
  return true;
}

function replayReorder(entry: Entries, { instructions }: ReplayedHistory): boolean {
  const { from, to } = entry;
  if (!isCount(from) || !isCount(to) || from >= instructions.length || to >= instructions.length
    || instructions[from].id !== entry.instructionId || instructions[from].text !== entry.instructionText) return false;
  const [instruction] = instructions.splice(from, 1);
  instructions.splice(to, 0, instruction);
  return true;
}

/** Replays every recorded edit, or returns null when an entry could not have happened. */
function replayHistory(history: unknown, runRevision: number, knownEventIds: ReadonlySet<string>): ReplayedHistory | null {
  if (!isRecord(history) || history.version !== 1 || !isProgramList(history.initialInstructions) || !Array.isArray(history.entries)) return null;
  const replayed: ReplayedHistory = {
    instructions: [...history.initialInstructions].reverse(), erasersSpent: 0, deathsSpent: 0, eventIds: [],
  };
  const usedIds = new Set(replayed.instructions.map((item) => item.id));
  let previousRevision = 0;
  for (const entry of history.entries) {
    if (!isRecord(entry) || !isOneOf(entry.kind, ["write", "delete", "reorder", "action", "revive", "abandon"])
      || !isCount(entry.revision) || entry.revision <= previousRevision || entry.revision > runRevision
      || !isCount(entry.life) || entry.life < 1) return null;
    previousRevision = entry.revision;
    if (entry.kind === "write") {
      const instruction = parseProgram(entry.instruction);
      if (!instruction || usedIds.has(instruction.id)) return null;
      usedIds.add(instruction.id);
      replayed.instructions.unshift(instruction);
    }
    if (entry.kind === "delete" && !replayDelete(entry, replayed)) return null;
    if (entry.kind === "reorder" && !replayReorder(entry, replayed)) return null;
    if (entry.kind === "action") {
      if (!Array.isArray(entry.eventIds) || !entry.eventIds.every((id) => knownEventIds.has(id))) return null;
      replayed.eventIds.push(...entry.eventIds);
    }
  }
  return replayed;
}

function validPresentation(value: unknown, stageId: StageId): value is StagePresentation {
  if (!isRecord(value) || !isText(value.id) || !validWorld(value.before) || !validWorld(value.after)) return false;
  const { attempt } = value.after;
  return value.before.stageId === stageId && value.after.stageId === stageId
    && Array.isArray(value.events) && value.events.every((event) => validWorldEvent(event, attempt))
    && isOneOf(value.outcome, ["safe", "death", "blocked", "revive", "cleared"])
    && typeof value.repeated === "boolean" && isCount(value.life) && value.life >= 1
    && isCount(value.attempt) && value.attempt >= 1
    && (value.completedSegmentId === undefined || isText(value.completedSegmentId))
    && (value.nextSegmentId === undefined || isText(value.nextSegmentId));
}

function validPresentations(history: unknown, current: unknown, stageId: StageId): history is StagePresentation[] {
  if (!Array.isArray(history) || !history.every((item) => validPresentation(item, stageId))) return false;
  const ids = new Set(history.map((item) => item.id));
  return ids.size === history.length
    && (current === null || (validPresentation(current, stageId) && ids.has(current.id)));
}

function sameList(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((item, index) => item === right[index]);
}

function sameInstructions(left: InstructionProgram[], right: InstructionProgram[]): boolean {
  return sameList(left.map((item) => item.id), right.map((item) => item.id))
    && sameList(left.map((item) => item.text), right.map((item) => item.text));
}

/** Rejects damaged supported snapshots before constructing a runtime. */
export function parseStageRun(value: unknown): StageRun | null {
  if (!isRecord(value) || value.version !== 3
    || (value.contentRevision !== "shared-v1" && value.contentRevision !== "spatial-v1")
    || !isText(value.id) || !isStageId(value.stageId) || value.stageId === 1 || !isCount(value.revision)
    || !isOneOf(value.phase, ["bookmark", "running", "waiting", "blocked", "failed", "cleared"])
    || !(value.statusReason === null || typeof value.statusReason === "string")
    || !Array.isArray(value.waitingStates) || !value.waitingStates.every((item) => typeof item === "string")
    || (value.stagnation !== undefined && !validStagnation(value.stagnation))
    || !validWorld(value.world) || value.world.stageId !== value.stageId
    || !validWorld(value.checkpoint) || value.checkpoint.stageId !== value.stageId
    || !isUniqueTextList(value.clearedSegments) || value.clearedSegments.length > stageSummary(value.stageId).segments
    || !validSeal(value.seal, value.stageId)) return null;

  const { stageId, notebook, events, presentationHistory: presentations } = value;
  if (!validNotebook(notebook, value.phase)
    || !validExecution(value.execution, notebook.instructions, value.phase)
    || !validEvents(events, value.world.attempt)
    || !validPresentations(presentations, value.presentation, stageId)) return null;

  const eventIds = events.map((event) => event.id);
  const replayed = replayHistory(value.history, value.revision, new Set(eventIds));
  if (!replayed
    || !sameInstructions(replayed.instructions, [...notebook.instructions].reverse())
    || notebook.erasers !== Math.max(0, 2 - replayed.erasersSpent)
    || notebook.penaltyDeaths !== replayed.deathsSpent
    || !sameList(replayed.eventIds, eventIds)
    || !sameList(presentations.flatMap((item) => item.events.map((event) => event.id)), eventIds)
    || presentations.filter((item) => item.outcome === "death").length !== notebook.deaths) return null;
  return structuredClone(value) as unknown as StageRun;
}
