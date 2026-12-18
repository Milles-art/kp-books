import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type TouchEvent } from "react";
import { Link, createFileRoute, notFound, rootRouteId } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeftIcon, FileClockIcon, MaximizeIcon, PanelLeftIcon } from "lucide-react";
import { z } from "zod";
import { api } from "@/lib/api";
import { localQuery } from "@/lib/local-client";
import type { Account, ReaderBook } from "@/lib/models";
import { readerScope, resumeReadingPosition } from "@/lib/reading-position";
import PayDialog from "@/components/pay-dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import LockedPage from "./-components/locked-page";
import PageCanvas, { PageLoading, PageUnavailable } from "./-components/page-canvas";
import { ReaderFullscreenBar, ReaderNavigation, ReaderViewMenu } from "./-components/reader-controls";
import ReaderFlow, { type ReaderSeek } from "./-components/reader-flow";
import { MobilePagesButton, ReaderPagesPanel } from "./-components/reader-thumbnails";
import { usePageBookmarks } from "./-hooks/use-page-bookmarks";
import { useReadingProgress } from "./-hooks/use-reading-progress";
import { useReaderFullscreen } from "./-hooks/use-reader-fullscreen";
import { useReaderGuard } from "./-hooks/use-reader-guard";
import { DEFAULT_READER_VIEW, MIN_ZOOM, useReaderView, type ReaderView } from "./-hooks/use-reader-view";
import { PAGE_WINDOW, windowStart } from "./-lib/reader-pages";
import "./reader.css";

const DESKTOP_READER = "(min-width: 64rem)";
function subscribeToReaderWidth(update: () => void) {
  const media = window.matchMedia(DESKTOP_READER);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}
function isWideReader() {
  return window.matchMedia(DESKTOP_READER).matches;
}

const readerBookQuery = (slug: string) => localQuery(api.reader.getBook, { slug });

export const Route = createFileRoute("/read/$slug")({
  validateSearch: z.object({
    p: z.number().int().min(1).optional().catch(undefined),
    page: z.number().int().min(1).optional().catch(undefined),
  }),
  loader: async ({ context, params, location }) => {
    const options = readerBookQuery(params.slug);
    const explicitPage = "p" in location.search || "page" in location.search;
    const book = explicitPage
      ? await context.queryClient.ensureQueryData(options)
      : await context.queryClient.fetchQuery({ ...options, staleTime: 0 });
    if (!book) throw notFound();
    return { title: book.title };
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `Reading ${loaderData.title} | KP Book` : "Reader | KP Book" },
      { name: "robots", content: "noindex" },
    ],
  }),
  pendingComponent: ReaderSkeleton,
  component: ReaderPage,
});

function ReaderSkeleton() {
  return (
    <div className="reader-shell print:hidden">
      <div className="reader-header min-h-15" />
      <main className="reader-viewport">
        <div className="reader-stage">
          <PageLoading view={DEFAULT_READER_VIEW} />
        </div>
      </main>
    </div>
  );
}

function ReaderPage() {
  const { slug } = Route.useParams();
  const { user, loading } = useAuth();
  const { data: book } = useSuspenseQuery({
    ...readerBookQuery(slug),
    refetchInterval: user?.role === "reader" ? 5000 : false,
  });

  if (!book) throw notFound({ routeId: rootRouteId });
  if (loading) return <ReaderSkeleton />;
  const scope = readerScope(user);
  return <BookReader key={`${scope}:${slug}`} book={book} user={user} scope={scope} />;
}

