import { useEffect, useState } from "react";

export const READER_FITS = ["auto", "page", "width"] as const;
export const READER_LAYOUTS = ["scroll", "paged"] as const;
export const READER_TONES = ["dark", "light", "warm"] as const;
export const MIN_ZOOM = 100;
export const MAX_ZOOM = 250;
export const ZOOM_STEP = 25;

export type ReaderView = {
  fit: (typeof READER_FITS)[number];
  layout: (typeof READER_LAYOUTS)[number];
  showPages: boolean;
  tone: (typeof READER_TONES)[number];
  zoom: number;
};

const STORAGE_KEY = "kp-book:reader-view:v1";
export const DEFAULT_READER_VIEW: ReaderView = {
  fit: "auto", layout: "scroll", showPages: true, tone: "dark", zoom: MIN_ZOOM,
};

function readView(): ReaderView {
  try {
    const saved: Partial<ReaderView> | null = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!saved) return DEFAULT_READER_VIEW;
    return {
      fit: READER_FITS.find((option) => option === saved.fit) ?? DEFAULT_READER_VIEW.fit,
      layout: READER_LAYOUTS.find((option) => option === saved.layout) ?? DEFAULT_READER_VIEW.layout,
      showPages: typeof saved.showPages === "boolean" ? saved.showPages : DEFAULT_READER_VIEW.showPages,
      tone: READER_TONES.find((option) => option === saved.tone) ?? DEFAULT_READER_VIEW.tone,
      zoom: typeof saved.zoom === "number" && Number.isFinite(saved.zoom)
        ? Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(saved.zoom / ZOOM_STEP) * ZOOM_STEP))
        : DEFAULT_READER_VIEW.zoom,
    };
  } catch {
    return DEFAULT_READER_VIEW;
  }
}

export function useReaderView() {
  const [view, setView] = useState(readView);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(view));
    } catch {
      // Reader controls still work for the session when storage is unavailable.
    }
  }, [view]);
  return [view, setView] as const;
}
