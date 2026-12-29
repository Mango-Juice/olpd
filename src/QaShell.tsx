import { useRef, useState } from "react";
import { ChapterOnePlay } from "./chapter-one/ChapterOnePlay";
import { StageRoadmap } from "./components/StageRoadmap";
import type { CampaignState } from "./campaign/progress";
import { CampaignPlay } from "./campaign-play/CampaignPlay";
import { campaignInterpreter } from "./campaign-play/interpret";
import { STAGES } from "./campaign/catalog";
import { campaignAuthority, type CampaignStoredRun } from "./campaign/authority";
import { resolveStage } from "./campaign/registry";
import { createCampaignRun, createStageRun, type StageRun } from "./campaign/run";
import { parseStageRun } from "./campaign/run-validation";
import { isRetiredChapterOne } from "./campaign/retired-runs";
import { newChapterRun } from "./game/core";
import { makeSave } from "./game/storage";
import type { Settings } from "./game/types";
import { isRecord } from "./game/values";
import type { StageId } from "./campaign/types";
import "./QaShell.css";

// Keep the previous sandbox untouched; redesigned scenes have independent records.
const KEY = "one-line-per-death:qa:spatial-v1";
const authority = campaignAuthority(resolveStage);
const interpret = campaignInterpreter("/api/qa/campaign-interpret", "해석 결과를 읽지 못했어요.");
const initialSettings: Settings = { muted: true, reducedMotion: true };

interface Slot { label: string; run: CampaignStoredRun }

/**
 * QA may start at an individual scene. Its save is deliberately separate
 * from the campaign authority, whose respawn point must be the entrance.
 */
function parseSceneRun(value: unknown): CampaignStoredRun | null {
  const run = isRecord(value) && value.kind === "world" ? parseStageRun(value.run) : null;
  const stage = run && resolveStage(run.stageId);
  if (!run || !stage || run.contentRevision !== stage.contentRevision) return null;
  const known = [run.world.segmentId, run.checkpoint.segmentId]
    .every((id) => stage.segments.some((segment) => segment.id === id));
  return known ? { kind: "world", run } : null;
}

/** Slots 0 and 1 are the prologue and the first chapter; the others are named after their stage. */
function parseSlot(id: string, value: unknown): Slot | null {
  if (!isRecord(value) || typeof value.label !== "string") return null;
  const run = authority.parse(value.run) ?? parseSceneRun(value.run);
  if (!run) return null;
  const belongs = run.kind === "world"
    ? String(run.run.stageId) === id
    : (id === "0" || id === "1") && !isRetiredChapterOne(run.save.state);
  return belongs ? { label: value.label, run } : null;
}

function loadSlots(): Record<string, Slot> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (!isRecord(stored)) return {};
    return Object.fromEntries(Object.entries(stored).flatMap(([id, value]) => {
      const slot = parseSlot(id, value);
      return slot ? [[id, slot]] : [];
    }));
  } catch {
    return {};
  }
}

function SegmentPicker({ run, onPick }: { run: StageRun; onPick: (segmentId: string) => void }) {
  return <label className="qa-segment-picker">스테이지 바로 확인 <select aria-label="QA 스테이지 선택" value={run.world.segmentId} onChange={(event) => onPick(event.target.value)}>
    {resolveStage(run.stageId)!.segments.map((segment, index) =>
      <option key={segment.id} value={segment.id}>{run.stageId}-{index + 1} · {segment.title}</option>)}
  </select></label>;
}

