import { useEffect, useRef, useState } from "react";
import { stageDynamics, type CampaignStageDefinition } from "../campaign/level";
import { acknowledgePresentation, advanceStage, resumeConsumedRules, type StageRun } from "../campaign/run";

export function usePageHidden(): boolean {
  const [hidden, setHidden] = useState(() => typeof document !== "undefined" && document.hidden);
  useEffect(() => {
    const update = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return hidden;
}

interface CampaignRunOptions {
  run: StageRun;
  stage: CampaignStageDefinition;
  /** Something covers the scene, so no new judgement may start. */
  covered: boolean;
  onCommit: (next: StageRun) => Promise<boolean>;
  onNotice: (message: string) => void;
}

/** Saves every step before it is shown, and steps the world only when the previous step has been shown. */
export function useCampaignRun({ run, stage, covered, onCommit, onNotice }: CampaignRunOptions) {
  const hidden = usePageHidden();
  const [saving, setSaving] = useState(false);
  const [failedSave, setFailedSave] = useState<StageRun | null>(null);
  const [paused, setPaused] = useState(false);
  const [sceneByScene, setSceneByScene] = useState(false);
  const [awaitingNext, setAwaitingNext] = useState(false);
  // Playback callbacks outlive a render, so they read the latest values here.
  const live = useRef(run);
  const stepMode = useRef(sceneByScene);
  live.current = run;
  stepMode.current = sceneByScene;
  const committing = useRef(false);
  const acknowledged = useRef<string | null>(null);

  async function commit(next: StageRun): Promise<boolean> {
    if (committing.current || live.current.id !== next.id) return false;
    if (next === live.current) return true;
    committing.current = true;
    setSaving(true);
    const stop = (message: string) => {
      setPaused(true);
      setFailedSave(next);
      onNotice(message);
    };
    try {
      const saved = await onCommit(next);
      if (saved) {
        live.current = next;
        setFailedSave(null);
      } else {
        stop("저장하지 못해 실행을 멈췄어요. 다시 저장하거나 현재 기록을 보관해 주세요.");
      }
      return saved;
    } catch (error) {
      stop(error instanceof Error ? error.message : "저장을 완료하지 못했어요.");
      return false;
    } finally {
      committing.current = false;
      setSaving(false);
    }
  }

  // The animation callback is the only boundary that releases the next judgement.
  // No elapsed-time timer may move the world independently of its presentation.
  const still = paused || hidden || saving || failedSave !== null || awaitingNext || covered;
  useEffect(() => {
    if (still || run.presentation) return;
    const resumed = resumeConsumedRules(run);
    if (resumed !== run) {
      void commit(resumed);
      return;
    }
    if (run.phase !== "running" && run.phase !== "waiting") return;
    if (committing.current || live.current.revision !== run.revision) return;
    void commit(advanceStage(run, stageDynamics(stage)));
  }, [run, stage, still]);

  async function playbackEnded() {
    const current = live.current;
    const record = current.presentation;
    if (!record || acknowledged.current === record.id || committing.current) return;
    acknowledged.current = record.id;
    if (stepMode.current && (current.phase === "running" || current.phase === "waiting")) setAwaitingNext(true);
    if (!(await commit(acknowledgePresentation(current)))) acknowledged.current = null;
  }

  function resume() {
    setPaused(false);
    setAwaitingNext(false);
  }

  return {
    live, commit, saving, failedSave, playbackEnded, hidden, awaitingNext, sceneByScene,
    paused, setPaused, resume,
    togglePause: () => awaitingNext ? resume() : setPaused((value) => !value),
    changeSceneByScene(value: boolean) {
      setSceneByScene(value);
      stepMode.current = value;
      if (!value && awaitingNext) resume();
    },
  };
}
