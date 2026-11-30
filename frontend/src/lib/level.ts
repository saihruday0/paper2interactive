import { useCallback, useSyncExternalStore } from "react";
import type { PaperResponse, ReadingLevel } from "@/types/paper";

export const LEVELS: readonly ReadingLevel[] = ["beginner", "student", "expert"];
export const LEVEL_KEY = "p2i-reading-level";
const CHANGE_EVENT = "p2i-level-change";

export function isLevel(v: unknown): v is ReadingLevel {
  return typeof v === "string" && (LEVELS as readonly string[]).includes(v);
}

function readLevel(): ReadingLevel {
  try {
    const saved = window.localStorage.getItem(LEVEL_KEY);
    if (isLevel(saved)) return saved;
  } catch {
    // storage unavailable: use the default
  }
  return "student";
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** The selected level, remembered in the browser. Server render and default: "student". */
export function useReadingLevel(): [ReadingLevel, (l: ReadingLevel) => void] {
  const level = useSyncExternalStore(subscribe, readLevel, () => "student" as ReadingLevel);
  const setLevel = useCallback((l: ReadingLevel) => {
    try {
      window.localStorage.setItem(LEVEL_KEY, l);
    } catch {
      // ignore: the change event below still updates this tab
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);
  return [level, setLevel];
}

/** Same paper with section summaries swapped; text, pages and sources are untouched. */
export function withSummaries(paper: PaperResponse, summaries: string[] | null): PaperResponse {
  if (!summaries || summaries.length !== paper.sections.length) return paper;
  return {
    ...paper,
    sections: paper.sections.map((s, i) => ({ ...s, summary: summaries[i] || s.summary })),
  };
}
