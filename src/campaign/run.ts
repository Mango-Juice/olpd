import type { MemoryDirection, MemoryPlacement } from "../game/memory.js";
import { nextStagnation, STAGNATION_LIMIT, type StagnationState } from "./stagnation.js";
import {
  createNotebook,
  deleteProgram,
  departNotebook,
  killNotebook,
  moveProgram,
  placeProgram,
  retryNotebook,
  writeProgram,
  type Notebook,
} from "./notebook";
import { createExecution, enterEncounter, isProgramApplicable, scheduleStep, type ExecutionState } from "./scheduler";
import type { ActionExecutor, ActionResult } from "./program";
import type { InstructionProgram, PhysicalAction, StageId, WorldEvent, WorldState } from "./types";
import type { CampaignStageDefinition } from "./level";

export interface StageRun {
  version: 3;
  contentRevision: "shared-v1" | "spatial-v1";
  id: string;
  stageId: StageId;
  revision: number;
  statusReason: string | null;
  waitingStates: string[];
  /** Optional for saves written before stationary-action detection. */
  stagnation?: StagnationState;
  phase: "bookmark" | "running" | "waiting" | "blocked" | "failed" | "cleared";
  world: WorldState;
  checkpoint: WorldState;
  notebook: Notebook;
  execution: ExecutionState;
  events: WorldEvent[];
  clearedSegments: string[];
  seal: number;
  history: CampaignRunHistory;
  presentation: StagePresentation | null;
  presentationHistory: StagePresentation[];
}

type CampaignHistoryEntry =
  | { kind: "write"; revision: number; life: number; instruction: InstructionProgram }
  | { kind: "delete"; revision: number; life: number; instructionId: string; instructionText: string; eraserCost: number; deathCost: number }
  | { kind: "reorder"; revision: number; life: number; instructionId: string; instructionText: string; from: number; to: number }
  | { kind: "action"; revision: number; life: number; eventIds: string[] }
  | { kind: "revive"; revision: number; life: number }
  | { kind: "abandon"; revision: number; life: number };

interface CampaignRunHistory {
  version: 1;
  initialInstructions: InstructionProgram[];
  entries: CampaignHistoryEntry[];
}

export interface StagePresentation {
  id: string;
  before: WorldState;
  after: WorldState;
  events: WorldEvent[];
  outcome: "safe" | "death" | "blocked" | "revive" | "cleared";
  repeated: boolean;
  life: number;
  attempt: number;
  completedSegmentId?: string;
  nextSegmentId?: string;
}

export function createStageRun(id: string, initial: WorldState, contentRevision: StageRun['contentRevision'] = "shared-v1"): StageRun {
  if (initial.stageId === 1) throw new Error("1장은 기존 실행기를 사용해요.");
  return {
    version: 3,
    contentRevision,
    id,
    stageId: initial.stageId,
    revision: 0,
    statusReason: null,
    waitingStates: [],
    phase: "bookmark",
    world: structuredClone(initial),
    checkpoint: structuredClone(initial),
    notebook: createNotebook(),
    execution: createExecution(),
    events: [],
    clearedSegments: [],
    seal: 0,
    history: { version: 1, initialInstructions: [], entries: [] },
    presentation: null,
    presentationHistory: [],
  };
}
/** Starts a new campaign with the notebook contract owned by its content revision. */
export function createCampaignRun(id: string, stage: CampaignStageDefinition): StageRun {
  const first = stage.segments[0];
  if (!first) throw new Error("시작할 구간이 없어요.");
  const initial = first.enter(null);
  return createStageRun(id, initial, stage.contentRevision);
}
export function departStage(run: StageRun): StageRun {
  if (run.phase !== "bookmark") return run;
  return { ...run, phase: "running", statusReason: null, waitingStates: [], stagnation: undefined, revision: run.revision + 1, notebook: departNotebook(run.notebook) };
}

/** Position on screen: the newest instruction is stored last and shown first. */
function visibleIndex({ instructions }: Notebook, id: string): number {
  return instructions.length - 1 - instructions.findIndex((item) => item.id === id);
}

export function writeStageProgram(run: StageRun, program: InstructionProgram): StageRun {
  if ((run.phase !== "bookmark" && run.phase !== "failed") || !run.notebook.canWrite) return run;
  const notebook = writeProgram(run.notebook, program);
  const revision = run.revision + 1;
  return {
    ...run,
    revision,
    notebook,
    history: {
      ...run.history,
      entries: [...run.history.entries, {
        kind: "write",
        revision,
        life: run.notebook.deaths + 1,
        instruction: structuredClone(program),
      }],
    },
  };
}

