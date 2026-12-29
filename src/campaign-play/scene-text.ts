import type { StagePresentation, StageRun } from "../campaign/run";
import type { ProgramNode, Verb } from "../campaign/types";
import { isAbandonPresentation } from "../render/animation";

const VERB_LABELS: Record<Verb, string> = {
  move: "걷기", jump: "뛰기", duck: "숙이기", take: "집기", place: "놓기", push: "밀기", pull: "당기기",
  turn: "돌리기", open: "열기", close: "닫기", hold: "붙잡기", release: "놓아주기", tie: "묶기", untie: "풀기",
  pour: "붓기", board: "타기", dismount: "내리기", climb: "오르기", observe: "살펴보기", remember: "기억하기",
};

export function programLabel(node: ProgramNode): string {
  if (node.kind === "action") return VERB_LABELS[node.verb];
  if (node.kind === "wait") return "기다리기";
  if (node.kind === "sequence") return node.children.map(programLabel).join(" → ");
  if (node.kind === "parallel") return "함께 움직이기";
  return "상황을 보고 행동하기";
}

/** The memo line being acted out, if the shown record came from one. */
export function activeInstructionId(shown: StagePresentation | null): string | null | undefined {
  if (!shown || isAbandonPresentation(shown)) return undefined;
  return shown.events.find((event) => event.instructionId)?.instructionId;
}

/** `presentation` is playing now; `settled` is the record the hero stopped on. */
export function captionText(run: StageRun, presentation: StagePresentation | null, settled: StagePresentation | null) {
  const shown = presentation ?? settled;
  const abandoned = shown !== null && isAbandonPresentation(shown);
  const reviving = presentation?.outcome === "revive";
  const activeId = activeInstructionId(shown);
  const blocked = run.phase === "blocked";

  function kicker(): string {
    if (reviving) return "다시, 던전 입구에서";
    if (!presentation) return "방금 무슨 일이 있었냐면…";
    if (abandoned) return "다시 준비하기";
    if (activeId) return "기억한 말";
    return blocked ? "지시를 기다리는 중" : "주변의 변화";
  }
  function memory(): string {
    if (abandoned) return "입구에서 다시 준비할게.";
    if (reviving) return "몸은 다시 태어나도, 메모는 꼭 챙겨 갈게.";
    if (activeId) return `“${run.notebook.instructions.find((note) => note.id === activeId)?.text ?? "남겨 둔 지시"}”`;
    return blocked ? "지금 할 행동을 알려주세요." : "주변이 움직이고 있어요.";
  }
  function action(): string | null {
    if (abandoned) return "남긴 메모를 챙기고 있어요";
    if (reviving) return "처음부터 다시 걸어가요";
    if (!presentation) return run.statusReason;
    const verb = presentation.events.find((event) => event.verb)?.verb;
    return verb ? VERB_LABELS[verb] : "상황을 지켜보기";
  }
  return { kicker: kicker(), memory: memory(), action: action() };
}

export function footerStatus(run: StageRun, { pending, resting }: { pending: boolean; resting: boolean }): string {
  if (pending) return "용사가 한 줄을 읽고 있어요";
  if (resting) return "잠시 쉬어가는 중";
  if (run.presentation?.repeated) return "기억하는 길 · 3배속";
  if (run.phase === "failed") return "넘어진 자리에도 기억은 남아";
  if (run.phase === "cleared") return "던전 탈출 성공 · 모든 한 줄의 기억";
  return "천천히, 한 걸음씩";
}

export function shareText(run: StageRun, title: string, includeNotes: boolean): string {
  const { deaths, penaltyDeaths, instructions } = run.notebook;
  return [
    `죽을 때마다 한 줄 · ${title}`,
    `${deaths + penaltyDeaths}데스의 기억`,
    includeNotes ? [...instructions].reverse().map((note, index) => `${index + 1}. ${note.text}`).join("\n") : "",
    typeof window === "undefined" ? "" : `${window.location.origin}${window.location.pathname}`,
  ].filter(Boolean).join("\n\n");
}
