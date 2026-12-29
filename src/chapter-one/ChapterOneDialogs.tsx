import { useState } from "react";
import Modal from "../components/Modal";
import { PlayRestartDialog, PlaySettingsDialog, PlayShareDialog } from "../components/PlayDialogs";
import { ACTION_LABELS, OBSERVATIONS } from "../game/content";
import { score } from "../game/core";
import type { ExecutionEvent, RunState, Settings } from "../game/types";
import { instructionText } from "./scene-text";

export type Popup = "settings" | "new" | "share" | "storage" | "history";

interface Props {
  popup: Popup | null;
  onPopup: (popup: Popup | null) => void;
  state: RunState;
  shownEvents: ExecutionEvent[];
  settings: Settings;
  onSettings: (settings: Settings) => void;
  onExport: () => void;
  storageError: string;
  onRetrySave: () => void;
  onRoadmap: () => void;
  onRestart: () => void;
  restartDisabled: boolean;
  notice: string;
  onNotice: (text: string) => void;
}

/** The one dialog open over the chapter, if any. */
export function ChapterOneDialog(props: Props) {
  const { popup, onPopup, onExport } = props;
  // Stays as chosen while the player closes and reopens the share dialog.
  const [includeNotes, setIncludeNotes] = useState(false);
  const close = () => onPopup(null);
  switch (popup) {
    case "history": return <EventHistoryDialog events={props.shownEvents} onClose={close} />;
    case "settings": return <PlaySettingsDialog settings={props.settings} onChange={props.onSettings} onExport={onExport} onNew={() => onPopup("new")} onClose={close} />;
    case "new": return <PlayRestartDialog firstChapter onRestart={props.onRestart} disabled={props.restartDisabled} onClose={close} />;
    case "storage": return <StorageDialog problem={props.storageError} onExport={onExport} onRetry={props.onRetrySave} onRoadmap={props.onRoadmap} onClose={close} />;
    case "share": return <ShareDialog state={props.state} includeNotes={includeNotes} onIncludeNotes={setIncludeNotes} notice={props.notice} onNotice={props.onNotice} onClose={close} />;
    case null: return null;
  }
}

function EventHistoryDialog({ events, onClose }: { events: ExecutionEvent[]; onClose: () => void }) {
  return (
    <Modal title="용사가 기억한 순간들" onClose={onClose}>
      <p>장면은 잠시 멈췄어요. 읽은 뒤 재생 버튼으로 계속할 수 있어요.</p>
      <ol className="event-history">
        {events.slice(-8).reverse().map((event) => (
          <li key={event.id}>
            <small>
              {`${event.room + 1}번째 문`} ·{" "}
              {OBSERVATIONS[event.observation].label}
            </small>
            <blockquote>{instructionText(event.instructionText)}</blockquote>
            <p>
              {ACTION_LABELS[event.action]} → {event.reason}
            </p>
          </li>
        ))}
      </ol>
    </Modal>
  );
}

function StorageDialog({ problem, onExport, onRetry, onRoadmap, onClose }: {
  problem: string; onExport: () => void; onRetry: () => void; onRoadmap: () => void; onClose: () => void;
}) {
  return (
    <Modal title="기록을 안전하게 보관해요" onClose={onClose}>
      <p>
        {problem || "현재 기록을 파일로 보관할 수 있어요."} 기존
        데이터는 자동으로 지우지 않습니다.
      </p>
      <div className="action-row">
        <button className="primary" onClick={onExport}>원본 기록 내보내기</button>
        <button className="secondary" onClick={onRetry}>저장 다시 시도</button>
        <button className="secondary" onClick={onRoadmap}>여정 지도로 돌아가기</button>
      </div>
    </Modal>
  );
}

function shareText(state: RunState, includeNotes: boolean): string {
  const notes = [...state.instructions].reverse().map((item) => item.text).join("\n");
  return `죽을 때마다 한 줄\n${score(state)}데스로 던전 탈출!\n사망·자진 부활 ${state.deaths} + 삭제 패널티 ${state.penaltyDeaths}${
    includeNotes ? `\n\n나의 메모장\n${notes}` : ""}\n\n${location.origin}${location.pathname}?challenge=new`;
}

function ShareDialog({ state, includeNotes, onIncludeNotes, notice, onNotice, onClose }: {
  state: RunState; includeNotes: boolean; onIncludeNotes: (value: boolean) => void; notice: string; onNotice: (text: string) => void; onClose: () => void;
}) {
  const text = shareText(state, includeNotes);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      onNotice("공유 내용을 복사했어요.");
    } catch {
      onNotice("복사를 허용하지 않는 브라우저예요. 위 내용을 선택해서 복사해 주세요.");
    }
  };
  const share = () => void navigator.share({ title: "죽을 때마다 한 줄", text }).catch(() => onNotice("공유를 취소했어요."));
  return <PlayShareDialog text={text} includeNotes={includeNotes} onIncludeNotes={onIncludeNotes} notice={notice}
    onCopy={copy} onSystemShare={typeof navigator.share === "function" ? share : undefined} onClose={onClose} />;
}
