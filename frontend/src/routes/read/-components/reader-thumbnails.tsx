import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Tabs } from "@base-ui/react/tabs";
import { BookmarkIcon, FileTextIcon, LayoutGridIcon, ListIcon, LockIcon, PanelLeftIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { BookChapter } from "@/lib/models";
import type { ReaderView } from "../-hooks/use-reader-view";
import { readerPageUrl } from "../-lib/reader-pages";

type ThumbnailProps = {
  slug: string;
  page: number;
  total: number;
  readable: number;
  onGoTo: (page: number) => void;
};

type PagesPanelProps = ThumbnailProps & { bookmarks: readonly number[]; contents: readonly BookChapter[] };
const PAGES_TABS = ["thumbnails", "bookmarks", "contents"] as const;
type PagesTab = typeof PAGES_TABS[number];

function findTile(rail: HTMLOListElement, page: number) {
  return rail.querySelector<HTMLButtonElement>(`[data-thumbnail-page="${page}"]`);
}

function revealTile(rail: HTMLOListElement, tile: HTMLButtonElement) {
  const panel = rail.getBoundingClientRect();
  const thumb = tile.getBoundingClientRect();
  const top = panel.top + rail.clientTop;
  const bottom = top + rail.clientHeight;
  if (thumb.top < top) rail.scrollTop -= top - thumb.top;
  else if (thumb.bottom > bottom) rail.scrollTop += thumb.bottom - bottom;
}

function ReaderThumbnailList({ slug, page, total, readable, onGoTo }: ThumbnailProps) {
  const rail = useRef<HTMLOListElement>(null);
  const [nearby, setNearby] = useState<{ slug: string; pages: ReadonlySet<number> } | null>(null);
  const [focused, setFocused] = useState<number | null>(null);

  useEffect(() => {
    const panel = rail.current;
    if (!panel || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver((entries) => {
      setNearby((previous) => {
        const pages = new Set(previous?.slug === slug ? previous.pages : []);
        for (const entry of entries) {
          const number = Number(entry.target.getAttribute("data-thumbnail-page"));
          if (entry.isIntersecting) pages.add(number);
          else pages.delete(number);
        }
        return { slug, pages };
      });
    }, { root: panel, rootMargin: "96px 0px" });

    panel.querySelectorAll("[data-readable-preview]").forEach((tile) => observer.observe(tile));
    return () => observer.disconnect();
  }, [slug, readable, total]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const panel = rail.current;
      if (!panel) return;
      const tile = findTile(panel, page);
      if (tile) revealTile(panel, tile);
    });
    return () => cancelAnimationFrame(frame);
  }, [slug, page, total]);

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, number: number) {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const panel = rail.current;
    if (!panel) return;
    let target: number;
    switch (event.key) {
      case "ArrowUp": target = number - 1; break;
      case "ArrowDown": target = number + 1; break;
      case "Home": target = 1; break;
      case "End": target = total; break;
      default: return;
    }
    event.preventDefault();
    const next = findTile(panel, Math.max(1, Math.min(total, target)));
    if (next) {
      next.focus({ preventScroll: true });
      revealTile(panel, next);
    }
  }

  return (
    <ol
      ref={rail}
      className="reader-page-list"
      aria-label="Page thumbnails"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null);
      }}
    >
      {Array.from({ length: total }, (_, index) => {
        const number = index + 1;
        const locked = number > readable;
        const preview = !locked && (typeof IntersectionObserver === "undefined"
          ? Math.abs(number - page) < 3
          : nearby?.slug === slug && nearby.pages.has(number));

        return (
          <li key={number}>
            <button
              type="button"
              className="reader-page-thumb"
              aria-label={locked ? `Page ${number}, locked` : `Page ${number}`}
              aria-current={page === number ? "page" : undefined}
              tabIndex={(focused ?? page) === number ? 0 : -1}
              data-thumbnail-page={number}
              data-readable-preview={locked ? undefined : ""}
              onFocus={() => setFocused(number)}
              onKeyDown={(event) => moveFocus(event, number)}
              onClick={() => onGoTo(number)}
            >
              <span className="reader-page-preview" aria-hidden="true">
                {preview ? (
                  <img src={readerPageUrl(slug, number)} alt="" loading="lazy" decoding="async" draggable={false} />
                ) : locked ? (
                  <LockIcon />
                ) : (
                  <FileTextIcon />
                )}
              </span>
              <span className="reader-page-number">{number}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function ReaderContents({ contents, page, readable, onGoTo }: Pick<PagesPanelProps, "contents" | "page" | "readable" | "onGoTo">) {
  if (contents.length === 0) {
    return <p className="reader-panel-empty">No table of contents is available for this book.</p>;
  }

  let active = -1;
  for (const [index, chapter] of contents.entries()) {
    if (chapter.page > page) break;
    if (chapter.page !== contents[active]?.page) active = index;
  }

  return (
    <ol className="reader-panel-list">
      {contents.map((chapter, index) => {
        const locked = chapter.page > readable;
        return (
          <li key={`${chapter.page}:${index}`}>
            <button
              type="button"
              className="reader-panel-entry reader-chapter-entry"
              aria-current={index === active ? "location" : undefined}
              onClick={() => onGoTo(chapter.page)}
            >
              <span>{chapter.title}</span>
              <span className="reader-chapter-details">
                Page {chapter.page}
                {locked && <><LockIcon aria-hidden="true" /><span className="sr-only">Locked</span></>}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export function ReaderPagesPanel({ bookmarks, contents, tab, onTabChange, ...props }: PagesPanelProps & {
  tab?: PagesTab;
  onTabChange?: (tab: PagesTab) => void;
}) {
  return (
    <Tabs.Root
      className="reader-pages-tabs"
      defaultValue="thumbnails"
      value={tab}
      onValueChange={(value) => {
        const selected = PAGES_TABS.find((entry) => entry === value);
        if (selected) onTabChange?.(selected);
      }}
    >
      <Tabs.List className="reader-pages-tab-list" aria-label="Find a book page">
        <Tabs.Tab className="reader-pages-tab" value="thumbnails">
          <LayoutGridIcon aria-hidden="true" />
          <span>Previews</span>
        </Tabs.Tab>
        <Tabs.Tab className="reader-pages-tab" value="bookmarks">
          <BookmarkIcon aria-hidden="true" />
          <span>Bookmarks</span>
        </Tabs.Tab>
        <Tabs.Tab className="reader-pages-tab" value="contents">
          <ListIcon aria-hidden="true" />
          <span>Contents</span>
        </Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel className="reader-pages-tab-panel" value="thumbnails">
        <ReaderThumbnailList {...props} />
      </Tabs.Panel>
      <Tabs.Panel className="reader-pages-tab-panel" value="bookmarks">
        {bookmarks.length === 0 ? (
          <p className="reader-panel-empty">Bookmark a page to find it here.</p>
        ) : (
          <ul className="reader-panel-list">
            {bookmarks.map((number) => {
              const locked = number > props.readable;
              const Icon = locked ? LockIcon : BookmarkIcon;
              return (
                <li key={number}>
                  <button
                    type="button"
                    className="reader-panel-entry"
                    aria-label={locked ? `Page ${number}, locked` : undefined}
                    aria-current={props.page === number ? "page" : undefined}
                    onClick={() => props.onGoTo(number)}
                  >
                    <Icon aria-hidden="true" />
                    <span>Page {number}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Tabs.Panel>
      <Tabs.Panel className="reader-pages-tab-panel" value="contents">
        <ReaderContents contents={contents} page={props.page} readable={props.readable} onGoTo={props.onGoTo} />
      </Tabs.Panel>
    </Tabs.Root>
  );
}

export function MobilePagesButton({ tone, ...props }: PagesPanelProps & { tone: ReaderView["tone"] }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<PagesTab>("thumbnails");

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button variant="ghost" />} className="reader-control gap-1.5 px-2.5">
        <PanelLeftIcon aria-hidden="true" />
        Pages
      </SheetTrigger>
      <SheetContent side="left" className="reader-page-drawer" data-tone={tone}>
        <SheetHeader className="reader-page-drawer-heading">
          <SheetTitle>Pages</SheetTitle>
          <SheetDescription>{props.readable} of {props.total} pages open</SheetDescription>
        </SheetHeader>
        {open && (
          <ReaderPagesPanel
            {...props}
            tab={tab}
            onTabChange={setTab}
            onGoTo={(page) => {
              props.onGoTo(page);
              setOpen(false);
            }}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
