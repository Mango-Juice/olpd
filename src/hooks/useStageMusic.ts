import { useEffect } from "react";
import { setMusicPlayback } from "../game/music";
import type { MusicIntensity } from "../game/music-config";

/** Stops only when `playing` ends or the stage closes, so moving between scenes never restarts the theme. */
export function useStageMusic(stageId: string, playing: boolean, intensity: MusicIntensity) {
  useEffect(() => setMusicPlayback({ stageId, playing, intensity }), [stageId, playing, intensity]);
  useEffect(() => () => setMusicPlayback({ stageId, playing: false }), [stageId]);
}
