import { useEffect, useMemo, useState } from "react";
import { createCampaignRun, type StageRun } from "./campaign/run";
import { resolveStage } from "./campaign/registry";
import type { StageId } from "./campaign/types";
import type { CampaignRecoveryRecord } from "./campaign/repository-contract";
import { ChapterOnePlay } from "./chapter-one/ChapterOnePlay";
import type { ChapterOneBridge } from "./chapter-one/useChapterOneSave";
import { StageRoadmap } from "./components/StageRoadmap";
import { CampaignPlay } from "./campaign-play/CampaignPlay";
import { campaignInterpreter } from "./campaign-play/interpret";
import { activeRunOf, useCampaignSave } from "./campaign-play/useCampaignSave";
import { newChapterRun } from "./game/core";
import { makeSave } from "./game/storage";
import { setAudioMuted } from "./game/audio";
import type { SaveData, Settings } from "./game/types";
import { downloadJson } from "./services/download";

type Route =
  | { kind: "map" }
  | { kind: "legacy"; initial: SaveData | null; key: string }
  | { kind: "world"; stageId: StageId };

const MAP: Route = { kind: "map" };
const interpret = campaignInterpreter("/api/campaign-interpret", "해석 결과를 읽지 못했어요. 작성 기회는 그대로예요.");

function defaultSettings(): Settings {
  return { muted: false, reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches };
}

function MapControls({ settings, busy, error, onChange }: {
  settings: Settings; busy: boolean; error: string; onChange: (settings: Settings) => void;
}) {
  return <header className="campaign-controls" style={{ maxWidth: 1052, margin: "20px auto", padding: "0 24px" }}>
    <button type="button" className="subtle" disabled={busy} onClick={() => onChange({ ...settings, muted: !settings.muted })}>{settings.muted ? "소리 켜기" : "소리 끄기"}</button>
    <label><input type="checkbox" checked={settings.reducedMotion} disabled={busy} onChange={(event) => onChange({ ...settings, reducedMotion: event.target.checked })} /> 움직임 줄이기</label>
    {error ? <p role="alert">{error}</p> : null}
  </header>;
}

function RecoveryNotice({ recoveries }: { recoveries: CampaignRecoveryRecord[] }) {
  if (recoveries.length === 0) return null;
  return <aside className="campaign-controls" style={{ maxWidth: 1004, margin: "0 auto 20px", padding: "16px 24px" }} role="status">
    <strong>개편 전 모험 기록을 따로 보관했어요.</strong>
    <p>{`진행 중이던 ${recoveries.length}개 장은 원본을 남기고 새 기획으로 다시 시작해요. `}완료한 장과 열린 문은 그대로예요.</p>
    <button type="button" className="subtle" onClick={() => downloadJson(recoveries, "one-line-per-death-historical-runs.json")}>개편 전 원본 내려받기</button>
  </aside>;
}

export default function CampaignShell() {
  const campaign = useCampaignSave();
  const { writer, snapshot, error, busy } = campaign;
  const [route, setRoute] = useState<Route>(MAP);
  /** A cleared run leaves the active saves, but its last scene is still on screen. */
  const [finished, setFinished] = useState<StageRun | null>(null);
  const settings = snapshot?.state.settings ?? defaultSettings();
  const chapterOneBest = snapshot?.state.stages[0].bestScore ?? null;

  async function boot() {
    const loaded = await campaign.load();
    if (!loaded) return;
    if (loaded.state.stages[0].completion) {
      setRoute(MAP);
      return;
    }
    const active = activeRunOf(loaded, 1);
    const initial = active?.kind === "legacy" ? active.save : null;
    setRoute({ kind: "legacy", initial, key: initial?.state.id ?? "first-prologue" });
  }
  useEffect(() => { void boot(); }, []);
  useEffect(() => { setAudioMuted(settings.muted); }, [settings.muted]);

  function openMap() {
    setFinished(null);
    setRoute(MAP);
  }

  async function select(id: StageId, mode: "resume" | "new") {
    const current = campaign.snapshotRef.current;
    if (!current || current.state.stages[id - 1].status === "locked" || campaign.writing.current) return;
    const active = activeRunOf(current, id);
    if (mode === "resume" && active) {
      setRoute(active.kind === "legacy"
        ? { kind: "legacy", initial: { ...active.save, settings }, key: active.save.state.id }
        : { kind: "world", stageId: id });
      return;
    }
    if (id === 1) {
      const save = makeSave(newChapterRun(), { writer, settings, tutorialCompleted: true });
      if ((await campaign.saveRun({ kind: "legacy", save })).ok) setRoute({ kind: "legacy", initial: save, key: save.state.id });
      return;
    }
    const stage = resolveStage(id);
    if (!stage) {
      campaign.setError("이 장의 세계 정보를 불러오지 못했어요. 현재 기록은 그대로 남아 있어요.");
      return;
    }
    const run = createCampaignRun(crypto.randomUUID(), stage);
    if ((await campaign.saveRun({ kind: "world", run })).ok) setRoute({ kind: "world", stageId: id });
  }

  const bridge: ChapterOneBridge | undefined = useMemo(() => route.kind !== "legacy" ? undefined : {
    initial: route.initial,
    save: (save) => campaign.saveRun({ kind: "legacy", save }),
    onRoadmap: openMap,
    onClearedPresentation: openMap,
    bestScore: chapterOneBest,
  }, [route, chapterOneBest]);

  if (!snapshot) return <main className="stage-roadmap">
    <h1>모험의 기억을 펼치고 있어요</h1>
    {error
      ? <><p role="alert">{error}</p><button type="button" onClick={() => void boot()}>다시 불러오기</button></>
      : <p role="status">기존 기록을 확인하고 있어요…</p>}
  </main>;
  if (campaign.conflicted) return <main className="stage-roadmap">
    <h1>다른 창에서 이어진 모험</h1>
    <p role="alert">{error}</p>
    <button type="button" onClick={() => downloadJson(snapshot, "one-line-per-death-campaign.json")}>이 창의 기록 보관하기</button>
    <button type="button" onClick={() => void boot()}>최신 기록 불러오기</button>
  </main>;
  if (route.kind === "legacy" && bridge) return <ChapterOnePlay key={route.key} bridge={bridge} />;

  if (route.kind === "world") {
    const active = activeRunOf(snapshot, route.stageId);
    const run = finished?.stageId === route.stageId ? finished : active?.kind === "world" ? active.run : null;
    const stage = resolveStage(route.stageId);
    if (run && stage) return <CampaignPlay key={run.id} run={run} stage={stage} settings={settings} interpret={interpret}
      best={snapshot.state.stages[stage.id - 1].bestScore}
      onSettingsChange={(next) => void campaign.saveSettings(next)}
      onCommit={async (next) => {
        const { ok } = await campaign.saveRun({ kind: "world", run: next });
        if (ok && next.phase === "cleared") setFinished(next);
        return ok;
      }}
      onRoadmap={openMap}
      onNewChallenge={() => {
        setFinished(null);
        void select(stage.id, "new");
      }} />;
  }
  return <>
    <MapControls settings={settings} busy={busy} error={error} onChange={(next) => void campaign.saveSettings(next)} />
    <RecoveryNotice recoveries={snapshot.recoveries} />
    <StageRoadmap campaign={snapshot.state} busy={busy} onSelect={(id, mode) => void select(id, mode)} />
  </>;
}
