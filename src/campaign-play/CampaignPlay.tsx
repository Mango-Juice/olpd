import { useEffect, useState } from "react";
import { stageSummary } from "../campaign/catalog";
import { firstContactHint } from "../campaign/contact-hints";
import { stageDynamics, type CampaignStageDefinition } from "../campaign/level";
import { CAMPAIGN_INPUT_LIMIT } from "../campaign/notebook";
import { preflightProgram } from "../campaign/preflight";
import {
  abandonStage,
  deleteStageProgram,
  departStage,
  moveStageProgram,
  placeStageProgram,
  retryStage,
  writeStageProgram,
  type StageRun,
} from "../campaign/run";
import type { InstructionProgram } from "../campaign/types";
import { parseProgram } from "../campaign/validation";
import { CampaignCanvas } from "../components/CampaignCanvas";
import { CampaignChronicle } from "../components/CampaignChronicle";
import { MemoryNotebook } from "../components/MemoryNotebook";
import { PlayHeader, PlayHints, PlayIntro, PlayLayout, PlayStageProgress, PlayUtilityActions } from "../components/PlayChrome";
import { PlayCommandComposer } from "../components/PlayCommandComposer";
import { PlayContactHint } from "../components/PlayContactHint";
import { PlayFooter } from "../components/PlayFooter";
import {
  PlayClearPanel,
  PlayDeathScore,
  PlayLaunchControls,
  PlaySceneCaption,
  PlaySceneFooter,
  PlaySessionControls,
} from "../components/PlaySessionControls";
import { playSound, setAudioMuted, unlockAudio } from "../game/audio";
import { setMusicPlayback } from "../game/music";
import type { Settings } from "../game/types";
import { useMobileKeyboardLayout } from "../hooks/useMobileKeyboardLayout";
import { usePlayCommand } from "../hooks/usePlayCommand";
import { CampaignDialogs, downloadRun, type CampaignPopup } from "./CampaignDialogs";
import type { InterpretLine } from "./interpret";
import { activeInstructionId, captionText, footerStatus, programLabel } from "./scene-text";
import { useCampaignRun } from "./useCampaignRun";
import "./CampaignPlay.css";

export interface CampaignPlayProps {
  run: StageRun;
  stage: CampaignStageDefinition;
  settings: Settings;
  onCommit: (next: StageRun) => Promise<boolean>;
  interpret: InterpretLine;
  onRoadmap: () => void;
  onNewChallenge?: () => void;
  best?: number | null;
  onSettingsChange?: (settings: Settings) => void;
}

/** The record the hero stopped on, still shown while nothing is playing. */
function settledPresentationOf(run: StageRun) {
  const last = run.presentationHistory.at(-1);
  return !run.presentation && last && ["death", "blocked", "cleared"].includes(last.outcome)
    && last.after.segmentId === run.world.segmentId ? last : null;
}

