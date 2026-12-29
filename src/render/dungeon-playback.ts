import { OBSERVATIONS } from "../game/content";
import type { ExecutionEvent, Observation, Phase } from "../game/types";
import { eventDuration, eventHeroFrame, idleHeroFrame, reviveHeroFrame, soundCuesBetween, type HeroFrame, type SoundCue } from "./animation";
import { advancePlaybackTimeline, type PlaybackTimeline } from "./playback-timeline";
import { VIEW_WIDTH } from "./dungeon-backdrop";

interface Timed {
  elapsed: number;
  duration: number;
  next: ExecutionEvent;
}

type Motion =
  | { kind: "idle" }
  | ({ kind: "event"; id: string } & PlaybackTimeline)
  /** Walks out of the previous scene and into the next one. */
  | ({ kind: "transition"; from: HeroFrame; fromObservation: Observation } & Timed)
  /** Is reborn at the entrance before the next event. */
  | ({ kind: "revive"; cuePlayed: boolean } & Timed);

export interface DungeonPlaybackInput {
  observation: Observation;
  event: ExecutionEvent | null;
  phase: Phase;
  reducedMotion: boolean;
  onPlaybackEnd: () => void;
  onSound?: (cue: SoundCue) => void;
  onSceneModeChange?: (mode: "entrance" | "action") => void;
}

interface DungeonFrame {
  hero: HeroFrame;
  observation: Observation;
  /** Darkness laid over the scene while the hero moves between rooms. */
  shade: number;
}

const isFatal = (event: ExecutionEvent) => event.outcome === "death" || event.outcome === "blocked";

/** Decides what Chapter 1 shows between two judgments, and where the hero is in it. */
export class DungeonPlayback {
  private motion: Motion = { kind: "idle" };
  private hero: HeroFrame | null = null;
  private presented: ExecutionEvent | null = null;

  /** Called when the run changes. A new event starts with a rebirth or a walk from the previous one. */
  update({ event, phase, reducedMotion, onSceneModeChange }: DungeonPlaybackInput): void {
    if (event && event.id !== this.presented?.id) {
      const previous = this.presented;
      this.presented = event;
      if (previous && this.hero && isFatal(previous)) {
        onSceneModeChange?.("entrance");
        this.motion = { kind: "revive", elapsed: 0, duration: reducedMotion ? 1050 : 1650, next: event, cuePlayed: false };
      } else if (previous && this.hero) {
        onSceneModeChange?.("action");
        this.motion = {
          kind: "transition",
          elapsed: 0,
          duration: reducedMotion ? 140 : 280,
          from: this.hero,
          fromObservation: OBSERVATIONS[previous.observation],
          next: event,
        };
      } else {
        onSceneModeChange?.("action");
        this.hero = null;
        this.play(event);
      }
    } else if (phase === "title" || (phase === "ready" && this.motion.kind !== "revive")) {
      this.motion = { kind: "idle" };
      this.hero = null;
      if (!event) this.presented = null;
    }
  }

  /** Moves the clock and returns the frame to draw. `deltaMs` is zero while paused. */
  advance(input: DungeonPlaybackInput, deltaMs: number, sceneTime: number): DungeonFrame {
    const frame = this.frame(input, deltaMs, sceneTime);
    this.hero = frame.hero;
    return frame;
  }

  private play(event: ExecutionEvent): void {
    this.motion = { kind: "event", id: event.id, elapsed: 0, duration: eventDuration(event), ended: false, cueProgress: 0 };
  }

  private frame(input: DungeonPlaybackInput, deltaMs: number, sceneTime: number): DungeonFrame {
    const { motion } = this;
    if (motion.kind === "event" && input.event?.id === motion.id) return eventFrame(motion, input, input.event, deltaMs);
    if (motion.kind === "idle" || motion.kind === "event") return { hero: idleHeroFrame(sceneTime), observation: input.observation, shade: 0 };

    motion.elapsed += deltaMs;
    const progress = Math.min(1, motion.elapsed / motion.duration);
    if (progress >= 1) this.play(motion.next);
    if (motion.kind === "transition") return transitionFrame(motion, progress, sceneTime);

    if (deltaMs > 0 && !motion.cuePlayed) {
      motion.cuePlayed = true;
      input.onSound?.("revive");
    }
    if (progress >= 1) queueMicrotask(() => input.onSceneModeChange?.("action"));
    // Retry is a true return to the entrance: the fatal hazard disappears
    // before Moru is summoned, so no corpse or ghost travels across it.
    return { hero: reviveHeroFrame(progress), observation: OBSERVATIONS.clear, shade: 0 };
  }
}

function eventFrame(timeline: PlaybackTimeline, input: DungeonPlaybackInput, event: ExecutionEvent, deltaMs: number): DungeonFrame {
  const cleared = input.phase === "cleared";
  const progress = advancePlaybackTimeline(timeline, {
    deltaMs,
    cuesBetween: (from, to) => soundCuesBetween(event, from, to, cleared),
    onCue: input.onSound,
    onEnd: input.onPlaybackEnd,
  });
  return { hero: eventHeroFrame(event, progress, cleared), observation: OBSERVATIONS[event.observation], shade: 0 };
}

function transitionFrame(motion: Extract<Motion, { kind: "transition" }>, progress: number, sceneTime: number): DungeonFrame {
  const shade = 1 - Math.abs(progress * 2 - 1);
  if (progress < 0.5) {
    const part = progress * 2;
    const { from } = motion;
    return {
      hero: { ...from, x: from.x + (VIEW_WIDTH + 55 - from.x) * part, opacity: 1 - part * 0.7, pose: "walk", phase: part * 2 },
      observation: motion.fromObservation,
      shade,
    };
  }
  const part = (progress - 0.5) * 2;
  return {
    hero: { ...idleHeroFrame(sceneTime), x: -45 + 197 * part, opacity: 0.3 + part * 0.7, pose: "walk", phase: part * 2 },
    observation: OBSERVATIONS[motion.next.observation],
    shade,
  };
}
