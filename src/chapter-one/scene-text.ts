import { ACTION_LABELS, OBSERVATIONS } from "../game/content";
import type { RunState } from "../game/types";

interface Scene {
  state: RunState;
  animating: boolean;
  /** The hero is being reborn at the entrance rather than acting. */
  atEntrance: boolean;
}

/** Events saved before every step needed an instruction carry no text. */
export const instructionText = (text: string | null | undefined) => text ?? "이전 버전의 자동 전진";

const abandoned = ({ phase, lastEvent }: RunState) => phase === "dead" && (!lastEvent || lastEvent.outcome === "safe");
const waiting = ({ phase, lastEvent }: RunState) => phase === "blocked" && lastEvent?.outcome !== "blocked";

/** No line applied here, so nothing was played: the hero just stands, or was revived from standing. */
export const stoppedWithoutInstruction = ({ state }: Scene) => waiting(state) || abandoned(state);

export function captionText({ state, animating, atEntrance }: Scene) {
  if (abandoned(state)) return {
    kicker: "멈춘 자리에서 부활했어요",
    memory: "이곳에 맞는 지침이 없었어요.",
    action: "새 지침을 쓰고 입구에서 다시 출발할 수 있어요.",
  };
  if (waiting(state)) return {
    kicker: "여기서 멈췄어요",
    memory: "이곳에 맞는 지침이 없었어요.",
    action: "용사는 이동하지 않았어요. 포기하고 부활하면 다음 지침을 쓸 수 있어요.",
  };
  if (atEntrance) return {
    kicker: "다시, 던전 입구에서",
    memory: "몸은 다시 태어나도, 메모는 꼭 챙겨 갈게.",
    action: "처음부터 다시 걸어가요",
  };
  // A caption is only shown for a played event once the two stops above are ruled out.
  const event = state.lastEvent!;
  return {
    kicker: animating ? `기억한 말 · ${OBSERVATIONS[event.observation].label}` : "방금 무슨 일이 있었냐면…",
    memory: `“${instructionText(event.instructionText)}”`,
    action: animating ? ACTION_LABELS[event.action] : event.reason,
  };
}

export function footerStatus({ state, animating }: Scene, { started, pending, resting }: { started: boolean; pending: boolean; resting: boolean }): string {
  if (!started) return "한 줄에서 시작되는 모험";
  if (pending) return "용사가 한 줄을 읽고 있어요";
  if (resting) return "잠시 쉬어가는 중";
  if (animating) return state.lastEvent?.repeated ? "기억하는 길 · 3배속" : "천천히, 한 걸음씩";
  if (abandoned(state)) return "새 지침을 쓸 수 있어요";
  if (state.phase === "dead") return "넘어진 자리에도 기억은 남아";
  if (waiting(state)) return "맞는 지침을 기다리는 중";
  if (state.phase === "cleared") return "던전 탈출 성공 · 모든 한 줄의 기억";
  return "천천히, 한 걸음씩";
}