export function deleteStageProgram(run: StageRun, instructionId: string): StageRun {
  if (run.phase !== "failed") return run;
  const instruction = run.notebook.instructions.find((item) => item.id === instructionId);
  if (!instruction) return run;
  const beforeErasers = run.notebook.erasers;
  const beforePenalty = run.notebook.penaltyDeaths;
  const notebook = deleteProgram(run.notebook, instructionId);
  const revision = run.revision + 1;
  return {
    ...run,
    revision,
    notebook,
    history: {
      ...run.history,
      entries: [...run.history.entries, {
        kind: "delete",
        revision,
        life: run.notebook.deaths + 1,
        instructionId,
        instructionText: instruction.text,
        eraserCost: beforeErasers - notebook.erasers,
        deathCost: notebook.penaltyDeaths - beforePenalty,
      }],
    },
  };
}

export function moveStageProgram(run: StageRun, instructionId: string, direction: MemoryDirection): StageRun {
  return reorderPrograms(run, instructionId, (notebook) => moveProgram(notebook, instructionId, direction));
}

export function placeStageProgram(run: StageRun, instructionId: string, targetId: string, position: MemoryPlacement): StageRun {
  return reorderPrograms(run, instructionId, (notebook) => placeProgram(notebook, instructionId, targetId, position));
}

function reorderPrograms(run: StageRun, instructionId: string, reorder: (notebook: Notebook) => Notebook): StageRun {
  if (run.phase !== "bookmark" && run.phase !== "failed") return run;
  const instruction = run.notebook.instructions.find((item) => item.id === instructionId);
  if (!instruction) return run;
  const notebook = reorder(run.notebook);
  if (notebook === run.notebook) return run;
  const revision = run.revision + 1;
  return { ...run, revision, notebook, history: { ...run.history, entries: [...run.history.entries, {
    kind: "reorder", revision, life: run.notebook.deaths + 1, instructionId, instructionText: instruction.text,
    from: visibleIndex(run.notebook, instructionId), to: visibleIndex(notebook, instructionId),
  }] } };
}

export function acknowledgePresentation(run: StageRun): StageRun {
  return run.presentation ? { ...run, revision: run.revision + 1, presentation: null } : run;
}
/** Returns after a death to the chapter entrance. The unused writing chance expires. */
export function retryStage(run: StageRun): StageRun {
  if (run.phase !== "failed") return run;
  const before = structuredClone(run.world);
  const world = structuredClone(run.checkpoint);
  world.attempt = run.world.attempt + 1;
  const revision = run.revision + 1;
  const presentation: StagePresentation = {
    id: `${run.id}:${revision}:revive`,
    before,
    after: structuredClone(world),
    events: [],
    outcome: "revive",
    repeated: false,
    life: run.notebook.deaths + 1,
    attempt: before.attempt,
  };
  return {
    ...run,
    revision,
    phase: "bookmark",
    world,
    waitingStates: [],
    notebook: retryNotebook(run.notebook),
    execution: createExecution(),
    clearedSegments: [],
    seal: 0,
    history: { ...run.history, entries: [...run.history.entries, { kind: "revive", revision, life: run.notebook.deaths + 1 }] },
    presentation,
    presentationHistory: [...run.presentationHistory, presentation],
  };
}

