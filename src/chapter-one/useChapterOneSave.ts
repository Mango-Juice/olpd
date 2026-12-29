import { useCallback, useRef, useState } from "react";
import { newChapterRun, score } from "../game/core";
import { makeSave, type StorageResult } from "../game/storage";
import type { RunState, SaveData, Settings } from "../game/types";

/** How the surrounding shell stores Chapter 1 and takes the player back to the map. */
export interface ChapterOneBridge {
  initial: SaveData | null;
  startWithStory?: boolean;
  save: (data: SaveData) => Promise<StorageResult<void>>;
  onRoadmap: () => void;
  onClearedPresentation: () => void;
  bestScore: number | null;
}

const defaultSettings = (): Settings => ({
  muted: false,
  reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
});

/** The run, settings and best score. A change only becomes visible after it has been saved. */
export function useChapterOneSave(bridge: ChapterOneBridge) {
  const [resumed] = useState(bridge.initial);
  const [state, setState] = useState<RunState>(() => resumed?.state ?? newChapterRun());
  const [settings, setSettings] = useState<Settings>(() => resumed?.settings ?? defaultSettings());
  const [best, setBest] = useState<number | null>(bridge.bestScore ?? resumed?.best ?? null);
  const [storageError, setStorageError] = useState("");
  const [conflict, setConflict] = useState(false);
  // Playback callbacks outlive a render, so they read the latest values here.
  const stateRef = useRef(state);
  const settingsRef = useRef(settings);
  const bestRef = useRef(best);
  const conflictRef = useRef(false);
  const saving = useRef<Promise<unknown> | null>(null);
  const writer = useRef(crypto.randomUUID());

  const pack = useCallback((next: RunState): SaveData => makeSave(next, {
    writer: writer.current,
    settings: settingsRef.current,
    best: bestRef.current,
    tutorialCompleted: resumed?.tutorialCompleted ?? false,
  }), [resumed]);

  const store = useCallback(async (data: SaveData): Promise<StorageResult<void>> => {
    try {
      return await bridge.save(data);
    } catch (cause) {
      return { ok: false, error: { code: "write", message: "게임 상태를 저장하지 못했습니다.", cause } };
    }
  }, [bridge]);

  /**
   * Waits for a save already under way. A playback callback can fire during one, and must
   * compute its next step from what that save leaves behind.
   */
  const settled = useCallback(async () => {
    while (saving.current) await saving.current;
  }, []);

  const write = useCallback(async (next: RunState): Promise<boolean> => {
    const nextBest = next.phase === "cleared" ? Math.min(bestRef.current ?? Infinity, score(next)) : bestRef.current;
    const saved = await store({ ...pack(next), best: nextBest });
    if (!saved.ok) {
      setStorageError("자동 저장을 완료하지 못했어요. 기록을 내보내거나 저장을 다시 시도해 주세요.");
      if (saved.error.code === "conflict") {
        conflictRef.current = true;
        setConflict(true);
      }
      return false;
    }
    setStorageError("");
    bestRef.current = nextBest;
    setBest(nextBest);
    stateRef.current = next;
    setState(next);
    return true;
  }, [pack, store]);

  const commit = useCallback(async (next: RunState): Promise<boolean> => {
    if (conflictRef.current || saving.current) return false;
    const writing = write(next);
    saving.current = writing;
    try {
      return await writing;
    } finally {
      saving.current = null;
    }
  }, [write]);

  const changeSettings = async (next: Settings) => {
    await settled();
    const previous = settingsRef.current;
    settingsRef.current = next;
    if (await commit({ ...stateRef.current, revision: stateRef.current.revision + 1 })) setSettings(next);
    else settingsRef.current = previous;
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(pack(stateRef.current))], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "one-line-per-death-save.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  return { resumed, state, stateRef, settings, settingsRef, best, storageError, conflict, conflictRef, commit, settled, changeSettings, download };
}