/** Separate sandbox: no production progress, migration, archive, or completion writes. */
export default function QaShell() {
  const [settings, setSettings] = useState(initialSettings);
  const [slots, setSlots] = useState(loadSlots);
  const slotsRef = useRef(slots);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState("");
  const current = selected === null ? null : slots[selected];

  function persist(id: string, slot: Slot): boolean {
    try {
      const next = { ...slotsRef.current, [id]: slot };
      localStorage.setItem(KEY, JSON.stringify(next));
      slotsRef.current = next;
      setSlots(next);
      setError("");
      return true;
    } catch {
      setError("QA 기록을 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요.");
      return false;
    }
  }
  function newSlot(id: number): Slot | null {
    if (id < 2) {
      const save = makeSave(newChapterRun(), { writer: "local-qa", settings, tutorialCompleted: id === 1 });
      return { label: id === 0 ? "프롤로그" : "1장 · 기억의 던전", run: { kind: "legacy", save } };
    }
    const stage = resolveStage(id as StageId);
    return stage && { label: `${id}장 · ${stage.title}`, run: { kind: "world", run: createCampaignRun(crypto.randomUUID(), stage) } };
  }
  function open(id: number, fresh: boolean) {
    const key = String(id);
    if (fresh || !slots[key]) {
      const slot = newSlot(id);
      if (!slot || !persist(key, slot)) return;
    }
    setSelected(key);
  }
  function jumpToSegment(id: string, slot: Slot, run: StageRun, segmentId: string) {
    const { segments, contentRevision } = resolveStage(run.stageId)!;
    const index = segments.findIndex((segment) => segment.id === segmentId);
    const fresh = createStageRun(crypto.randomUUID(), segments[index].enter(null), contentRevision);
    fresh.clearedSegments = segments.slice(0, index).map((segment) => segment.id);
    persist(id, { ...slot, run: { kind: "world", run: fresh } });
  }
  const back = () => setSelected(null);

  function selectedPlay(id: string, slot: Slot) {
    if (slot.run.kind === "legacy") {
      const { save } = slot.run;
      return <ChapterOnePlay key={save.state.id} bridge={{
        initial: save, startWithStory: id === "0", bestScore: null, onRoadmap: back, onClearedPresentation: back,
        save: async (next) => persist(id, { ...slotsRef.current[id], run: { kind: "legacy", save: next } })
          ? { ok: true, value: undefined }
          : { ok: false, error: { code: "write", message: "QA 저장 실패" } },
      }} />;
    }
    const { run } = slot.run;
    return <>
      <SegmentPicker run={run} onPick={(segmentId) => jumpToSegment(id, slot, run, segmentId)} />
      <CampaignPlay key={run.id} run={run} stage={resolveStage(run.stageId)!} interpret={interpret}
        settings={settings} onSettingsChange={setSettings}
        onCommit={async (next) => persist(id, { ...slot, run: { kind: "world", run: next } })}
        onRoadmap={back} onNewChallenge={() => open(Number(id), true)} />
    </>;
  }
  function stageMap() {
    const campaign: CampaignState = {
      version: 1, writer: "local-qa-map", revision: 0, settings,
      stages: STAGES.map(({ id }) => {
        const saved = slots[String(id)]?.run;
        const runId = saved?.kind === "legacy" ? saved.save.state.id : saved?.run.id;
        return { stageId: id, status: "unlocked", completion: null, bestScore: null, activeRun: runId ? { stageId: id, runId } : null };
      }),
    };
    return <StageRoadmap campaign={campaign} qa onSelect={(id) => open(id, false)} />;
  }

  return <>
    <aside className="qa-banner" aria-label="로컬 QA 모드">
      <strong>LOCAL QA</strong><span>모든 구현 장 바로 입장 · 일반 진행과 별도 저장 · 실제 AI 호출</span>
      <button onClick={back}>QA 장 선택</button>
      {selected === null
        ? <button onClick={() => open(0, false)}>프롤로그</button>
        : <button onClick={() => open(Number(selected), true)}>새 QA 시작</button>}
      <a href="/">일반 플레이로 돌아가기</a>
    </aside>
    {error ? <p className="qa-error" role="alert">{error}</p> : null}
    {selected !== null && current ? selectedPlay(selected, current) : stageMap()}
  </>;
}
