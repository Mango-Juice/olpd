import { useCallback, useEffect, useRef, useState, type DragEvent, type PointerEvent, type RefObject } from "react";
import type { MemoryPlacement } from "../game/memory";

interface DropTarget {
  id: string;
  position: MemoryPlacement;
}

const EDGE = 28;
const EDGE_SCROLL = 18;

/** Reorders memo rows by mouse (native drag) or by touch and pen (pointer capture on the handle). */
export function useMemoDrag({ enabled, listRef, onStart, onDrop }: {
  enabled: boolean;
  listRef: RefObject<HTMLUListElement | null>;
  onStart: () => void;
  onDrop: (id: string, targetId: string, position: MemoryPlacement) => void;
}) {
  // Events arrive faster than renders, so the refs decide and the state only draws.
  const dragged = useRef<string | null>(null);
  const target = useRef<DropTarget | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

  const drawTarget = (next: DropTarget | null) => {
    target.current = next;
    setDropTarget(next);
  };

  const reset = useCallback(() => {
    dragged.current = null;
    target.current = null;
    setDraggedId(null);
    setDropTarget(null);
  }, []);

  useEffect(() => {
    if (!enabled) reset();
  }, [enabled, reset]);

  const start = (id: string) => {
    if (!enabled) return false;
    dragged.current = id;
    setDraggedId(id);
    onStart();
    return true;
  };

  const scrollNearEdge = (clientY: number) => {
    const list = listRef.current;
    if (!list) return;
    const { top, bottom } = list.getBoundingClientRect();
    if (clientY < top + EDGE) list.scrollTop -= EDGE_SCROLL;
    else if (clientY > bottom - EDGE) list.scrollTop += EDGE_SCROLL;
  };

  const over = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
    if (!dragged.current || !enabled) return;
    scrollNearEdge(clientY);
    const row = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>("[data-memory-id]");
    const id = row?.dataset.memoryId;
    if (!row || !id || id === dragged.current) {
      drawTarget(null);
      return;
    }
    const { top, height } = row.getBoundingClientRect();
    drawTarget({ id, position: clientY < top + height / 2 ? "before" : "after" });
  };

  const drop = () => {
    const id = dragged.current;
    const destination = target.current;
    reset();
    if (enabled && id && destination) onDrop(id, destination.id, destination.position);
  };

  const rowProps = {
    onDragOver: (event: DragEvent) => {
      if (!dragged.current || !enabled) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      over(event);
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      over(event);
      drop();
    },
  };

  const captured = (event: PointerEvent) =>
    event.pointerType !== "mouse" && event.currentTarget.hasPointerCapture(event.pointerId);

  const handleProps = (id: string) => ({
    draggable: enabled,
    onDragStart: (event: DragEvent) => {
      if (!start(id)) {
        event.preventDefault();
        return;
      }
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", id);
    },
    onDragEnd: reset,
    onPointerDown: (event: PointerEvent) => {
      if (event.pointerType === "mouse" || !start(id)) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent) => {
      if (!captured(event)) return;
      event.preventDefault();
      over(event);
    },
    onPointerUp: (event: PointerEvent) => {
      if (!captured(event)) return;
      over(event);
      drop();
      event.currentTarget.releasePointerCapture(event.pointerId);
    },
    onPointerCancel: reset,
  });

  return { draggedId, dropTarget, rowProps, handleProps };
}
