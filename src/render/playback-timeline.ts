export interface PlaybackTimeline {
  elapsed: number;
  duration: number;
  cueProgress: number;
  ended: boolean;
}

interface AdvanceTimelineOptions<TCue> {
  deltaMs: number;
  cuesBetween?: (from: number, to: number) => readonly TCue[];
  onCue?: (cue: TCue) => void;
  onEnd?: () => void;
}

/** Advances one persisted presentation and dispatches cues/completion once. */
export function advancePlaybackTimeline<TCue>(
  timeline: PlaybackTimeline,
  options: AdvanceTimelineOptions<TCue>,
): number {
  if (!timeline.ended && options.deltaMs > 0) timeline.elapsed += options.deltaMs;
  const progress = Math.min(1, timeline.elapsed / Math.max(1, timeline.duration));
  if (progress > timeline.cueProgress) {
    for (const cue of options.cuesBetween?.(timeline.cueProgress, progress) ?? []) {
      options.onCue?.(cue);
    }
    timeline.cueProgress = progress;
  }
  if (progress >= 1 && !timeline.ended) {
    timeline.ended = true;
    queueMicrotask(() => options.onEnd?.());
  }
  return progress;
}
