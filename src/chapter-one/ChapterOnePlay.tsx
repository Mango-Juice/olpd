import { useEffect, useRef, useState } from "react";
import { DungeonCanvas } from "../components/DungeonCanvas";
import { MemoryNotebook } from "../components/MemoryNotebook";
import { PlayHeader, PlayHints, PlayIntro, PlayLayout, PlayStageProgress, PlayUtilityActions } from "../components/PlayChrome";
import { PlayCommandComposer } from "../components/PlayCommandComposer";
import { PlayContactHint } from "../components/PlayContactHint";
import { PlayRestartDialog, PlaySettingsDialog } from "../components/PlayDialogs";
import { PlayFooter } from "../components/PlayFooter";
import {
  PlayClearPanel,
  PlayDeathScore,
  PlayLaunchControls,
  PlaySceneCaption,
  PlaySceneFooter,
  PlaySceneHeading,
  PlaySessionControls,
} from "../components/PlaySessionControls";
import { StoryPrologue } from "../components/StoryPrologue";
import { playSound, setAudioMuted, unlockAudio } from "../game/audio";
import { roomsForRun } from "../game/chapter-layout";
import { ACTION_LABELS, CONFIG, OBSERVATIONS } from "../game/content";
import {
  abandon,
  addInstruction,
  currentObservation,
  deleteInstruction,
  finishRetiredChapterTail,
  moveInstruction,
  newChapterRun,
  placeInstruction,
} from "../game/core";
import { chapterOneContactHint, chapterOneHints, chapterOneLearningHint } from "../game/hints/chapter-one";
import { MEMORY_DUNGEON_STAGE_ID } from "../game/music-config";
import type { Interpretation, RunState } from "../game/types";
import { useMobileKeyboardLayout } from "../hooks/useMobileKeyboardLayout";
import { usePlayCommand } from "../hooks/usePlayCommand";
import { useStageMusic } from "../hooks/useStageMusic";
import { EventHistoryDialog, ShareDialog, StorageDialog } from "./ChapterOneDialogs";
import { interpretChapterLine } from "./interpret";
import { captionText, footerStatus, stoppedWithoutInstruction } from "./scene-text";
import { useChapterOnePlayback } from "./useChapterOnePlayback";
import { useChapterOneSave, type ChapterOneBridge } from "./useChapterOneSave";

type Popup = "settings" | "new" | "share" | "storage" | "history";