/** A blocked run yields a writing chance only after accepting one death. */
export function abandonStage(run: StageRun): StageRun {
  if (run.phase !== "blocked") return run;
  const revision = run.revision + 1;
  const notebook = killNotebook(run.notebook);
  const presentation: StagePresentation = {
    id: `${run.id}:${revision}:abandon`,
    before: structuredClone(run.world),
    after: structuredClone(run.world),
    events: [],
    outcome: "death",
    repeated: false,
    life: run.notebook.deaths + 1,
    attempt: run.world.attempt,
  };
  return {
    ...run,
    revision,
    phase: "failed",
    notebook,
    statusReason: "막힌 길에서 돌아오기로 했어요. · +1데스",
    history: { ...run.history, entries: [...run.history.entries,
      { kind: "abandon", revision, life: run.notebook.deaths + 1 }] },
    presentation,
    presentationHistory: [...run.presentationHistory, presentation],
  };
}
export interface EnvironmentStep {
  /** Phase of periodic mechanisms, needed to distinguish a pause from a full repeated cycle. */
  waitKey?: string;
  world: WorldState;
  events: WorldEvent[];
  failure?: string;
  reason?: string;
  /** A stable environment with unmet wait is a visible deadlock, never an endless spinner. */
  canChange: boolean;
}
export interface StageDynamics {
  execute: ActionExecutor;
  advance: (world: WorldState) => EnvironmentStep;
  /** Physical goal predicates inspect the actual world, never a solution string or AI verdict. */
  segmentComplete: (world: WorldState) => boolean;
  nextSegment: (world: WorldState) => WorldState | null;
}
/** Resume only old exhausted-notebook stops; physical blocks and history stay intact. */
export function resumeConsumedRules(run: StageRun): StageRun {
  const last = run.events.at(-1);
  if (run.phase !== "blocked" || run.presentation || run.execution.completed.length === 0
    || last?.outcome !== "blocked" || last.actor !== null || last.instructionId !== null
    || !run.notebook.instructions.some(program => isProgramApplicable(run.world, program))) return run;
  return { ...run, phase: "running", revision: run.revision + 1, statusReason: null,
    execution: createExecution(), waitingStates: [] };
}

/** One judgement in progress. Each part of it may add events, move the world, or settle the phase. */
interface Turn {
  world: WorldState;
  phase: StageRun["phase"];
  statusReason: string | null;
  events: WorldEvent[];
  readonly instructionId: string | null;
  readonly actions: readonly PhysicalAction[];
  readonly execution: ExecutionState;
  /** The current rule waits, or the hero rides on after boarding, so only the world moves. */
  readonly passive: boolean;
  waitKey?: string;
  waitingStates: string[];
}

/** An event about the turn itself. `suffix` keeps IDs unique within one revision. */
function note(run: StageRun, turn: Pick<Turn, "world" | "instructionId">, suffix: string, outcome: WorldEvent["outcome"], reason: string, details: Partial<WorldEvent> = {}): WorldEvent {
  const { world, instructionId } = turn;
  return { segmentId: world.segmentId, id: `${run.id}:${run.revision + 1}:${suffix}`, tick: world.tick, attempt: world.attempt,
    instructionId, actor: null, target: null, outcome, reason, changes: [], ...details };
}

/** Runs the first matching rule. Without one the hero stays put: no command is ever made up. */
function takeAction(run: StageRun, execute: ActionExecutor): Turn {
  const traces: { before: WorldState; result: ActionResult }[] = [];
  const { step, instructionId, execution, interrupted, reason } = scheduleStep(run.world, [...run.notebook.instructions].reverse(), run.execution, (world, action) => {
    const before = structuredClone(world);
    const result = execute(world, action);
    traces.push({ before, result });
    return result;
  });
  const world = step?.world ?? run.world;
  const actions = step?.actions ?? [];
  const events: WorldEvent[] = actions.map((action, index) => {
    const { before, result } = traces[index];
    const { outcome } = result;
    const signature = replaySignature(before, action, instructionId);
    const succeeded = outcome === "done" || outcome === "progress";
    const observed = action.verb === "observe" || action.verb === "remember";
    return {
      ...(result.motion ? { motion: result.motion } : {}),
      verb: action.verb,
      segmentId: before.segmentId,
      signature,
      repeated: run.events.some((event) => event.signature === signature && event.outcome === "safe"),
      id: `${run.id}:${run.revision + 1}:${index}`,
      tick: world.tick,
      attempt: world.attempt,
      instructionId,
      actor: action.actor,
      target: action.target,
      outcome: !succeeded ? outcome : observed ? "observed" : "safe",
      reason: result.reason,
      changes: worldChanges(before, result.world),
    };
  });
  if (interrupted) {
    events.unshift(note(run, { world, instructionId: interrupted }, "interrupt", "interrupted", "더 높은 경계 지침을 먼저 실행하고 중단 지점을 보관했어요."));
  }
  const unclear = step?.outcome === "clarification" && instructionId !== null;
  if (unclear && !events.some((event) => event.outcome === "clarification")) {
    events.push(note(run, { world, instructionId }, "clarification", "clarification", reason ?? "지침의 뜻을 확인해야 해요."));
  }

  // A commanded ride keeps moving after the boarding action has finished.
  const riding = !step && Object.values(world.actors).some((actor) => actor.riding !== null);
  const stopped = unclear || step?.outcome === "blocked" || (!step && !riding);
  return {
    world,
    phase: step?.outcome === "failure" ? "failed" : stopped ? "blocked" : "running",
    statusReason: unclear ? reason ?? "지침의 뜻을 확인하지 못해 안전한 곳에서 멈췄어요." : reason,
    events,
    instructionId,
    actions,
    execution,
    passive: riding || step?.outcome === "waiting",
    waitingStates: [],
  };
}

