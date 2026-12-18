import { useRef, useState, type FormEvent } from "react";
import { Popover } from "@base-ui/react/popover";
import { BookmarkIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon, MaximizeIcon, MinimizeIcon, MinusIcon, PlusIcon, SlidersHorizontalIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  MAX_ZOOM, MIN_ZOOM, READER_FITS, READER_LAYOUTS, READER_TONES, ZOOM_STEP, type ReaderView,
} from "../-hooks/use-reader-view";

const LAYOUT_LABELS: Record<ReaderView["layout"], string> = { scroll: "Continuous", paged: "Single page" };
const TONE_LABELS: Record<ReaderView["tone"], string> = { dark: "Dark", light: "Light", warm: "Warm" };

const FIT_LABELS: Record<ReaderView["fit"], string> = {
  auto: "Auto",
  page: "Fit page",
  width: "Fit width",
};

export function ReaderViewMenu({ view, onChange, onFullscreen }: {
  view: ReaderView;
  onChange: (view: ReaderView) => void;
  onFullscreen?: () => void;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger
        render={<Button variant="ghost" />}
        className="reader-control reader-view-trigger gap-2 px-3"
        aria-label="Reader display settings"
      >
        <SlidersHorizontalIcon aria-hidden="true" />
        <span>View</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className="z-30" align="end" sideOffset={8} collisionPadding={8}>
          <Popover.Popup className="reader-popover" data-tone={view.tone} initialFocus={false}>
            <Popover.Title className="text-base font-semibold">Reader display</Popover.Title>
            {onFullscreen && (
              <Popover.Close
                render={<Button variant="ghost" />}
                className="reader-control reader-fullscreen-option"
                onClick={onFullscreen}
              >
                <MaximizeIcon aria-hidden="true" />
                Fullscreen reading
              </Popover.Close>
            )}
            <div className="reader-options reader-layout-options" role="group" aria-label="Reading layout">
              {READER_LAYOUTS.map((layout) => (
                <Button
                  key={layout}
                  variant="ghost"
                  className="reader-control text-xs"
                  aria-pressed={view.layout === layout}
                  onClick={() => onChange({ ...view, layout })}
                >
                  {LAYOUT_LABELS[layout]}
                </Button>
              ))}
            </div>
            <div className="reader-options" role="group" aria-label="Page fit">
              {READER_FITS.map((fit) => (
                <Button
                  key={fit}
                  variant="ghost"
                  className="reader-control text-xs"
                  aria-pressed={view.fit === fit}
                  onClick={() => onChange({ ...view, fit, zoom: MIN_ZOOM })}
                >
                  {FIT_LABELS[fit]}
                </Button>
              ))}
            </div>
            <div className="reader-zoom" role="group" aria-label="Page zoom">
              <Button
                variant="ghost" size="icon" className="reader-control" aria-label="Zoom out"
                disabled={view.zoom <= MIN_ZOOM}
                onClick={() => onChange({ ...view, zoom: view.zoom - ZOOM_STEP })}
              >
                <MinusIcon aria-hidden="true" />
              </Button>
              <output aria-live="polite" className="text-sm font-semibold tabular-nums">{view.zoom}%</output>
              <Button
                variant="ghost" size="icon" className="reader-control" aria-label="Zoom in"
                disabled={view.zoom >= MAX_ZOOM}
                onClick={() => onChange({ ...view, zoom: view.zoom + ZOOM_STEP })}
              >
                <PlusIcon aria-hidden="true" />
              </Button>
            </div>
            <div className="reader-options" role="group" aria-label="Reading background">
              {READER_TONES.map((tone) => (
                <Button
                  key={tone}
                  variant="ghost"
                  className="reader-control text-xs"
                  aria-pressed={view.tone === tone}
                  onClick={() => onChange({ ...view, tone })}
                >
                  {TONE_LABELS[tone]}
                </Button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function ReaderNavigation({
  page, total, readable, tone, onGoTo, bookmark,
}: {
  page: number;
  total: number;
  readable: number;
  tone: ReaderView["tone"];
  onGoTo: (page: number) => void;
  bookmark?: ReaderBookmark;
}) {
  return (
    <footer className="reader-footer">
      <Progress
        value={(page / total) * 100}
        aria-label="Reading progress"
        aria-valuetext={`Page ${page} of ${total}`}
        className="reader-progress"
      />
      <div className="reader-navigation">
        <span className="reader-access">{readable >= total ? "All pages open" : `${readable} of ${total} pages open`}</span>
        <nav aria-label="Page navigation" className="reader-page-controls">
          <PageArrow direction="previous" disabled={page <= 1} onClick={() => onGoTo(page - 1)} />
          <PageJump page={page} total={total} tone={tone} onGoTo={onGoTo} />
          <PageArrow direction="next" disabled={page >= total} onClick={() => onGoTo(page + 1)} />
          {bookmark && <PageBookmarkButton {...bookmark} showLabel />}
        </nav>
      </div>
      <span className="sr-only" aria-live="polite">Page {page} of {total}</span>
    </footer>
  );
}

type ReaderBookmark = {
  page: number;
  saved: boolean;
  disabled: boolean;
  onToggle: () => void;
};

function PageBookmarkButton({ page, saved, disabled, onToggle, showLabel }: ReaderBookmark & { showLabel?: boolean }) {
  return (
    <Button
      variant="ghost"
      className="reader-control gap-2 px-2.5"
      aria-label={`Bookmark page ${page}`}
      aria-pressed={saved}
      title={saved ? "Remove bookmark" : "Bookmark this page"}
      disabled={disabled}
      onClick={onToggle}
    >
      <BookmarkIcon className={saved ? "fill-current" : undefined} aria-hidden="true" />
      {showLabel && <span className="hidden sm:inline">Bookmark</span>}
    </Button>
  );
}

function PageArrow({ direction, disabled, onClick }: {
  direction: "previous" | "next";
  disabled: boolean;
  onClick: () => void;
}) {
  const previous = direction === "previous";
  const Icon = previous ? ChevronLeftIcon : ChevronRightIcon;
  return (
    <Button
      variant="ghost" size="icon" className="reader-control"
      aria-label={previous ? "Previous page" : "Next page"}
      disabled={disabled} onClick={onClick}
    >
      <Icon className="size-5" aria-hidden="true" />
    </Button>
  );
}

export function ReaderFullscreenBar({ title, page, total, paged, onGoTo, onExit, bookmark }: {
  title: string;
  page: number;
  total: number;
  paged: boolean;
  onGoTo: (page: number) => void;
  onExit: () => void;
  bookmark?: ReaderBookmark;
}) {
  return (
    <footer className="reader-fullscreen-bar">
      <h1 className="sr-only">{title}</h1>
      {paged && total > 0 && (
        <nav aria-label="Page navigation" className="reader-page-controls">
          <PageArrow direction="previous" disabled={page <= 1} onClick={() => onGoTo(page - 1)} />
          <span className="reader-subtitle text-xs tabular-nums" aria-live="polite">{page} of {total}</span>
          <PageArrow direction="next" disabled={page >= total} onClick={() => onGoTo(page + 1)} />
        </nav>
      )}
      <div className="ml-auto flex items-center gap-2">
        {bookmark && <PageBookmarkButton {...bookmark} />}
        <Button
          data-reader-fullscreen-exit
          variant="ghost"
          className="reader-control gap-2 px-3"
          aria-label="Exit fullscreen reading"
          onClick={onExit}
        >
          <MinimizeIcon aria-hidden="true" />
          Exit
        </Button>
      </div>
    </footer>
  );
}

function PageJump({
  page, total, tone, onGoTo,
}: {
  page: number;
  total: number;
  tone: ReaderView["tone"];
  onGoTo: (page: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState(String(page));
  const input = useRef<HTMLInputElement>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selected = input.current?.valueAsNumber;
    if (selected === undefined || !Number.isInteger(selected) || selected < 1 || selected > total) return;
    onGoTo(selected);
    setOpen(false);
  }

  return (
    <Popover.Root open={open} onOpenChange={(next) => {
      if (next) setTarget(String(page));
      setOpen(next);
    }}>
      <Popover.Trigger
        render={<Button variant="ghost" />}
        className="reader-control min-w-28 gap-2 px-3 tabular-nums"
        aria-label={`Go to page. Page ${page} of ${total}`}
      >
        Page {page} of {total}
        <ChevronUpIcon className="size-3.5" aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className="z-30" side="top" sideOffset={10} collisionPadding={8}>
          <Popover.Popup className="reader-popover" data-tone={tone} initialFocus={input}>
            <Popover.Title className="text-base font-semibold">Go to page</Popover.Title>
            <form className="flex items-end gap-2" onSubmit={submit}>
              <label className="grid flex-1 gap-1.5 text-sm">
                Page number
                <input
                  ref={input}
                  className="reader-input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={total}
                  step={1}
                  required
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                  onFocus={(event) => event.currentTarget.select()}
                />
              </label>
              <Button type="submit" variant="ghost" className="reader-control reader-primary px-4">Go</Button>
            </form>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
