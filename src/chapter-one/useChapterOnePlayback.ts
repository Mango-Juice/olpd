import { useCallback, useEffect, useRef, useState } from "react";
import { roomsForRun } from "../game/chapter-layout";
import { retry, startRun, step } from "../game/core";
import { MEMORY_DUNGEON_STAGE_ID, setMusicPlayback } from "../game/music";
import type { RunState } from "../game/types";
import type { ChapterOneBridge, useChapterOneSave } from "./useChapterOneSave";

export type ChapterOnePlayback = ReturnType<typeof useChapterOnePlayback>;

/** Steps the saved run forward, one judgment per finished animation. */
export function useChapterOnePlayback(save: ReturnType<typeof useChapterOneSave>, bridge: ChapterOneBridge) {
  const { stateRef, commit, conflict, conflictRef } = save;
  const [started, setStarted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const [animating, setAnimating] = useState(false);
  /** The hero is being reborn at the entrance rather than acting. */
  const [atEntrance, setAtEntrance] = useState(false);
  const [sceneByScene, setSceneByScene] = useState(false);
  const [awaitingNext, setAwaitingNext] = useState(false);
  const stepMode = useRef(false);
  const presentedClears = useRef(new Set<string>());

  useEffect(() => {
    const update = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  useEffect(() => { if (conflict) setPaused(true); }, [conflict]);

  const presentCleared = useCallback((completed: RunState) => {
    if (completed.phase !== "cleared" || presentedClears.current.has(completed.id)) return;
    presentedClears.current.add(completed.id);
    bridge.onClearedPresentation();
  }, [bridge]);

  const playNext = useCallback(async () => {
    if (conflictRef.current) return false;
    const current = stateRef.current;
    const next = step(current);
    if (next === current || !(await commit(next))) {
      setAnimating(false);
      return false;
    }
    const acted = next.events.length > current.events.length;
    setAnimating(acted);
    if (!acted) presentCleared(next);
    return true;
  }, [commit, conflictRef, presentCleared, stateRef]);

  const onPlaybackEnd = useCallback(async () => {
    if (stateRef.current.phase !== "running") {
      setAnimating(false);
      presentCleared(stateRef.current);
    } else if (stepMode.current) {
      setAwaitingNext(true);
      setPaused(true);
    } else await playNext();
  }, [playNext, presentCleared, stateRef]);

  /** Opens the dungeon with the saved run exactly where it stopped. */
  const enter = async () => {
    setStarted(true);
    if (stateRef.current.phase === "running") await playNext();
    else presentCleared(stateRef.current);
  };

  /** Sets off from the entrance, reviving the hero first after a death. */
  const depart = async () => {
    const reviving = stateRef.current.phase === "dead";
    if (!(await commit(startRun(retry(stateRef.current))))) return false;
    setAwaitingNext(false);
    setAtEntrance(reviving);
    setPaused(false);
    await playNext();
    return true;
  };

  const showNextScene = async () => {
    if (!(await playNext())) return;
    setAwaitingNext(false);
    setPaused(false);
  };

  const changeSceneByScene = async (value: boolean) => {
    setSceneByScene(value);
    stepMode.current = value;
    if (!value && awaitingNext) await showNextScene();
  };

  const togglePause = async () => {
    if (awaitingNext) await showNextScene();
    else setPaused((value) => !value);
  };

  const leave = () => {
    setStarted(false);
    setAnimating(false);
    setPaused(false);
    setAwaitingNext(false);
    setAtEntrance(false);
  };

  return { started, paused, setPaused, hidden, animating, atEntrance, setAtEntrance, sceneByScene, awaitingNext,
    playNext, onPlaybackEnd, enter, depart, leave, showNextScene, changeSceneByScene, togglePause };
}

/** Chapter 1 music follows the scene and stops while anything covers it. */
export function useChapterOneMusic(state: RunState, playing: boolean) {
  const intensity = state.room >= roomsForRun(state).length - 1 ? "climax" : "main";
  useEffect(() => {
    setMusicPlayback({ stageId: MEMORY_DUNGEON_STAGE_ID, playing, intensity });
  }, [playing, intensity]);
  useEffect(() => () => setMusicPlayback({ stageId: MEMORY_DUNGEON_STAGE_ID, playing: false }), []);
}