function letWorldRespond(run: StageRun, turn: Turn, advance: StageDynamics["advance"]): void {
  const before = turn.world;
  const environment = advance(before);
  turn.world = environment.world;
  turn.waitKey = environment.waitKey;
  turn.events.push(...environment.events.map((event) => ({ ...event, segmentId: event.segmentId ?? turn.world.segmentId })));
  const changes = worldChanges(before, turn.world);
  if (changes.length > 0) {
    turn.events.push(note(run, turn, "reaction", "observed", environment.reason ?? "물체와 장치의 상태가 바뀌었어요.", { changes }));
  }
  if (environment.failure) {
    turn.phase = "failed";
    turn.statusReason = environment.failure;
    turn.events.push(note(run, turn, "environment", "failure", environment.failure));
  } else if (turn.passive) {
    // A final transition (for example cooling finishes) must be observed once
    // before deciding that a now-stable mechanism cannot satisfy the wait.
    turn.phase = environment.canChange || changes.length > 0 ? "waiting" : "blocked";
  }
}

/** Stops a wait once the mechanisms return to a state this wait has already seen. */
function stopRepeatedWait(run: StageRun, turn: Turn): void {
  const { world } = turn;
  const signature = JSON.stringify({
    segment: world.segmentId,
    clock: turn.waitKey,
    execution: turn.execution,
    entities: Object.entries(world.entities).sort(([a], [b]) => a.localeCompare(b)).map(([id, entity]) => [id, entity.location, entity.parent, entity.properties]),
    actors: world.actors, visible: world.visible,
  });
  if (run.waitingStates.includes(signature)) {
    turn.phase = "blocked";
    turn.statusReason = "장치가 같은 상태로 되돌아왔지만 대기 조건은 이루어지지 않았어요. 현재 조건과 연결을 확인해 주세요.";
  } else turn.waitingStates = [...run.waitingStates, signature];
}

/** Counts identical stationary actions and fails the life when they reach the limit. */
function stopRepeatedActions(run: StageRun, turn: Turn): StagnationState | undefined {
  const { world, actions, instructionId, execution, waitKey } = turn;
  const stagnation = nextStagnation(run.stagnation, run.world, world, actions, instructionId, execution, waitKey);
  if (!stagnation || stagnation.count < STAGNATION_LIMIT) return stagnation;
  turn.phase = "failed";
  turn.statusReason = "같은 자리에서 같은 행동만 반복하다 지쳤어요. 메모의 조건과 순서를 바꿔 다음 행동으로 이어 주세요.";
  turn.events.push(note(run, turn, "stagnation", "failure", turn.statusReason, { actor: actions[0]?.actor ?? null, target: actions[0]?.target ?? null }));
  return undefined;
}

function presentTurn(run: StageRun, { world, phase, events }: Turn, completedSegmentId?: string, nextSegmentId?: string): StagePresentation {
  const outcomes: Partial<Record<StageRun["phase"], StagePresentation["outcome"]>> = { failed: "death", blocked: "blocked", cleared: "cleared" };
  const actionEvents = events.filter((event) => event.actor !== null && event.outcome === "safe");
  return {
    id: `${run.id}:${run.revision + 1}:presentation`,
    before: structuredClone(run.world),
    after: structuredClone(world),
    events: structuredClone(events),
    outcome: outcomes[phase] ?? "safe",
    repeated: actionEvents.length > 0 && actionEvents.every((event) => event.repeated === true),
    life: run.notebook.deaths + 1,
    attempt: run.world.attempt,
    ...(completedSegmentId ? { completedSegmentId } : {}),
    ...(nextSegmentId ? { nextSegmentId } : {}),
  };
}

