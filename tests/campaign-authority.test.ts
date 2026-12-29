import { newRun } from "./fixtures/legacy-run";
import { expect, it } from "vitest";
import { campaignAuthority } from "../src/campaign/authority";
import { createCampaignRun, createStageRun, departStage, writeStageProgram } from "../src/campaign/run";
import { parseStageRun } from "../src/campaign/run-validation";
import { SIMPLE_SEGMENT, SIMPLE_STAGE } from "./fixtures/simple-stage";
import { makeSave } from "../src/game/storage";
import { createCursor, stepProgram, type ProgramCursor } from "../src/campaign/program";
import type { InstructionProgram } from "../src/campaign/types";
import { resolveStage } from "../src/campaign/registry";

const afloat = { kind: "property", entity: "cork", property: "afloat", comparison: "eq", value: true, source: "visible" } as const;
const wait: InstructionProgram["body"] = { kind: "wait", until: afloat };
const until = (verb: "hold" | "push"): InstructionProgram["body"] => ({ kind: "until", condition: afloat, body: { kind: "action", actor: "hero", verb, target: "cork" } });
const parallel: InstructionProgram["body"] = { kind: "parallel", children: [wait, { kind: "action", actor: "hero", verb: "take", target: "cork" }] };
const cursor = (patch: Partial<ProgramCursor> = {}): ProgramCursor => ({ ...createCursor(), status: "running", ...patch });
const authority = campaignAuthority((id) => id === 2 ? SIMPLE_STAGE : null);
it("refreshes old display wording without changing saved physics, identity, or the input snapshot", () => {
  const run = createStageRun("old-wording", SIMPLE_SEGMENT.enter(null));
  for (const world of [run.world, run.checkpoint]) {
    world.entities["platform"].name = "옛날 물체 이름";
    world.entities["platform"].description = "옛날 설명";
  }
  const before = structuredClone(run);
  const parsed = authority.parse({ kind: "world", run });
  expect(parsed?.kind).toBe("world");
  if (parsed?.kind !== "world") throw new Error("parse failed");
  const current = SIMPLE_SEGMENT.enter(null).entities["platform"];
  expect(parsed.run.world.entities["platform"].name).toBe(current.name);
  expect(parsed.run.checkpoint.entities["platform"].description).toBe(current.description);
  for (const world of [parsed.run.world, parsed.run.checkpoint]) {
    world.entities["platform"].name = "옛날 물체 이름";
    world.entities["platform"].description = "옛날 설명";
  }
  expect(parsed.run).toEqual(before);
  expect(run).toEqual(before);
});
it("round-trips a detached world snapshot with execution and notebook state", () => {
  const run = createStageRun("run", SIMPLE_SEGMENT.enter(null));
  const parsed = authority.parse({ kind: "world", run });
  expect(parsed).toEqual({ kind: "world", run });
  expect(parsed?.kind === "world" && parsed.run).not.toBe(run);
});
it("accepts every registered chapter's initial ownership and cursor state", () => {
  for (const id of [2, 3, 4, 5, 6, 7, 8, 9, 10] as const) {
    const stage = resolveStage(id)!;
    const run = createCampaignRun(`chapter-${id}`, stage);
    expect(campaignAuthority(resolveStage).parse({ kind: "world", run })).not.toBeNull();
    expect(run.world.entities.letter.parent).toBe("hero");
  }
});
it("rejects parent cycles, orphan inventory, and an invalid program cursor", () => {
  const run = createStageRun("run", SIMPLE_SEGMENT.enter(null));
  run.world.entities["cork"].parent = "cork";
  expect(parseStageRun(run)).toBeNull();
  run.world.entities["cork"].parent = "hero";
  expect(parseStageRun(run)).toBeNull();
  run.world.entities["cork"].parent = null;
  run.execution.active = { instructionId: "missing", cursor: { path: [], status: "running", index: 0, children: [], branch: null, reason: null } };
  expect(parseStageRun(run)).toBeNull();
});
it("does not accept a cleared string without all segments and the actual final physical goal", () => {
  const run = createStageRun("run", SIMPLE_SEGMENT.enter(null));
  run.phase = "cleared";
  expect(authority.parse({ kind: "world", run })).toBeNull();
  run.clearedSegments = SIMPLE_STAGE.segments.map((segment) => segment.id);
  run.world.segmentId = "02-5";
  run.notebook.canWrite = false;
  run.notebook.departed = true;
  run.notebook.editing = false;
  expect(authority.parse({ kind: "world", run })).toBeNull();
  run.world.actors.hero.location = { ...run.world.entities["platform"].location };
  expect(authority.parse({ kind: "world", run })).not.toBeNull();
});
it("delegates legacy save semantics to the existing validated loader", () => {
  const save = makeSave(newRun(true), { writer: "test", savedAt: 1 });
  const parsed = authority.parse({ kind: "legacy", save });
  expect(parsed).not.toBeNull();
  expect(parsed && authority.isCleared(parsed)).toBe(false);
  expect(authority.parse({ kind: "legacy", save: { ...save, state: { ...save.state, erasers: 99 } } })).toBeNull();
});

it("validates saved execution positions against the corresponding instruction tree", () => {
  let run = createStageRun("cursor", SIMPLE_SEGMENT.enter(null));
  const program: InstructionProgram = { version: 2, id: "line", text: "상자를 관찰하고 발판을 관찰해", model: "fixture", scope: {}, guard: false, body: { kind: "sequence", children: [
    { kind: "action", actor: "hero", verb: "observe", target: "cork" },
    { kind: "action", actor: "hero", verb: "observe", target: "platform" },
  ] } };
  run = departStage(writeStageProgram(run, program));
  const first = stepProgram(run.world, program.body, createCursor(), (world) => ({ world, outcome: "done", reason: "관찰" }));
  run.execution.active = { instructionId: program.id, cursor: first.cursor };
  expect(parseStageRun(run)).not.toBeNull();
  const pastEnd = structuredClone(run);
  pastEnd.execution.active!.cursor.index = 99;
  expect(parseStageRun(pastEnd)).toBeNull();
  const wrongPath = structuredClone(run);
  wrongPath.execution.active!.cursor.children[0].path = [1];
  expect(parseStageRun(wrongPath)).toBeNull();
  const undonePrefix = structuredClone(run);
  undonePrefix.execution.active!.cursor.children[0].status = "pending";
  expect(parseStageRun(undonePrefix)).toBeNull();
});

it.each<[string, InstructionProgram["body"], ProgramCursor, boolean]>([
  ["waiting", wait, cursor(), true],
  ["wait that already moved on", wait, cursor({ index: 1 }), false],
  ["maintained hold", until("hold"), cursor({ index: 1 }), true],
  ["hold taken twice", until("hold"), cursor({ index: 2 }), false],
  ["repeated push", until("push"), cursor({ index: 7 }), true],
  ["one parallel role finished", parallel, cursor({ children: [cursor({ path: [0], status: "done" }), cursor({ path: [1] })] }), true],
  ["parallel finished too early", parallel, cursor({ status: "done", children: [cursor({ path: [0], status: "done" }), cursor({ path: [1] })] }), false],
  ["parallel with an order", parallel, cursor({ index: 1 }), false],
])("checks a saved position: %s", (_name, body, position, valid) => {
  const run = departStage(writeStageProgram(createStageRun("position", SIMPLE_SEGMENT.enter(null)), { version: 2, id: "line", text: "메모", model: "fixture", scope: {}, guard: false, body }));
  run.execution.active = { instructionId: "line", cursor: position };
  expect(parseStageRun(run) !== null).toBe(valid);
});
