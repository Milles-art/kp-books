import { useCallback, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { currentSessionBinding, localQuery, post } from "@/lib/local-client";
import type { ReaderBook, ReadingPosition } from "@/lib/models";
import { storeReadingPosition } from "@/lib/reading-position";

export function useReadingProgress({
  bookId, slug, readablePages, scope, syncAccount, initial, serverReadAt,
}: {
  bookId: ReaderBook["bookId"];
  slug: string;
  readablePages: number;
  scope: string;
  syncAccount: boolean;
  initial: ReadingPosition;
  serverReadAt: number;
}) {
  const queryClient = useQueryClient();
  const expectedBinding = currentSessionBinding();
  const latest = useRef(initial);
  const pending = useRef<ReadingPosition | null>(
    syncAccount && initial.readAt > serverReadAt ? initial : null,
  );
  const timer = useRef<number | undefined>(undefined);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const position = pending.current;
    if (!syncAccount || !position) return;
    pending.current = null;
    void post<ReadingPosition>(api.library.saveProgress.path, { bookId, ...position }, { keepalive: true }, expectedBinding)
      .then((saved) => {
        queryClient.setQueryData<ReaderBook | null>(localQuery(api.reader.getBook, { slug }).queryKey, (book) =>
          book && (!book.readingPosition || book.readingPosition.readAt <= saved.readAt)
            ? { ...book, lastPage: saved.page, readingPosition: saved }
            : book);
        void queryClient.invalidateQueries({ queryKey: ["kp", "library"] });
      })
      .catch(() => {
        // A later scroll or tab close can retry after a connection problem.
        if (!pending.current && latest.current === position) pending.current = position;
      });
  }, [bookId, queryClient, slug, syncAccount, expectedBinding]);

  const remember = useCallback((page: number, offset: number) => {
    if (page < 1 || page > readablePages) return;
    const fraction = Math.max(0, Math.min(.99, Math.round(offset * 100) / 100));
    if (latest.current.page === page && latest.current.fraction === fraction && latest.current.readAt > 0) return;
    const position = { page, fraction, readAt: Math.max(Date.now(), latest.current.readAt + 1) };
    latest.current = position;
    storeReadingPosition(scope, slug, position);
    if (syncAccount) {
      pending.current = position;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, 1200);
    }
  }, [flush, readablePages, scope, slug, syncAccount]);

  useEffect(() => {
    if (pending.current) timer.current = window.setTimeout(flush, 1200);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    window.addEventListener("online", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("online", flush);
      flush();
    };
  }, [flush]);

  return remember;
}