/** Chapters 2 to 10: one notebook across the chapter's scenes. */
export function CampaignPlay({ run, stage, settings, onCommit, interpret, onRoadmap, onNewChallenge, best, onSettingsChange }: CampaignPlayProps) {
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [popup, setPopup] = useState<CampaignPopup | null>(null);
  const [showChronicle, setShowChronicle] = useState(false);
  const [showStory, setShowStory] = useState(false);
  const [selected, setSelected] = useState<string | undefined>();
  const keyboard = useMobileKeyboardLayout(draft.length > 0);
  const covered = showChronicle || popup !== null;
  const playback = useCampaignRun({ run, stage, covered, onCommit, onNotice: setNotice });
  const { live, commit, saving, failedSave, paused, hidden, awaitingNext, resume } = playback;

  const { presentation, notebook, phase } = run;
  const settled = settledPresentationOf(run);
  const reviving = presentation?.outcome === "revive";
  const displayedId = reviving ? presentation.after.segmentId : presentation?.before.segmentId ?? run.world.segmentId;
  const segment = stage.segments.find((item) => item.id === displayedId);
  const animating = presentation !== null;
  const resting = !animating && (phase === "bookmark" || phase === "failed");
  const canCompose = resting && notebook.canWrite && !failedSave;

  const musicStageId = stageSummary(stage.id).slug;
  const intensity = displayedId === stage.segments.at(-1)?.id ? "climax" : "main";
  useEffect(() => {
    const playing = !hidden && !paused && !covered && !failedSave && (phase !== "cleared" || animating);
    setMusicPlayback({ stageId: musicStageId, playing, intensity });
    return () => setMusicPlayback({ stageId: musicStageId, playing: false });
  }, [musicStageId, intensity, hidden, paused, showChronicle, popup, failedSave, phase, animating]);
  useEffect(() => setAudioMuted(settings.muted), [settings.muted]);
  useEffect(() => {
    setSelected(undefined);
    setShowStory(false);
  }, [displayedId]);

  const command = usePlayCommand<InstructionProgram>({
    contextKey: `${run.id}:${phase}:${run.world.attempt}:${notebook.instructions.length}`,
    maxLength: CAMPAIGN_INPUT_LIMIT,
    timeoutMs: 20_000,
    blocked: saving || !canCompose,
    interpret: (text, signal) => interpret(text, live.current, signal),
    execute: async (interpreted, text) => {
      const current = live.current;
      const parsed = parseProgram(interpreted);
      if (!parsed || parsed.text !== text) throw new Error("문장의 일부를 놓쳤어요. 원문 전체를 다시 확인해 주세요.");
      const written = writeStageProgram(current, parsed);
      const preflight = preflightProgram(current, written.notebook, stageDynamics(stage));
      if (preflight.kind === "clarification") throw new Error(preflight.reason);
      const saved = await departFrom(written);
      if (saved) {
        playSound("write", settings.muted);
        setDraft("");
      }
      return saved;
    },
    onStart: () => {
      unlockAudio();
      setNotice("");
    },
  });
  const locked = saving || command.pending || failedSave !== null;

  function departFrom(current: StageRun): Promise<boolean> {
    resume();
    return commit(departStage(current.phase === "failed" ? retryStage(current) : current));
  }
  function cancelCommand() {
    command.cancel();
    command.clearError();
  }
  function launch() {
    cancelCommand();
    setNotice("");
    void departFrom(live.current);
  }
  function abandon() {
    resume();
    void commit(abandonStage(live.current));
  }
  async function retrySave(failed: StageRun) {
    if (!(await commit(failed))) return;
    setNotice("");
    playback.setPaused(false);
  }
  async function changeNotebook(change: (current: StageRun) => StageRun): Promise<boolean> {
    cancelCommand();
    try {
      return await commit(change(live.current));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "메모를 바꾸지 못했어요.");
      return false;
    }
  }
  async function deleteNote(id: string): Promise<boolean> {
    const deleted = await changeNotebook((current) => deleteStageProgram(current, id));
    if (deleted) playSound("erase", settings.muted);
    return deleted;
  }
  function openChronicle() {
    cancelCommand();
    playback.setPaused(true);
    setShowChronicle(true);
  }

  if (!segment) return <p role="alert">현재 구간을 찾지 못했어요. 저장 원본은 그대로 남아 있어요.</p>;

  const activeId = activeInstructionId(presentation ?? settled);
  // A scene counts as cleared only once its last step has been shown.
  const completedIds = run.clearedSegments.filter((id) => id !== presentation?.completedSegmentId);
  const shownDeaths = notebook.deaths - (presentation?.outcome === "death" ? 1 : 0);
  return <div className={`shell campaign-play${keyboard ? " keyboard-open" : ""}`} onPointerDownCapture={unlockAudio} onKeyDownCapture={unlockAudio}>
    <PlayHeader actions={<>
      <button type="button" className="subtle" disabled={saving} onClick={() => { cancelCommand(); onRoadmap(); }}>여정 지도</button>
      <PlayUtilityActions muted={settings.muted} onSettings={() => setPopup("settings")}
        onToggleSound={() => onSettingsChange?.({ ...settings, muted: !settings.muted })} />
    </>} />
    <PlayIntro description={stage.objective} aside={<>{stage.title}<small>CHAPTER {String(stage.id).padStart(2, "0")}</small></>} />
    {failedSave && <aside className="error" role="alert"><p>{notice}</p><div className="action-row">
      <button className="secondary" disabled={saving} onClick={() => void retrySave(failedSave)}>저장 다시 시도</button>
      <button className="secondary" onClick={() => downloadRun(failedSave)}>원본 기록 내보내기</button>
    </div></aside>}
    <PlayLayout>
      <section className="game-panel" aria-label="던전 플레이">
        <div className="scene-frame campaign-scene">
          <CampaignCanvas world={run.world} scene={segment.scene} title={segment.title} displayNumber={stage.segments.indexOf(segment) + 1}
            presentation={presentation} settledPresentation={settled} onPlaybackEnd={() => void playback.playbackEnded()}
            onSound={(cue) => playSound(cue, settings.muted)} reducedMotion={settings.reducedMotion}
            paused={paused || hidden || saving || covered || failedSave !== null}
            selectedEntityId={selected} onSelectEntity={setSelected} />
          {(animating || phase === "failed" || phase === "blocked") && <PlaySceneCaption {...captionText(run, presentation, settled)}
            returning={reviving} accident={!animating && phase === "failed"} animating={animating}>
            <PlayContactHint text={firstContactHint(run, stage)} />
          </PlaySceneCaption>}
          <p className="campaign-goal">{segment.goal}</p>
          <PlaySceneFooter label={stage.title} status={footerStatus(run, { pending: command.pending, resting: paused || hidden })}
            playing={animating || phase === "running" || phase === "waiting"} paused={paused || awaitingNext}
            onTogglePause={playback.togglePause} />
        </div>
        <PlaySessionControls sceneByScene={playback.sceneByScene} onSceneByScene={playback.changeSceneByScene}
          awaitingNext={awaitingNext} onNext={resume} hasHistory={run.events.length > 0} onHistory={openChronicle} />
        <PlayStageProgress chapter={stage.id} stages={stage.segments} currentId={displayedId} completedIds={completedIds} />
        {!animating && run.statusReason && <p role="status" className="campaign-status">{run.statusReason}</p>}
        {canCompose && <>
          <PlayCommandComposer id="campaign-instruction" value={draft} onChange={setDraft} onSubmit={command.submit}
            onCancel={cancelCommand} pending={command.pending} error={command.error} disabled={saving} maxLength={CAMPAIGN_INPUT_LIMIT}
            label="이번 생에서 남길 한 줄" placeholder="이럴 때는, 이렇게 해줘…" />
          <PlayHints hints={segment.hints} resetKey={`${run.id}:${segment.id}`} />
        </>}
        {resting && <PlayLaunchControls dead={phase === "failed"} canWrite={notebook.canWrite} disabled={locked} onLaunch={launch} />}
        {!animating && phase === "blocked" && <button type="button" className="primary wide" disabled={saving || failedSave !== null} onClick={abandon}>부활하고 · +1데스</button>}
        {!animating && phase === "cleared" && <PlayClearPanel deaths={notebook.deaths} penaltyDeaths={notebook.penaltyDeaths} best={best}
          onShare={() => { setNotice(""); setPopup("share"); }} onNew={() => setPopup("new")}>
          {stage.id === 10 ? <button className="secondary" onClick={() => setPopup("ending")}>편지를 펼치기</button> : null}
          <button className="secondary" onClick={onRoadmap}>여정 지도로 →</button>
        </PlayClearPanel>}
        {notice && !failedSave && <p className="helper" role="status">{notice}</p>}
        <PlayDeathScore deaths={shownDeaths} penaltyDeaths={notebook.penaltyDeaths} best={best} />
        {!animating && run.clearedSegments.includes(stage.story.afterSegment) && <aside className="campaign-story">
          <button className="subtle" onClick={() => setShowStory(!showStory)}>남겨진 이야기 살펴보기</button>
          {showStory && <p>{stage.story.text}</p>}
        </aside>}
      </section>
      <MemoryNotebook entries={[...notebook.instructions].reverse().map(({ id, text, body }) => ({ id, text, actionLabel: programLabel(body) }))}
        erasers={notebook.erasers} activeId={activeId} animating={animating} reviving={reviving}
        canDelete={resting && !locked && phase === "failed"} canReorder={resting && !locked} busy={locked} reducedMotion={settings.reducedMotion}
        onDelete={deleteNote}
        onMove={(id, direction) => changeNotebook((current) => moveStageProgram(current, id, direction))}
        onPlace={(id, target, position) => changeNotebook((current) => placeStageProgram(current, id, target, position))} />
    </PlayLayout>
    <PlayFooter onRestart={onNewChallenge ? () => setPopup("new") : undefined} disabled={locked} />
    {showChronicle && <CampaignChronicle run={run} stage={stage} settings={settings} onClose={() => setShowChronicle(false)} />}
    <CampaignDialogs popup={popup} run={run} title={stage.title} settings={settings} notice={notice} onNotice={setNotice}
      restartDisabled={saving || command.pending || !onNewChallenge}
      onOpen={setPopup} onClose={() => setPopup(null)} onSettingsChange={(next) => onSettingsChange?.(next)}
      onRestart={() => { cancelCommand(); onNewChallenge?.(); }} onRoadmap={onRoadmap} />
  </div>;
}
