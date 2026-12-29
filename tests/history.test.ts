import { newRun } from "./fixtures/legacy-run";
import { describe, expect, it } from "vitest";
import {
  abandon,
  addInstruction,
  deleteInstruction,
  moveInstruction,
  retry,
  startRun,
  step,
} from "../src/game/core";
import { getRunHistory } from "../src/game/history";
import {
  STORAGE_KEY,
  loadSave,
  makeSave,
  parseSave,
  type StorageLike,
} from "../src/game/storage";
import type {
  Action,
  Interpretation,
  ObservationId,
  RunState,
  SaveData,
} from "../src/game/types";

class MemoryStorage implements StorageLike {
  values = new Map<string, string>();
  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

function interpretation(
  action: Action,
  appliesTo: ObservationId[],
): Interpretation {
  return {
    action,
    appliesTo,
    uncertainty: 0,
    model: "fixture",
    rulesVersion: "1",
  };
}

describe("run history", () => {
  it("records notebook edits, action results, an explicit abandonment, and revival", () => {
    let state: RunState = { ...newRun(false), canWrite: true };
    state = addInstruction(
      state,
      "구덩이는 뛰어넘어",
      interpretation("jump", ["pit"]),
    );
    const jumpId = state.instructions[0].id;
    state = addInstruction(
      { ...state, canWrite: true },
      "천장에서는 숙여",
      interpretation("duck", ["lowCeiling"]),
    );
    const duckId = state.instructions[1].id;
    state = moveInstruction(state, jumpId, "up");

    state = step(startRun(state));
    expect(state.phase).toBe("running");
    state = step(state);
    expect(state.phase).toBe("blocked");
    state = abandon(state);
    expect(state.phase).toBe("dead");
    state = deleteInstruction(state, duckId);
    state = addInstruction(
      state,
      "끊어진 다리는 뛰어넘어",
      interpretation("jump", ["bridge"]),
    );
    state = retry(state);

    const history = getRunHistory(state);
    expect(history.complete).toBe(true);
    expect(history.entries.map((entry) => entry.kind)).toEqual([
      "write",
      "write",
      "reorder",
      "action",
      "abandon",
      "delete",
      "write",
      "revive",
    ]);
    expect(history.entries.map((entry) => entry.life)).toEqual([
      1, 1, 1, 1, 1, 2, 2, 2,
    ]);
    expect(history.entries.map((entry) => entry.revision)).toEqual([
      1, 2, 3, 5, 7, 8, 9, 10,
    ]);
    expect(history.entries[2]).toMatchObject({
      kind: "reorder",
      instructionId: jumpId,
      from: 1,
      to: 0,
    });
    expect(history.entries[5]).toMatchObject({
      kind: "delete",
      instructionId: duckId,
      eraserCost: 1,
      deathCost: 0,
    });
    expect(
      history.entries
        .filter((entry) => entry.kind === "action")
        .map((entry) => entry.eventId),
    ).toEqual(state.events.map((event) => event.id));

    const storage = new MemoryStorage();
    const save = makeSave(state, { writer: "tab-a", savedAt: 1 });
    storage.setItem(STORAGE_KEY, JSON.stringify(save));
    expect(loadSave(storage)).toEqual({ ok: true, value: save });
  });

  it("records abandon on the ending life and ignores rejected or no-op transitions", () => {
    let state: RunState = { ...newRun(false), canWrite: true };
    state = addInstruction(
      state,
      "구덩이에서는 우회해",
      interpretation("detour", ["pit"]),
    );
    state = step(startRun(state));
    expect(state.phase).toBe("blocked");
    const blocked = state;
    expect(step(state)).toBe(blocked);
    expect(retry(state)).toBe(blocked);
    expect(deleteInstruction(state, "missing")).toBe(blocked);

    state = abandon(state);
    const history = getRunHistory(state);
    expect(history.entries.at(-1)).toMatchObject({
      kind: "abandon",
      life: 1,
    });
    expect(history.entries).toHaveLength(3);
  });

  it("loads old saves, reconstructs only actions, and keeps later history incomplete", () => {
    let current = addInstruction(
      { ...newRun(false), canWrite: true },
      "구덩이도 그냥 걸어",
      interpretation("advance", ["pit"]),
    );
    current = step(startRun(current));
    current = step(startRun(retry(current)));
    const { history: _history, ...withoutHistory } = current;
    const legacyState: RunState = withoutHistory;
    const storage = new MemoryStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify(makeSave(legacyState, { writer: "old", savedAt: 1 })),
    );

    const loaded = loadSave(storage);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok || !loaded.value) throw new Error("legacy save did not load");
    const reconstructed = getRunHistory(loaded.value.state);
    expect(reconstructed.complete).toBe(false);
    expect(reconstructed.initialInstructions).toEqual(
      loaded.value.state.instructions,
    );
    expect(reconstructed.entries).toEqual(
      loaded.value.state.events.map((event, index) => ({
        kind: "action",
        revision: index + 1,
        life: index + 1,
        eventId: event.id,
      })),
    );

    const continued = addInstruction(
      loaded.value.state,
      "구덩이는 뛰어넘어",
      interpretation("jump", ["pit", "bridge"]),
    );
    expect(continued.history?.complete).toBe(false);
    expect(continued.history?.entries.at(-1)).toMatchObject({
      kind: "write",
      life: 3,
    });
  });

  it("rejects repeated history revisions, even beyond the safe integer range", () => {
    const state = step(startRun(addInstruction(
      { ...newRun(false), canWrite: true },
      "구덩이도 그냥 걸어",
      interpretation("advance", ["pit"]),
    )));
    const withRevisions = (...revisions: number[]) => parseSave(JSON.stringify(makeSave({
      ...state,
      revision: revisions.at(-1)!,
      history: { ...state.history!, entries: state.history!.entries.map((entry, index) => ({ ...entry, revision: revisions[index] })) },
    }, { writer: "tab-a", savedAt: 1 })));

    expect(state.history!.entries).toHaveLength(2);
    expect(withRevisions(1, 2).ok).toBe(true);
    expect(withRevisions(2, 2).ok).toBe(false);
    expect(withRevisions(2 ** 53, 2 ** 53).ok).toBe(false);
  });

  it("rejects invalid optional history references", () => {
    const state = step(startRun(addInstruction(
      { ...newRun(false), canWrite: true },
      "구덩이도 그냥 걸어",
      interpretation("advance", ["pit"]),
    )));
    const original = makeSave(state, { writer: "tab-a", savedAt: 1 });
    const damaged = {
      ...original,
      state: {
        ...state,
        history: {
          ...state.history!,
          entries: state.history!.entries.map((entry) =>
            entry.kind === "action"
              ? { ...entry, eventId: "missing-event" }
              : entry,
          ),
        },
      },
    } as SaveData;

    const result = parseSave(JSON.stringify(damaged));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("semantic");
  });
});
