import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ReaderView } from "../-hooks/use-reader-view";

function sheetStyle(view: ReaderView, ratio = .75): CSSProperties {
  return { "--reader-zoom": view.zoom / 100, "--page-ratio": ratio } as CSSProperties;
}

export function PageLoading({ view, ratio }: { view: ReaderView; ratio?: number }) {
  return (
    <Skeleton
      className="reader-sheet reader-loading rounded-sm"
      data-fit={view.fit}
      style={sheetStyle(view, ratio)}
      aria-label="Loading page"
    />
  );
}

export function PageUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="reader-message grid justify-items-center gap-4 rounded-xl border p-6 text-center" role="status">
      <p className="text-sm">This page could not load.</p>
      <Button variant="ghost" className="reader-control px-4" onClick={onRetry}>Try again</Button>
    </div>
  );
}

/** Draws the page image after the server applies its personalized watermark. */
export default function PageCanvas({
  url, pageNumber, view, knownRatio, onPageRatio,
}: {
  url: string;
  pageNumber: number;
  view: ReaderView;
  knownRatio?: number;
  onPageRatio?: (pageNumber: number, ratio: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ url: string; attempt: number; ratio: number | null } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const failed = () => setResult({ url, attempt, ratio: null });
    if (!canvas || !context) {
      failed();
      return;
    }
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      if (!image.naturalWidth || !image.naturalHeight) {
        failed();
        return;
      }
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0);
      const ratio = canvas.width / canvas.height;
      onPageRatio?.(pageNumber, ratio);
      setResult({ url, attempt, ratio });
    };
    image.onerror = failed;
    image.src = url;
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [url, attempt, onPageRatio]);

  const current = result?.url === url && result.attempt === attempt ? result : null;
  const ratio = current?.ratio;
  return (
    <>
      {!current && <PageLoading view={view} ratio={knownRatio} />}
      {current && !ratio && <PageUnavailable onRetry={() => setAttempt((n) => n + 1)} />}
      <div className="reader-sheet" data-fit={view.fit} style={sheetStyle(view, ratio ?? undefined)} hidden={!ratio}>
        <canvas
          ref={canvasRef}
          aria-label={`Page ${pageNumber}`}
          role="img"
          className="reader-canvas"
          onContextMenu={(event) => event.preventDefault()}
          onDragStart={(event) => event.preventDefault()}
        />
      </div>
    </>
  );
}
