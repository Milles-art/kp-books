import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { ReaderBook } from "@/lib/models";
import type { ReaderView } from "../-hooks/use-reader-view";
import { readerPageUrl } from "../-lib/reader-pages";
import LockedPage from "./locked-page";
import PageCanvas, { PageLoading } from "./page-canvas";

export type ReaderSeek = { page: number; fraction?: number; left?: number };

export default function ReaderFlow({
  book, page, viewport, view, resumeFraction, seek, onReadingPosition, onVisiblePage, onBack, onPay,
}: {
  book: ReaderBook;
  page: number;
  viewport: RefObject<HTMLElement | null>;
  view: ReaderView;
  resumeFraction: number;
  seek: ReaderSeek | null;
  onReadingPosition: (page: number, fraction: number) => void;
  onVisiblePage: (page: number) => void;
  onBack: () => void;
  onPay: () => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const initialPage = useRef(page);
  const initialFraction = useRef(resumeFraction);
  const restoreAfterLoad = useRef(resumeFraction > 0);
  const programmaticScrollTop = useRef<number | null>(null);
  const visiblePage = useRef(page);
  const appliedSeek = useRef<ReaderSeek | null | undefined>(undefined);
  const locked = book.readablePages < book.totalPages ? Math.max(book.readablePages + 1, page) : null;
  const numbers = useMemo(
    () => Array.from({ length: book.readablePages }, (_, index) => index + 1),
    [book.readablePages],
  );
  const [nearby, setNearby] = useState(() => new Set(numbers.slice(Math.max(0, page - 2), page + 2)));
  const [ratios, setRatios] = useState<Record<number, number>>({});
  const recordRatio = useCallback((number: number, ratio: number) => {
    setRatios((previous) => previous[number] === ratio ? previous : { ...previous, [number]: ratio });
  }, []);

  useLayoutEffect(() => {
    visiblePage.current = page;
  }, [page]);

  const initialRatio = ratios[initialPage.current];
  useLayoutEffect(() => {
    const hasMeasuredPage = initialRatio !== undefined;
    const restoreMeasuredOffset = !seek && restoreAfterLoad.current && hasMeasuredPage;
    if (appliedSeek.current === seek && !restoreMeasuredOffset) return;
    const frame = requestAnimationFrame(() => {
      if (appliedSeek.current === seek && !restoreAfterLoad.current) return;
      const target = track.current?.querySelector<HTMLElement>(`[data-reader-page="${seek?.page ?? initialPage.current}"]`);
      const root = viewport.current;
      if (!target || !root) return;
      const offset = (seek ? seek.fraction ?? 0 : initialFraction.current) * target.offsetHeight;
      root.scrollTo({ top: target.offsetTop + offset, left: seek?.left ?? 0 });
      programmaticScrollTop.current = root.scrollTop;
      appliedSeek.current = seek;
      if (seek || hasMeasuredPage) restoreAfterLoad.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [initialRatio, seek, locked, viewport]);

  useEffect(() => {
    const root = viewport.current;
    const pages = track.current?.querySelectorAll<HTMLElement>("[data-readable-page]");
    if (!root || !pages) return;
    if (typeof IntersectionObserver === "undefined") {
      setNearby(new Set(numbers.slice(Math.max(0, page - 2), page + 2)));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      setNearby((previous) => {
        const next = new Set(previous);
        for (const entry of entries) {
          const number = Number((entry.target as HTMLElement).dataset.readerPage);
          if (entry.isIntersecting) next.add(number);
          else next.delete(number);
        }
        if (next.size === previous.size && [...next].every((number) => previous.has(number))) return previous;
        return next;
      });
    }, { root, rootMargin: "500px 0px" });
    pages.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [numbers, viewport]);

  useLayoutEffect(() => {
    const flow = track.current;
    const root = viewport.current ?? flow?.closest<HTMLElement>(".reader-viewport");
    if (!root || !flow) return;
    let frame = 0;
    const cancelResumeAdjustment = () => { restoreAfterLoad.current = false; };
    const sync = (turnPage: boolean) => {
      frame = 0;
      const children = flow.children;
      if (!children.length) return;
      const anchor = root.scrollTop + Math.min(root.clientHeight * .28, 140);
      let first = 0;
      let last = children.length - 1;
      while (first < last) {
        const middle = Math.ceil((first + last) / 2);
        if ((children[middle] as HTMLElement).offsetTop <= anchor) first = middle;
        else last = middle - 1;
      }
      const row = children[first] as HTMLElement;
      const selected = Number(row.dataset.readerPage);
      const fraction = Math.max(0, root.scrollTop - row.offsetTop) / Math.max(1, row.offsetHeight);
      onReadingPosition(selected, fraction);
      if (turnPage && selected !== visiblePage.current) onVisiblePage(selected);
    };
    const onScroll = () => {
      if (programmaticScrollTop.current !== null &&
          Math.abs(root.scrollTop - programmaticScrollTop.current) < 1) return;
      programmaticScrollTop.current = null;
      cancelResumeAdjustment();
      if (!frame) frame = requestAnimationFrame(() => sync(true));
    };
    root.addEventListener("scroll", onScroll, { passive: true });
    root.addEventListener("wheel", cancelResumeAdjustment, { passive: true });
    root.addEventListener("touchmove", cancelResumeAdjustment, { passive: true });
    return () => {
      root.removeEventListener("scroll", onScroll);
      root.removeEventListener("wheel", cancelResumeAdjustment);
      root.removeEventListener("touchmove", cancelResumeAdjustment);
      if (frame) {
        cancelAnimationFrame(frame);
        sync(false);
      }
    };
  }, [viewport, onReadingPosition, onVisiblePage]);

  return (
    <div ref={track} className="reader-flow" aria-label="Book pages">
      {numbers.map((number) => (
        <FlowPage
          key={number}
          slug={book.slug}
          number={number}
          view={view}
          load={nearby.has(number)}
          ratio={ratios[number]}
          onPageRatio={recordRatio}
        />
      ))}
      {locked !== null && (
        <div key="locked" className="reader-flow-row reader-flow-locked" data-reader-page={locked}>
          <LockedPage book={book} pageNumber={locked} onBack={onBack} onPay={onPay} />
        </div>
      )}
    </div>
  );
}

const FlowPage = memo(function FlowPage({
  slug, number, view, load, ratio, onPageRatio,
}: {
  slug: string;
  number: number;
  view: ReaderView;
  load: boolean;
  ratio?: number;
  onPageRatio: (pageNumber: number, ratio: number) => void;
}) {
  return (
    <div className="reader-flow-row" data-reader-page={number} data-readable-page aria-hidden={!load || undefined}>
      {load ? (
        <PageCanvas
          url={readerPageUrl(slug, number)}
          pageNumber={number}
          view={view}
          knownRatio={ratio}
          onPageRatio={onPageRatio}
        />
      ) : (
        <PageLoading view={view} ratio={ratio} />
      )}
      <div className="reader-flow-number" aria-hidden="true">{number}</div>
    </div>
  );
});
