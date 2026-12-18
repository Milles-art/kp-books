import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { currentSessionBinding, localQuery, post } from "@/lib/local-client";
import type { ReaderBook } from "@/lib/models";

function parseBookmarks(value: string | null): number[] {
  try {
    const pages: unknown = JSON.parse(value ?? "null");
    if (!Array.isArray(pages)) return [];
    return [...new Set(pages.filter((page): page is number => Number.isSafeInteger(page) && page > 0))]
      .sort((a, b) => a - b);
  } catch {
    return [];
  }
}

function savedInBrowser(key: string): number[] {
  try {
    return parseBookmarks(localStorage.getItem(key));
  } catch {
    return [];
  }
}

export function usePageBookmarks(book: ReaderBook, scope: string, syncAccount: boolean) {
  const { bookId, slug, totalPages, readablePages } = book;
  const storageKey = `kp-book:page-bookmarks:v1:${encodeURIComponent(scope)}:${encodeURIComponent(slug)}`;
  const [browserBookmarks, setBrowserBookmarks] = useState(() => syncAccount ? [] : savedInBrowser(storageKey));
  useEffect(() => {
    if (syncAccount) return;
    const update = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) setBrowserBookmarks(parseBookmarks(event.newValue));
    };
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, [storageKey, syncAccount]);

  const client = useQueryClient();
  const expectedBinding = currentSessionBinding();
  const options = localQuery(api.reader.getPageBookmarks, { bookId });
  const queryKey = [...options.queryKey, scope];
  const accountBookmarks = useQuery({ ...options, queryKey, enabled: syncAccount && totalPages > 0 });
  const updateBookmark = useMutation({
    mutationFn: ({ page, saved }: { page: number; saved: boolean }) =>
      post<number[]>(api.reader.setPageBookmark.path, { bookId, page, saved }, undefined, expectedBinding),
    onMutate: () => client.cancelQueries({ queryKey }),
    onSuccess: (pages) => client.setQueryData(queryKey, pages),
    onError: (error) => toast.error(errorMessage(error, "Could not update the bookmark.")),
    onSettled: () => { void client.invalidateQueries({ queryKey }); },
  });

  const bookmarks = (syncAccount ? accountBookmarks.data ?? [] : browserBookmarks)
    .filter((page) => page <= totalPages);
  const pending = syncAccount && (accountBookmarks.isPending || updateBookmark.isPending);

  function toggle(page: number) {
    if (pending || page < 1 || page > totalPages) return;
    const saved = !bookmarks.includes(page);
    if (saved && page > readablePages) return;
    if (syncAccount) {
      updateBookmark.mutate({ page, saved });
      return;
    }
    const next = saved
      ? [...browserBookmarks, page].sort((a, b) => a - b)
      : browserBookmarks.filter((number) => number !== page);
    setBrowserBookmarks(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      if (saved) toast.warning("Your browser could only save this bookmark for the current visit.");
    }
  }

  return { bookmarks, pending, toggle };
}
