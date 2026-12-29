import type { ReactNode } from "react";
import { DungeonCanvas } from "../components/DungeonCanvas";
import { PlayContactHint } from "../components/PlayContactHint";
import { PlaySceneCaption, PlaySceneFooter, PlaySceneHeading } from "../components/PlaySessionControls";
import { roomsForRun } from "../game/chapter-layout";
import { OBSERVATIONS } from "../game/content";
import { currentObservation } from "../game/core";
import { chapterOneContactHint } from "../game/hints/chapter-one";
import type { RunState } from "../game/types";
import type { DungeonPlaybackInput } from "../render/dungeon-playback";
import { captionText, footerStatus, stoppedWithoutInstruction } from "./scene-text";
import type { useChapterOnePlayback } from "./useChapterOnePlayback";

/** The dungeon canvas with the room's name above it, what just happened on it, and the playback bar below. */
export function ChapterOneScene({ state, playback, displayedRoom, covered, reducedMotion, pending, onSound, children }: {
  state: RunState;
  playback: ReturnType<typeof useChapterOnePlayback>;
  displayedRoom: number;
  /** A dialog lies over the scene, so its animation waits. */
  covered: boolean;
  reducedMotion: boolean;
  pending: boolean;
  onSound: DungeonPlaybackInput["onSound"];
  children: ReactNode;
}) {
  const { started, paused, hidden, animating, atEntrance } = playback;
  const { phase, lastEvent: event } = state;
  const rooms = roomsForRun(state);
  const room = rooms[displayedRoom];
  const observation = currentObservation(state);
  const scene = { state, animating, atEntrance };
  const stopped = stoppedWithoutInstruction(scene);
  const contactHint = started && !animating ? chapterOneContactHint(state) : null;
  const besideSidePath = OBSERVATIONS[event?.observation ?? observation.id].sidePath && !atEntrance;

  return (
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
          paused={paused || hidden || covered}
          reducedMotion={reducedMotion}
          onPlaybackEnd={playback.onPlaybackEnd}
          onSceneModeChange={(mode) => playback.setAtEntrance(mode === "entrance")}
          onSound={onSound}
          roomName={room.name}
        />
      </div>
      {started && (stopped || (event && (animating || phase === "dead" || phase === "blocked"))) && (
        <PlaySceneCaption returning={atEntrance} accident={!animating && phase === "dead" && !stopped} animating={animating} {...captionText(scene)}>
          <PlayContactHint text={contactHint?.text ?? null} className={contactHint?.key === "combined-hazards" ? "route-hint" : undefined} />
        </PlaySceneCaption>
      )}
      {children}
      <PlaySceneFooter
        status={footerStatus(scene, { started, pending, resting: paused || hidden })}
        playing={started && (animating || phase === "running")}
        paused={paused}
        onTogglePause={playback.togglePause}
      />
    </div>
  );
}
