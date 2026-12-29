import { useState } from "react";
import { ChapterOnePlay } from "../src/chapter-one/ChapterOnePlay";
import type { ChapterOneBridge } from "../src/chapter-one/useChapterOneSave";
import { loadSave, STORAGE_KEY } from "../src/game/storage";

/** Chapter 1 alone, stored in localStorage so that a browser check can seed and read its save. */
function localBridge(): ChapterOneBridge {
  const loaded = loadSave(localStorage);
  if (!loaded.ok) throw new Error(loaded.error.message);
  return {
    initial: loaded.value,
    bestScore: loaded.value?.best ?? null,
    save: async (data) => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return { ok: true, value: undefined };
    },
    onRoadmap: () => undefined,
    onClearedPresentation: () => undefined,
  };
}

export default function ChapterOnePage() {
  const [bridge] = useState(localBridge);
  return <ChapterOnePlay bridge={bridge} />;
}
