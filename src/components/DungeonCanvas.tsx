import { useEffect, useRef } from "react";
import { ACTION_LABELS, OBSERVATIONS } from "../game/content";
import type { ExecutionEvent } from "../game/types";
import { useCanvasPlayback } from "../hooks/useCanvasPlayback";
import { DungeonPlayback, type DungeonPlaybackInput } from "../render/dungeon-playback";
import { VIEW_HEIGHT, VIEW_WIDTH } from "../render/dungeon-backdrop";
import { onHeroSpriteReady } from "../render/hero";
import { renderScene } from "../render/scene";

interface DungeonCanvasProps extends DungeonPlaybackInput {
  paused: boolean;
  roomName: string;
}

const OUTCOME_LABELS: Record<ExecutionEvent["outcome"], string> = { safe: "통과", death: "사망", blocked: "막힘" };

function describe({ event, phase, observation, roomName }: DungeonCanvasProps): string {
  const action = event && phase !== "title" && phase !== "ready"
    ? `${ACTION_LABELS[event.action]} 행동, ${OUTCOME_LABELS[event.outcome]}`
    : "용사가 입구에서 기다리는 중";
  return `${roomName}. ${(event ? OBSERVATIONS[event.observation] : observation).label}, ${action}`;
}

export function DungeonCanvas(props: DungeonCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef(props);
  const playbackRef = useRef<DungeonPlayback>(null);
  const playback = playbackRef.current ??= new DungeonPlayback();
  live.current = props;

  useEffect(() => playback.update(props), [playback, props.event, props.phase, props.reducedMotion]);

  useCanvasPlayback({
    subscribeUpdates: onHeroSpriteReady,
    canvasRef,
    paused: props.paused,
    reducedMotion: props.reducedMotion,
    draw: ({ canvas, context, deltaMs, sceneTime, reducedMotion }) => {
      const { hero, observation, shade } = playback.advance(live.current, deltaMs, sceneTime);
      // The floor stays on the bottom edge when the frame is taller than the scene.
      const scale = Math.min(canvas.width / VIEW_WIDTH, canvas.height / VIEW_HEIGHT);
      const offsetX = Math.max(0, (canvas.width - VIEW_WIDTH * scale) / 2);
      const offsetY = Math.max(0, canvas.height - VIEW_HEIGHT * scale);
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.fillStyle = "#090b1d";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.setTransform(scale, 0, 0, scale, offsetX, offsetY);
      renderScene(context, { time: sceneTime, hero, observation, phase: live.current.phase, reducedMotion });
      if (shade > 0) {
        context.fillStyle = `rgba(7, 8, 24, ${shade * 0.72})`;
        context.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
      }
    },
  });

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={describe(props)}
      width={VIEW_WIDTH}
      height={VIEW_HEIGHT}
      style={{
        display: "block",
        width: "100%",
        aspectRatio: `${VIEW_WIDTH} / ${VIEW_HEIGHT}`,
        objectFit: "contain",
        borderRadius: "18px",
        background: "#090b1d",
        boxShadow:
          "0 24px 70px rgba(4, 5, 18, .42), inset 0 0 0 1px rgba(184, 220, 222, .12)",
      }}
    />
  );
}