function BookReader({ book, user, scope }: { book: ReaderBook; user: Account | null; scope: string }) {
  const { slug } = book;
  const { p, page: legacyPage } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [resumed] = useState(() => resumeReadingPosition(book, scope));
  const [view, setView] = useReaderView();
  const [payOpen, setPayOpen] = useState(false);
  const [seek, setSeek] = useState<(ReaderSeek & { slug: string }) | null>(null);
  const wide = useSyncExternalStore(subscribeToReaderWidth, isWideReader, () => false);
  const shell = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  useReaderGuard();

  const total = book.totalPages;
  const explicitPage = p ?? legacyPage;
  const page = Math.min(Math.max(1, explicitPage ?? resumed.page), Math.max(1, total));
  const resumeFraction = page === resumed.page ? resumed.fraction : 0;
  const locked = page > book.readablePages;
  const swipeEnabled = !locked && view.zoom === MIN_ZOOM;
  const captureFullscreenPosition = useCallback(() => {
    const root = viewport.current;
    if (!root || view.layout !== "scroll") return;
    const row = root.querySelector<HTMLElement>(`[data-reader-page="${page}"]`);
    if (!row) return;
    const fraction = Math.min(.99, Math.max(0, (root.scrollTop - row.offsetTop) / Math.max(1, row.offsetHeight)));
    const left = root.scrollLeft;
    return () => setSeek({ slug, page, fraction, left });
  }, [page, slug, view.layout]);
  const fullscreen = useReaderFullscreen(captureFullscreenPosition);
  const previouslyFocused = useRef(false);
  useLayoutEffect(() => {
    const selector = fullscreen.active
      ? "[data-reader-fullscreen-exit]"
      : "[data-reader-fullscreen-enter], .reader-view-trigger";
    if (fullscreen.active || previouslyFocused.current) {
      shell.current?.querySelector<HTMLButtonElement>(selector)?.focus({ preventScroll: true });
    }
    previouslyFocused.current = fullscreen.active;
  }, [fullscreen.active]);

  const syncAccount = user?.role === "reader";
  const { bookmarks, pending: bookmarkPending, toggle: toggleBookmark } = usePageBookmarks(book, scope, syncAccount);
  const bookmarked = bookmarks.includes(page);
  const bookmarkControl = total > 0 && (!locked || bookmarked)
    ? { page, saved: bookmarked, disabled: bookmarkPending, onToggle: () => toggleBookmark(page) }
    : undefined;
  const rememberPosition = useReadingProgress({
    bookId: book.bookId, slug, readablePages: book.readablePages, scope, syncAccount, initial: resumed,
    serverReadAt: book.readingPosition?.readAt ?? 0,
  });
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (explicitPage !== undefined || (syncAccount && !book.lastPage && resumed.readAt === 0)) {
      rememberPosition(page, resumeFraction);
    }
  }, [book.lastPage, explicitPage, page, rememberPosition, resumeFraction, resumed.readAt, syncAccount]);

  const goTo = useCallback((target: number) => {
    if (target < 1 || target > total) return;
    rememberPosition(target, 0);
    if (view.layout === "scroll") setSeek({ slug, page: target });
    if (target !== page) {
      void navigate({ search: { p: target }, replace: true, resetScroll: view.layout === "paged" });
    }
  }, [navigate, page, rememberPosition, slug, total, view.layout]);

  const syncVisiblePage = useCallback((target: number) => {
    void navigate({ search: { p: target }, replace: true, resetScroll: false });
  }, [navigate]);

  function changeView(next: ReaderView) {
    if (next.layout !== view.layout) setSeek(null);
    setView(next);
  }

  useLayoutEffect(() => {
    if (view.layout === "paged") viewport.current?.scrollTo(0, 0);
  }, [slug, page, view.layout]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!total || payOpen || event.defaultPrevented || event.repeat || event.ctrlKey ||
          event.metaKey || event.altKey || event.shiftKey || view.zoom > MIN_ZOOM) return;
      if (event.target instanceof HTMLElement &&
          event.target.closest("input, textarea, select, [contenteditable], [role=dialog], [aria-expanded=true], .reader-popover, .reader-pages-tabs")) return;
      const offset = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      const target = page + offset;
      if (!offset || target < 1 || target > total) return;
      event.preventDefault();
      goTo(target);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goTo, page, total, payOpen, view.zoom]);

  function startSwipe(event: TouchEvent<HTMLElement>) {
    const finger = event.touches[0];
    const control = event.target instanceof HTMLElement && event.target.closest("button, a, input");
    touchStart.current = swipeEnabled && !control && event.touches.length === 1 && finger
      ? { x: finger.clientX, y: finger.clientY } : null;
  }

  function finishSwipe(event: TouchEvent<HTMLElement>) {
    const start = touchStart.current;
    const finger = event.changedTouches[0];
    touchStart.current = null;
    if (!start || !finger || event.touches.length || !swipeEnabled) return;
    const dx = finger.clientX - start.x;
    const dy = finger.clientY - start.y;
    if (Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 1.5) goTo(page + (dx < 0 ? 1 : -1));
  }

  const start = windowStart(page);
  const pages = useQuery({
    ...localQuery(api.reader.getPages, { slug, start }),
    enabled: Boolean(view.layout === "paged" && book && !locked && total > 0),
  });
  const nextStart = start + PAGE_WINDOW;
  useQuery({
    ...localQuery(api.reader.getPages, { slug, start: nextStart }),
    enabled: Boolean(view.layout === "paged" && book && !locked && nextStart <= book.readablePages && page >= nextStart - 2),
  });

  const current = pages.data?.find((item) => item.pageNumber === page);
  const backLink = book.isForSale
    ? { to: "/books/$slug" as const, params: { slug }, label: "Back to book" }
    : book.isAdminPreview
      ? { to: "/admin/books/$id" as const, params: { id: slug }, label: "Back to book settings" }
      : { to: "/library" as const, label: "Back to library" };

  return (
    <div ref={shell} className="reader-shell print:hidden" data-tone={view.tone} data-focus-mode={fullscreen.active}>
      <header className="reader-header" hidden={fullscreen.active}>
        <div className="reader-header-inner">
          <Link
            to={backLink.to}
            params={backLink.params}
            className="reader-control inline-grid shrink-0 place-items-center"
            aria-label={backLink.label}
          >
            <ArrowLeftIcon className="size-5" aria-hidden="true" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-semibold leading-tight sm:text-base" title={book.title}>{book.title}</h1>
            {book.authorName && <p className="reader-subtitle truncate text-xs">{book.authorName}</p>}
          </div>
          {book.isAdminPreview && <span className="reader-subtitle hidden text-xs sm:inline">Admin preview</span>}
          {total > 0 && (wide ? (
            <Button
              variant="ghost"
              className="reader-control gap-1.5 px-3"
              aria-expanded={view.showPages}
              aria-controls={view.showPages ? "reader-page-sidebar" : undefined}
              onClick={() => setView((previous) => ({ ...previous, showPages: !previous.showPages }))}
            >
              <PanelLeftIcon aria-hidden="true" />
              Pages
            </Button>
          ) : (
            <MobilePagesButton
              slug={slug} page={page} total={total} readable={book.readablePages}
              tone={view.tone} bookmarks={bookmarks} contents={book.contents} onGoTo={goTo}
            />
          ))}
          {wide && total > 0 && (
            <Button
              data-reader-fullscreen-enter
              variant="ghost"
              size="icon"
              className="reader-control"
              aria-label="Enter fullscreen reading"
              title="Fullscreen reading"
              onClick={fullscreen.enter}
            >
              <MaximizeIcon aria-hidden="true" />
            </Button>
          )}
          <ReaderViewMenu view={view} onChange={changeView} onFullscreen={total > 0 ? fullscreen.enter : undefined} />
        </div>
      </header>

      <div className="reader-workspace">
        {total > 0 && wide && view.showPages && !fullscreen.active && (
          <aside className="reader-page-sidebar" id="reader-page-sidebar" aria-label="Book pages">
            <h2>Pages</h2>
            <ReaderPagesPanel
              slug={slug} page={page} total={total} readable={book.readablePages}
              bookmarks={bookmarks} contents={book.contents} onGoTo={goTo}
            />
          </aside>
        )}
        <main
          ref={viewport}
          className="reader-viewport focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--reader-accent)]"
          aria-label="Book page"
          tabIndex={0}
          data-scroll-restoration-id="kp-book-reader"
          data-swipe={swipeEnabled}
          data-layout={view.layout}
          onTouchStart={startSwipe}
          onTouchMove={(event) => { if (event.touches.length > 1) touchStart.current = null; }}
          onTouchCancel={() => { touchStart.current = null; }}
          onTouchEnd={finishSwipe}
        >
          {total > 0 && view.layout === "scroll" ? (
            <ReaderFlow
              key={slug}
              book={book}
              page={page}
              viewport={viewport}
              view={view}
              resumeFraction={resumeFraction}
              onReadingPosition={rememberPosition}
              seek={seek?.slug === slug ? seek : null}
              onVisiblePage={syncVisiblePage}
              onBack={() => goTo(book.readablePages)}
              onPay={() => setPayOpen(true)}
            />
          ) : (
            <div className="reader-stage">
              {total === 0 ? (
                <div className="reader-message grid justify-items-center gap-4 rounded-xl border p-6 text-center">
                  <FileClockIcon className="size-7" aria-hidden="true" />
                  <h2 className="text-lg font-semibold">Pages coming soon</h2>
                  <p className="reader-subtitle text-sm">The pages for this book have yet to be uploaded.</p>
                  <Button variant="ghost" className="reader-control px-4" nativeButton={false} render={<Link to="/books" />}>
                    Browse the shelf
                  </Button>
                </div>
              ) : locked ? (
                <LockedPage
                  book={book}
                  pageNumber={page}
                  onBack={() => goTo(book.readablePages)}
                  onPay={() => setPayOpen(true)}
                />
              ) : current ? (
                <PageCanvas key={`${slug}:${page}`} url={current.url} pageNumber={page} view={view} />
              ) : pages.isFetching || pages.isPending ? (
                <PageLoading view={view} />
              ) : (
                <PageUnavailable onRetry={() => void pages.refetch()} />
              )}
            </div>
          )}
        </main>
      </div>

      {fullscreen.active ? (
        <ReaderFullscreenBar
          title={book.title}
          page={page}
          total={total}
          paged={view.layout === "paged"}
          bookmark={bookmarkControl}
          onGoTo={goTo}
          onExit={fullscreen.exit}
        />
      ) : total > 0 && (
        <ReaderNavigation
          page={page} total={total} readable={book.readablePages} tone={view.tone}
          bookmark={bookmarkControl} onGoTo={goTo}
        />
      )}
      <PayDialog bookId={book.bookId} bookTitle={book.title} open={payOpen && book.isForSale} onOpenChange={setPayOpen} />
    </div>
  );
}
