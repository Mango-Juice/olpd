import { useEffect, useRef, useState, type ComponentProps, type RefObject } from "react";
import { MEMORY_DELETE_PENALTY, MEMORY_INITIAL_ERASERS, type MemoryDirection, type MemoryPlacement } from "../game/memory";
import { useMemoDrag } from "../hooks/useMemoDrag";
import Modal from "./Modal";
import { PlayNotebook } from "./PlayChrome";

interface MemoryNotebookEntry {
  id: string;
  text: string;
  actionLabel: string;
}

/** Handlers answer false when nothing changed. */
export interface MemoryNotebookProps {
  entries: readonly MemoryNotebookEntry[];
  erasers: number;
  eraserCapacity?: number;
  deletionPenalty?: number;
  activeId?: string | null;
  animating: boolean;
  reviving: boolean;
  canDelete: boolean;
  canReorder: boolean;
  busy?: boolean;
  reducedMotion?: boolean;
  onDelete: (id: string) => Promise<boolean>;
  onMove: (id: string, direction: MemoryDirection) => Promise<boolean>;
  onPlace: (id: string, targetId: string, position: MemoryPlacement) => Promise<boolean>;
}

export function MemoryNotebook({
  entries,
  erasers,
  eraserCapacity = MEMORY_INITIAL_ERASERS,
  deletionPenalty = MEMORY_DELETE_PENALTY,
  activeId,
  animating,
  reviving,
  canDelete,
  canReorder,
  busy = false,
  reducedMotion = false,
  onDelete,
  onMove,
  onPlace,
}: MemoryNotebookProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [priorityNotice, setPriorityNotice] = useState("");

  const reorderEnabled = canReorder && !busy && !deleting;
  const deleteEnabled = canDelete && !busy && !deleting;
  const selected = entries.find((entry) => entry.id === deleteId);

  const { draggedId, dropTarget, rowProps, handleProps } = useMemoDrag({
    enabled: reorderEnabled,
    listRef,
    onStart: () => setEditingId(null),
    onDrop: async (id, targetId, position) => {
      if (await onPlace(id, targetId, position)) setPriorityNotice("메모 우선순위를 바꿨어요.");
    },
  });

  useEffect(() => {
    if (!reorderEnabled) setEditingId(null);
  }, [reorderEnabled]);

  useEffect(() => {
    if (deleteId && !entries.some((entry) => entry.id === deleteId)) setDeleteId(null);
  }, [deleteId, entries]);

  useActiveMemoInView(listRef, activeId, reducedMotion);

  const move = async (entry: MemoryNotebookEntry, direction: MemoryDirection) => {
    if (reorderEnabled && await onMove(entry.id, direction)) {
      setPriorityNotice(`“${entry.text}” 우선순위를 ${direction === "up" ? "높였어요" : "낮췄어요"}.`);
    }
  };

  const confirmDelete = async (id: string) => {
    if (!deleteEnabled) return;
    setDeleting(true);
    try {
      // Leaves time for the erasing animation on the row.
      if (!reducedMotion) await new Promise((resolve) => window.setTimeout(resolve, 220));
      if (await onDelete(id)) setDeleteId(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <PlayNotebook count={entries.length} className={reviving ? "remembering" : undefined}>
        <p className="memory-priority">상황이 맞으면 위쪽 메모부터 ↓</p>
        <p className="paper-note">
          {entries.length < 2
            ? "쓴 한 줄은 죽어도 남고, 조건이 맞을 때마다 따라요."
            : "위에서 처음 맞는 한 줄을 따라요. 손잡이나 ··· 메뉴로 순서를 바꿔 보세요."}
        </p>
        <span className="sr-only" role="status">
          {priorityNotice}
        </span>
        <ul
          ref={listRef}
          className="instruction-list"
          aria-label="위쪽부터 우선 적용하는 메모. 손잡이 드래그 또는 메모 관리 메뉴로 순서를 바꿀 수 있어요"
        >
          {entries.map((entry, index) => (
            <li
              key={entry.id}
              data-memory-id={entry.id}
              data-drop-position={dropTarget?.id === entry.id ? dropTarget.position : undefined}
              className={`instruction ${draggedId === entry.id ? "dragging" : ""} ${deleting && deleteId === entry.id ? "erasing" : ""} ${activeId === entry.id ? "active" : ""}`}
              {...rowProps}
            >
              <MemoRow
                entry={entry}
                selectedNote={activeId !== entry.id ? null : animating ? "이번에 따르는 기억" : "방금 따른 기억"}
                handle={handleProps(entry.id)}
                reorderEnabled={reorderEnabled}
                deleteEnabled={deleteEnabled}
                first={index === 0}
                last={index === entries.length - 1}
                editing={editingId === entry.id && reorderEnabled}
                onToggleEditing={() => setEditingId((open) => open === entry.id ? null : entry.id)}
                onDelete={() => setDeleteId(entry.id)}
                onMove={(direction) => void move(entry, direction)}
              />
            </li>
          ))}
          {entries.length === 0 ? (
            <li className="empty-note">
              아직 비어 있는 작은 메모장.
              <br />첫 번째 기억을 남겨주세요.
            </li>
          ) : null}
          {Array.from({ length: Math.max(0, 3 - entries.length) }, (_, index) => (
            <li className="empty-line" key={`empty${index}`} aria-hidden="true" />
          ))}
        </ul>
        <div className="paper-foot">
          <span>남은 지우개</span>
          <div className="erasers" aria-label={`지우개 ${erasers}개`}>
            {Array.from({ length: eraserCapacity }, (_, index) => (
              <span key={index} className={`eraser ${index >= erasers ? "spent" : ""}`} />
            ))}
          </div>
        </div>
        <p className="paper-note">
          넘어진 뒤 메모를 지울 수 있어요. 먼저 지우개를 쓰고, 다 쓰면 한 줄을
          지울 때 +{deletionPenalty}데스.
        </p>
      </PlayNotebook>
      {selected ? (
        <EraseDialog
          text={selected.text}
          cost={erasers > 0 ? "지우개 1개" : `${deletionPenalty}데스`}
          penalty={erasers === 0}
          deleting={deleting}
          disabled={!deleteEnabled}
          onConfirm={() => void confirmDelete(selected.id)}
          onClose={() => setDeleteId(null)}
        />
      ) : null}
    </>
  );
}

/** On wide screens the notebook scrolls by itself, so the line being followed is kept in sight. */
function useActiveMemoInView(listRef: RefObject<HTMLUListElement | null>, activeId: string | null | undefined, reducedMotion: boolean) {
  useEffect(() => {
    const list = listRef.current;
    if (!list?.closest("details")?.open || window.innerWidth <= 800) return;
    const active = list.querySelector<HTMLElement>(".instruction.active");
    if (!active) return;
    const top = active.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
    list.scrollTo({ top: Math.max(0, top - 8), behavior: reducedMotion ? "instant" : "smooth" });
  }, [listRef, activeId, reducedMotion]);
}

function MemoRow({ entry, selectedNote, handle, reorderEnabled, deleteEnabled, first, last, editing, onToggleEditing, onDelete, onMove }: {
  entry: MemoryNotebookEntry;
  selectedNote: string | null;
  handle: ComponentProps<"span">;
  reorderEnabled: boolean;
  deleteEnabled: boolean;
  first: boolean;
  last: boolean;
  editing: boolean;
  onToggleEditing: () => void;
  onDelete: () => void;
  onMove: (direction: MemoryDirection) => void;
}) {
  const alone = first && last;
  return (
    <>
      <span
        className={`memory-drag-handle ${reorderEnabled ? "enabled" : ""}`}
        {...handle}
        title="드래그해서 우선순위 변경"
        aria-hidden="true"
      >
        ⠿
      </span>
      <span className="line-text">
        {entry.text}
        {selectedNote ? <span className="memory-selected">{selectedNote}</span> : null}
        <small>{entry.actionLabel}</small>
      </span>
      <div className="memory-actions">
        <button
          type="button"
          className="erase-button"
          aria-label={`${entry.text} 삭제`}
          title="메모 삭제"
          onClick={onDelete}
          disabled={!deleteEnabled}
        >
          ⌫
        </button>
        <button
          type="button"
          className="memory-menu-toggle"
          aria-label={`${entry.text} 메모 관리`}
          aria-expanded={editing}
          aria-controls={`memory-tools-${entry.id}`}
          disabled={!reorderEnabled || alone}
          onClick={onToggleEditing}
        >
          ···
        </button>
      </div>
      {editing ? (
        <div className="memory-tools" id={`memory-tools-${entry.id}`} role="group" aria-label={`${entry.text} 메모 편집`}>
          {alone ? null : (
            <div className="priority-controls" aria-label={`${entry.text} 우선순위`}>
              <button type="button" aria-label={`${entry.text} 우선순위 높이기`} title="우선순위 높이기" disabled={first} onClick={() => onMove("up")}>
                ↑ 위로
              </button>
              <button type="button" aria-label={`${entry.text} 우선순위 낮추기`} title="우선순위 낮추기" disabled={last} onClick={() => onMove("down")}>
                ↓ 아래로
              </button>
            </div>
          )}
        </div>
      ) : null}
    </>
  );
}

function EraseDialog({ text, cost, penalty, deleting, disabled, onConfirm, onClose }: {
  text: string; cost: string; penalty: boolean; deleting: boolean; disabled: boolean; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Modal
      title="이 기억을 지울까요?"
      onClose={() => {
        if (!deleting) onClose();
      }}
    >
      <blockquote>{text}</blockquote>
      <p>
        비용:{" "}
        <strong>{cost}</strong>
        . 지운 기억은 되돌릴 수 없어요.
        {penalty ? " 패널티로 새 작성 기회가 생기지는 않아요." : ""}
      </p>
      <div className="action-row">
        <button className="primary danger" onClick={onConfirm} disabled={disabled}>
          비용을 사용하고 삭제
        </button>
        <button className="secondary" disabled={deleting} onClick={onClose}>
          취소
        </button>
      </div>
    </Modal>
  );
}