/** Chapter 1: the prologue, then six rooms sharing one notebook. */
export function ChapterOnePlay({ bridge }: { bridge: ChapterOneBridge }) {
  const save = useChapterOneSave(bridge);
  const { resumed, state, stateRef, settings, settingsRef, best, storageError, conflict, conflictRef, commit } = save;
  const playback = useChapterOnePlayback(save, bridge);
  const { started, paused, hidden, animating, atEntrance, awaitingNext } = playback;
  const [showStory, setShowStory] = useState(!resumed || bridge.startWithStory === true);
  const [fromSharedLink, setFromSharedLink] = useState(() => new URLSearchParams(location.search).get("challenge") === "new");
  const [popup, setPopup] = useState<Popup | null>(null);
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [shareNotes, setShareNotes] = useState(false);
  const keyboardOpen = useMobileKeyboardLayout(draft.length > 0);
  const busy = useRef(false);

  useEffect(() => setAudioMuted(settings.muted), [settings.muted]);
  const musicPlaying = started && state.phase !== "cleared" && !paused && !popup && !hidden && !conflict;
  useStageMusic(MEMORY_DUNGEON_STAGE_ID, musicPlaying, state.room >= roomsForRun(state).length - 1 ? "climax" : "main");

  /**
   * Runs one button action at a time; a second click while it is being saved does nothing.
   * Starting the game and submitting a line do not pass through here.
   */
  const exclusively = async (action: () => Promise<boolean | void>) => {
    if (busy.current || conflictRef.current) return false;
    busy.current = true;
    try {
      return (await action()) === true;
    } finally {
      busy.current = false;
    }
  };

  const depart = async () => {
    const departed = await playback.depart();
    if (departed) setNotice("");
    return departed;
  };

  const command = usePlayCommand<Interpretation>({
    contextKey: `${state.id}:${state.phase}:${state.room}:${state.deaths}:${state.instructions.length}`,
    maxLength: CONFIG.maxInstructionLength,
    timeoutMs: CONFIG.requestTimeoutMs,
    blocked: !state.canWrite || conflict,
    interpret: interpretChapterLine,
    execute: async (value, text) => {
      if (!(await commit(addInstruction(stateRef.current, text, value)))) return false;
      playSound("write", settingsRef.current.muted);
      setDraft("");
      await depart();
      return true;
    },
    onStart: unlockAudio,
  });
  const { cancel: cancelCommand } = command;
  useEffect(() => {
    if (conflict) cancelCommand();
  }, [cancelCommand, conflict]);

  const cancelInterpretation = () => {
    command.cancel();
    command.clearError();
  };

  const begin = async () => {
    unlockAudio();
    if (fromSharedLink) {
      const url = new URL(location.href);
      url.searchParams.delete("challenge");
      history.replaceState(null, "", url);
      setFromSharedLink(false);
      if (resumed) {
        bridge.onRoadmap();
        return;
      }
    }
    const completedTail = finishRetiredChapterTail(stateRef.current);
    if (completedTail !== stateRef.current && !(await commit(completedTail))) return;
    if (!resumed && !(await commit(stateRef.current))) return;
    setShowStory(false);
    await playback.enter();
  };

  const launch = () => exclusively(async () => {
    if (command.pending) return;
    unlockAudio();
    if (await depart()) {
      cancelInterpretation();
      setDraft("");
    }
  });

  const erase = (id: string) => exclusively(async () => {
    const previous = stateRef.current;
    const next = deleteInstruction(previous, id);
    if (!(await commit(next))) return false;
    setNotice(previous.erasers === 0 && next.penaltyDeaths > previous.penaltyDeaths
      ? "여러 번 부활한 끝에, 한 줄의 기억이 사라졌어요."
      : "한 줄을 지웠어요. 빈자리에서도 다시 시작할 수 있어요.");
    playSound("erase", settings.muted);
    return true;
  });

  const reorder = (change: (current: RunState) => RunState) => exclusively(async () => {
    const next = change(stateRef.current);
    return canReorder && next !== stateRef.current && (await commit(next));
  });

  const startOver = () => exclusively(async () => {
    if (!(await commit({ ...newChapterRun(), revision: stateRef.current.revision + 1 }))) return;
    cancelInterpretation();
    setDraft("");
    setNotice("");
    playback.leave();
    setShowStory(true);
    setPopup(null);
  });

  const changeSettings = (next: typeof settings) => void exclusively(() => save.changeSettings(next));

  const { phase } = state;
  const rooms = roomsForRun(state);
  const observation = currentObservation(state);
  const event = state.lastEvent;
  const scene = { state, animating, atEntrance };
  const stopped = stoppedWithoutInstruction(scene);
  const reachedRoom = animating && event ? event.room : state.room;
  const displayedRoom = Math.min(reachedRoom, rooms.length - 1);
  const room = rooms[displayedRoom];
  const contactHint = started && !animating ? chapterOneContactHint(state) : null;
  const learningHint = started ? chapterOneLearningHint(state, displayedRoom) : null;
  const resting = started && !animating && (phase === "ready" || phase === "dead");
  const canReorder = resting && !command.pending && !conflict;
  const shownEvents = animating && !awaitingNext ? state.events.slice(0, -1) : state.events;
  const besideSidePath = OBSERVATIONS[event?.observation ?? observation.id].sidePath && !atEntrance;

  return (
    <div className={`shell ${keyboardOpen ? "keyboard-open" : ""}`} onPointerDown={() => unlockAudio()}>
      <PlayHeader
        actions={
          <>
            <button
              className="subtle"
              onClick={() => {
                cancelInterpretation();
                bridge.onRoadmap();
              }}
            >
              여정 지도
            </button>
            <PlayUtilityActions
              muted={settings.muted}
              onToggleSound={() => {
                unlockAudio();
                changeSettings({ ...settings, muted: !settings.muted });
              }}
              onSettings={() => setPopup("settings")}
            />
          </>
        }
      />
      <PlayIntro />
      {conflict && (
        <div className="banner" role="alert">
          다른 탭에서 기록이 바뀌어 이 탭을 멈췄어요. 최신 기록을 불러오면
          이어갈 수 있어요.{" "}
          <button className="secondary" onClick={() => location.reload()}>
            최신 기록 불러오기
          </button>
        </div>
      )}
      {storageError && (
        <div className="banner" role="alert">
          {storageError}{" "}
          <button className="secondary" onClick={() => setPopup("storage")}>
            기록 복구
          </button>
        </div>
      )}
      {showStory && !started ? (
        <StoryPrologue onRead={() => void begin()} onSkip={() => void begin()} disabled={conflict} />
      ) : (
        <PlayLayout>
          <section className="game-panel" aria-label="던전 플레이">
            <div className={`scene-frame ${besideSidePath ? "has-side-path" : ""}`}>
              <PlaySceneHeading eyebrow={`첫 번째 여정 · STAGE 1-${displayedRoom + 1}`} title={room.name}>
                <span className="chapter-number">{displayedRoom + 1} / {rooms.length}</span>
              </PlaySceneHeading>
              <div className="canvas-holder">
                <DungeonCanvas
                  key={stopped ? "waiting-for-instruction" : "playing-instruction"}
                  observation={observation}
                  event={started && !stopped ? event : null}
                  phase={started ? phase : "title"}
                  paused={paused || hidden || conflict || !!popup}
                  reducedMotion={settings.reducedMotion}
                  onPlaybackEnd={playback.onPlaybackEnd}
                  onSceneModeChange={(mode) => playback.setAtEntrance(mode === "entrance")}
                  onSound={(cue) => playSound(cue, settingsRef.current.muted)}
                  roomName={room.name}
                />
              </div>
              {started && (stopped || (event && (animating || phase === "dead" || phase === "blocked"))) && (
                <PlaySceneCaption returning={atEntrance} accident={!animating && phase === "dead" && !stopped} animating={animating} {...captionText(scene)}>
                  <PlayContactHint text={contactHint?.text ?? null} className={contactHint?.key === "combined-hazards" ? "route-hint" : undefined} />
                </PlaySceneCaption>
              )}
              {!started && (
                <div className="title-start">
                  <button className="primary" onClick={begin} disabled={conflict}>
                    {!resumed ? "첫 번째 한 줄 남기기" : fromSharedLink ? "새 모험 시작" : "모험 이어하기"}{" "}
                    <span>→</span>
                  </button>
                  {resumed && (
                    <button className="secondary" onClick={() => setPopup("new")}>
                      새 도전
                    </button>
                  )}
                </div>
              )}
              <PlaySceneFooter
                status={footerStatus(scene, { started, pending: command.pending, resting: paused || hidden })}
                playing={started && (animating || phase === "running")}
                paused={paused}
                onTogglePause={playback.togglePause}
              />
            </div>
            {started ? (
              <PlaySessionControls
                sceneByScene={playback.sceneByScene}
                onSceneByScene={playback.changeSceneByScene}
                awaitingNext={awaitingNext}
                onNext={playback.showNextScene}
                hasHistory={shownEvents.length > 0}
                onHistory={() => {
                  setPopup("history");
                  playback.setPaused(true);
                }}
              />
            ) : <FirstGuide />}
            <PlayStageProgress
              chapter={1}
              stages={rooms.map((item, index) => ({ id: `main:${index}`, title: item.name }))}
              currentId={`main:${displayedRoom}`}
              completedIds={rooms.slice(0, !animating && phase === "cleared" ? rooms.length : reachedRoom).map((_, index) => `main:${index}`)}
            />
            {learningHint && <p className="chapter-learning-hint" role="note">{learningHint}</p>}
            {resting && state.canWrite && (
              <>
                <PlayCommandComposer
                  id="instruction"
                  value={draft}
                  onChange={(value) => {
                    setDraft(value);
                    command.clearError();
                  }}
                  onSubmit={command.submit}
                  onCancel={command.cancel}
                  pending={command.pending}
                  error={command.error}
                  disabled={conflict}
                  maxLength={CONFIG.maxInstructionLength}
                  label="이번 생에서 남길 한 줄"
                  placeholder={state.instructions.length === 0 ? "앞으로 전진해" : "이럴 때는, 이렇게 해줘…"}
                />
                <PlayHints hints={chapterOneHints(room, observation)} resetKey={`${displayedRoom}:${observation.id}`} />
              </>
            )}
            {resting && (state.instructions.length > 0 || state.deaths > 0) && (
              <PlayLaunchControls dead={phase === "dead"} canWrite={state.canWrite} disabled={command.pending || conflict} onLaunch={launch} />
            )}
            {started && !animating && phase === "blocked" && (
              <button className="primary wide" onClick={() => void commit(abandon(stateRef.current))} disabled={conflict}>
                부활하고 · +1데스
              </button>
            )}
            {started && !animating && phase === "cleared" && (
              <PlayClearPanel
                deaths={state.deaths}
                penaltyDeaths={state.penaltyDeaths}
                best={best}
                onShare={() => {
                  setNotice("");
                  setPopup("share");
                }}
                onNew={() => setPopup("new")}
              />
            )}
            {notice && <p className="helper" role="status">{notice}</p>}
            <PlayDeathScore
              deaths={state.deaths - (animating && event?.outcome === "death" ? 1 : 0)}
              penaltyDeaths={state.penaltyDeaths}
              best={best}
            />
          </section>
          <MemoryNotebook
            entries={[...state.instructions].reverse().map((item) => ({
              id: item.id,
              text: item.text,
              actionLabel: ACTION_LABELS[item.interpretation.action],
            }))}
            erasers={state.erasers}
            eraserCapacity={CONFIG.initialErasers}
            deletionPenalty={CONFIG.deletionPenalty}
            activeId={started ? event?.instructionId : undefined}
            animating={animating}
            reviving={atEntrance}
            canDelete={canReorder && phase === "dead"}
            canReorder={canReorder}
            reducedMotion={settings.reducedMotion}
            onDelete={erase}
            onMove={(id, direction) => reorder((current) => moveInstruction(current, id, direction))}
            onPlace={(id, targetId, position) => reorder((current) => placeInstruction(current, id, targetId, position))}
          />
        </PlayLayout>
      )}
      <PlayFooter onRestart={() => setPopup("new")} disabled={command.pending || conflict} />
      {popup === "history" && <EventHistoryDialog events={shownEvents} onClose={() => setPopup(null)} />}
      {popup === "settings" && (
        <PlaySettingsDialog
          settings={settings}
          onChange={changeSettings}
          onExport={save.download}
          onNew={() => setPopup("new")}
          onClose={() => setPopup(null)}
        />
      )}
      {popup === "new" && (
        <PlayRestartDialog firstChapter onRestart={() => void startOver()} disabled={command.pending || conflict} onClose={() => setPopup(null)} />
      )}
      {popup === "storage" && (
        <StorageDialog
          problem={storageError}
          onExport={save.download}
          onRetry={async () => {
            if (!(await commit(stateRef.current))) return;
            setPopup(null);
            if (stateRef.current.phase === "running") await playback.playNext();
          }}
          onRoadmap={bridge.onRoadmap}
          onClose={() => setPopup(null)}
        />
      )}
      {popup === "share" && (
        <ShareDialog state={state} includeNotes={shareNotes} onIncludeNotes={setShareNotes} notice={notice} onNotice={setNotice} onClose={() => setPopup(null)} />
      )}
    </div>
  );
}

const FIRST_GUIDE = [
  ["용사에게 한 줄을 써요.", "용사는 네 말을 그대로 믿어요."],
  ["넘어지면 한 줄을 더.", "몸은 부활해도 기억은 남아요."],
  ["쌓인 기억으로 문 너머까지.", "함께 배우며 던전을 탈출해요."],
];

function FirstGuide() {
  return (
    <ol className="first-guide">
      {FIRST_GUIDE.map(([step, reason], index) => (
        <li key={step}>
          <b>{`0${index + 1}`}</b>
          <span>
            {step}
            <small>{reason}</small>
          </span>
        </li>
      ))}
    </ol>
  );
}