/** Decides one step: one action or wait, the world's response, and what they lead to. */
export function advanceStage(run: StageRun, dynamics: StageDynamics): StageRun {
  if (run.phase !== "running" && run.phase !== "waiting") return run;
  if (run.presentation) return run;
  const turn = takeAction(run, dynamics.execute);
  if (turn.phase === "running" && (turn.actions.length > 0 || turn.passive)) letWorldRespond(run, turn, dynamics.advance);
  if (turn.phase === "waiting" && turn.actions.length === 0) stopRepeatedWait(run, turn);
  if (turn.phase === "blocked" && !turn.events.some((event) => event.outcome === "blocked" || event.outcome === "clarification")) {
    turn.events.push(note(run, turn, "blocked", "blocked", turn.statusReason ?? "현재 메모로 더 진행할 수 없어 안전한 곳에서 멈췄어요."));
  }

  const completed = turn.phase !== "failed" && dynamics.segmentComplete(turn.world) ? turn.world.segmentId : undefined;
  const stagnation = turn.phase === "running" && !completed ? stopRepeatedActions(run, turn) : undefined;
  const following = completed ? dynamics.nextSegment(turn.world) : null;
  if (completed && !following) turn.phase = "cleared";

  const { events } = turn;
  const presentation = presentTurn(run, turn, completed, following?.segmentId);
  const phase = following ? "running" : turn.phase;
  const revision = run.revision + 1;
  const isQuiet = turn.actions.length === 0 && (phase === "blocked" || (events.length === 0 && phase === "running"));
  const isRecorded = events.length > 0 || completed || phase === "waiting";
  return {
    ...run,
    waitingStates: following ? [] : turn.waitingStates,
    stagnation,
    revision,
    world: following ?? turn.world,
    phase,
    statusReason: following ? null : turn.statusReason,
    execution: following ? enterEncounter(turn.execution) : phase === "running" || phase === "waiting" ? turn.execution : createExecution(),
    notebook: phase === "failed" ? killNotebook(run.notebook) : run.notebook,
    events: [...run.events, ...events],
    clearedSegments: completed ? [...run.clearedSegments, completed] : run.clearedSegments,
    history: {
      ...run.history,
      entries: [...run.history.entries, {
        kind: "action",
        revision,
        life: run.notebook.deaths + 1,
        eventIds: events.map((event) => event.id),
      }],
    },
    presentation: isQuiet ? null : presentation,
    presentationHistory: isRecorded ? [...run.presentationHistory, presentation] : run.presentationHistory,
  };
}

function worldChanges(before: WorldState, after: WorldState): WorldEvent["changes"] {
  const changes: WorldEvent["changes"] = [];
  for (const id of new Set([...Object.keys(before.entities), ...Object.keys(after.entities)])) {
    const left = before.entities[id];
    const right = after.entities[id];
    const previous = { ...left?.properties, parent: left?.parent ?? null, region: left?.location.region ?? null, x: left?.location.x ?? null, y: left?.location.y ?? null };
    const current = { ...right?.properties, parent: right?.parent ?? null, region: right?.location.region ?? null, x: right?.location.x ?? null, y: right?.location.y ?? null };
    for (const property of new Set([...Object.keys(previous), ...Object.keys(current)])) {
      const oldValue = (previous as Record<string, string | number | boolean | null>)[property] ?? null;
      const newValue = (current as Record<string, string | number | boolean | null>)[property] ?? null;
      if (oldValue !== newValue) changes.push({ entity: id, property, before: oldValue, after: newValue });
    }
  }
  for (const id of new Set([...Object.keys(before.actors), ...Object.keys(after.actors)])) {
    const left = before.actors[id];
    const right = after.actors[id];
    const previous = { holding: left?.holding ?? null, riding: left?.riding ?? null, region: left?.location.region ?? null, x: left?.location.x ?? null, y: left?.location.y ?? null };
    const current = { holding: right?.holding ?? null, riding: right?.riding ?? null, region: right?.location.region ?? null, x: right?.location.x ?? null, y: right?.location.y ?? null };
    for (const property of Object.keys(previous) as (keyof typeof previous)[]) {
      if (previous[property] !== current[property]) changes.push({ entity: id, property, before: previous[property], after: current[property] });
    }
  }
  return changes;
}

/** A hash affects playback speed only, never whether a physical action executes. */
function replaySignature(world: WorldState, action: PhysicalAction, instructionId: string | null): string {
  const input = JSON.stringify({ stageId: world.stageId, segmentId: world.segmentId, tick: world.tick, entities: world.entities, actors: world.actors, visible: world.visible,
    facts: world.facts.filter((fact) => fact.attempt === world.attempt).map(({ entity, property, value, tick }) => ({ entity, property, value, tick })), action, instructionId });
  let hash = 2166136261;
  for (let index = 0; index < input.length; index++) hash = Math.imul(hash ^ input.charCodeAt(index), 16777619);
  return `${world.segmentId}:${input.length}:${(hash >>> 0).toString(16)}`;
}
