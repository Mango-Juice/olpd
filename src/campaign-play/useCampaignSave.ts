import { useEffect, useRef, useState } from "react";
import { campaignAuthority, type CampaignStoredRun } from "../campaign/authority";
import { resolveStage } from "../campaign/registry";
import { CampaignRepository } from "../campaign/repository";
import type { CampaignRepositoryResult, CampaignRepositorySnapshot } from "../campaign/repository-contract";
import type { StageId } from "../campaign/types";
import type { StorageErrorCode, StorageResult } from "../game/storage";
import type { Settings } from "../game/types";

export type CampaignSnapshot = CampaignRepositorySnapshot<CampaignStoredRun>;

const authority = campaignAuthority(resolveStage);

function identify(stored: CampaignStoredRun): { id: string; stageId: StageId; revision: number } {
  return stored.kind === "legacy" ? { ...stored.save.state, stageId: 1 } : stored.run;
}

export function activeRunOf(snapshot: CampaignSnapshot, stageId: StageId): CampaignStoredRun | undefined {
  return snapshot.activeRuns.find((item) => item.reference.stageId === stageId)?.run;
}

function rejected(code: StorageErrorCode, message: string, cause?: unknown): StorageResult<void> {
  return { ok: false, error: { code, message, ...(cause === undefined ? {} : { cause }) } };
}

/** The campaign as this window last saved it. Writes stop once another window has moved on. */
export function useCampaignSave() {
  const [writer] = useState(() => crypto.randomUUID());
  const [repository] = useState(() => new CampaignRepository(authority, {
    migrateLegacyRun: (save): CampaignStoredRun => ({ kind: "legacy", save }),
  }));
  const [snapshot, setSnapshot] = useState<CampaignSnapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [conflicted, setConflicted] = useState(false);
  // Saves finish after the render that started them, so they read the latest values here.
  const snapshotRef = useRef(snapshot);
  const conflictedRef = useRef(conflicted);
  const writing = useRef(false);
  const channel = useRef<BroadcastChannel | null>(null);

  function accept(next: CampaignSnapshot) {
    snapshotRef.current = next;
    setSnapshot(next);
  }
  function markConflict(value: boolean) {
    conflictedRef.current = value;
    setConflicted(value);
  }

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const connection = new BroadcastChannel("one-line-per-death:campaign");
    channel.current = connection;
    connection.onmessage = ({ data }: MessageEvent<{ writer?: string; revision?: number }>) => {
      const current = snapshotRef.current;
      if (current && data.writer !== writer && typeof data.revision === "number" && data.revision > current.state.revision) {
        markConflict(true);
        setError("다른 창에서 모험 기록이 바뀌었어요. 최신 기록을 불러온 뒤 이어갈 수 있어요.");
      }
    };
    return () => {
      connection.close();
      channel.current = null;
    };
  }, [writer]);

  async function load(): Promise<CampaignSnapshot | null> {
    setError("");
    setBusy(true);
    try {
      const loaded = await repository.loadOrCreate(writer);
      if (!loaded.ok) {
        setError(loaded.error.message);
        return null;
      }
      accept(loaded.value);
      markConflict(false);
      return loaded.value;
    } finally {
      setBusy(false);
    }
  }

  async function mutate(
    operation: (current: CampaignSnapshot) => Promise<CampaignRepositoryResult<CampaignSnapshot>>,
  ): Promise<StorageResult<void>> {
    if (writing.current || conflictedRef.current || !snapshotRef.current) return rejected("conflict", "현재 기록을 다시 확인해 주세요.");
    writing.current = true;
    setBusy(true);
    try {
      const result = await operation(snapshotRef.current);
      if (!result.ok) {
        const { code, message } = result.error;
        if (code === "conflict") markConflict(true);
        setError(message);
        return rejected(code === "conflict" ? "conflict" : "write", message);
      }
      accept(result.value);
      setError("");
      channel.current?.postMessage({ writer, revision: result.value.state.revision });
      return { ok: true, value: undefined };
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "기억을 보관하지 못했어요.";
      setError(message);
      return rejected("write", message, cause);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  function saveRun(stored: CampaignStoredRun): Promise<StorageResult<void>> {
    return mutate(async (current) => {
      const { id, stageId, revision } = identify(stored);
      const active = activeRunOf(current, stageId);
      const previous = active && identify(active);
      if (previous?.id === id && revision < previous.revision) {
        return { ok: false, error: { code: "conflict", message: "이전 상태의 실행 결과는 저장하지 않았어요." } };
      }
      const settings = stored.kind === "legacy" ? stored.save.settings : undefined;
      const options = { writer, expected: current.state, ...(settings ? { settings } : {}) };
      if (!authority.isCleared(stored)) return repository.saveActiveRun(stored, options);
      const alreadyCompleted = !active && current.state.stages[stageId - 1].completion?.run.runId === id;
      if (!alreadyCompleted) return repository.completeActiveRun(stored, options);
      return settings ? repository.updateSettings(settings, options) : { ok: true, value: current };
    });
  }

  function saveSettings(settings: Settings): Promise<StorageResult<void>> {
    return mutate((current) => repository.updateSettings(settings, { writer, expected: current.state }));
  }

  return { writer, snapshot, snapshotRef, error, setError, busy, writing, conflicted, load, saveRun, saveSettings };
}
