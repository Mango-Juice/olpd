import { useState } from "react";
import type { StageRun } from "../campaign/run";
import Modal from "../components/Modal";
import { PlayRestartDialog, PlaySettingsDialog, PlayShareDialog } from "../components/PlayDialogs";
import type { Settings } from "../game/types";
import { downloadJson } from "../services/download";
import { shareText } from "./scene-text";

export type CampaignPopup = "settings" | "share" | "new" | "ending";

export function downloadRun(run: StageRun): void {
  downloadJson(run, `one-line-per-death-chapter-${run.stageId}.json`);
}

function LetterDialog({ onRoadmap, onClose }: { onRoadmap: () => void; onClose: () => void }) {
  return <Modal title="편지가 닿은 곳" onClose={onClose}>
    <p>편지를 펼치자, 받는 사람 칸에 용사의 이름이 적혀 있었어요.</p>
    <blockquote>여기까지는 내가 길을 적었어. 다음 길은 네가 골라 줘.</blockquote>
    <p>종에 머물던 작은 불빛이 곁으로 돌아왔어요. 등지기도 조용히 기다리고 있었죠.</p>
    <p>용사는 마지막 빈 줄에 적었어요. “이제는 같이 가자.”</p>
    <button className="primary" onClick={onRoadmap}>여정 지도로</button>
  </Modal>;
}

export function CampaignDialogs({ popup, run, title, settings, notice, restartDisabled, onNotice, onOpen, onClose, onSettingsChange, onRestart, onRoadmap }: {
  popup: CampaignPopup | null;
  run: StageRun;
  title: string;
  settings: Settings;
  notice: string;
  restartDisabled: boolean;
  onNotice: (message: string) => void;
  onOpen: (popup: CampaignPopup) => void;
  onClose: () => void;
  onSettingsChange: (settings: Settings) => void;
  onRestart: () => void;
  onRoadmap: () => void;
}) {
  // Lives here so the choice survives closing and reopening the dialog.
  const [includeNotes, setIncludeNotes] = useState(false);
  const text = shareText(run, title, includeNotes);
  switch (popup) {
    case "settings":
      return <PlaySettingsDialog settings={settings} onChange={onSettingsChange} onExport={() => downloadRun(run)}
        onNew={() => onOpen("new")} onClose={onClose} />;
    case "share":
      return <PlayShareDialog text={text} includeNotes={includeNotes} onIncludeNotes={setIncludeNotes} notice={notice} onClose={onClose}
        onCopy={() => {
          navigator.clipboard.writeText(text).then(
            () => onNotice("모험을 복사했어요."),
            () => onNotice("복사하지 못했어요. 위 내용을 직접 복사해 주세요."),
          );
        }}
        onSystemShare={typeof navigator.share === "function" ? () => {
          navigator.share({ title: "죽을 때마다 한 줄", text }).catch(() => onNotice("공유를 취소했어요."));
        } : undefined} />;
    case "new":
      return <PlayRestartDialog disabled={restartDisabled} onRestart={onRestart} onClose={onClose} />;
    case "ending":
      return <LetterDialog onRoadmap={onRoadmap} onClose={onClose} />;
    default:
      return null;
  }
}
