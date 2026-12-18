import type { Account, ReaderBook, ReadingPosition } from "./models";

function storageKey(scope: string, slug: string) {
  return `kp-book:reading-position:v1:${encodeURIComponent(scope)}:${encodeURIComponent(slug)}`;
}

export function readerScope(user: Account | null) {
  return user ? `account:${user.id}` : "guest";
}

export function localReadingPosition(scope: string, slug: string): ReadingPosition | null {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey(scope, slug)) ?? "null") as ReadingPosition | null;
    if (!data || !Number.isSafeInteger(data.page) || data.page < 1 ||
        !Number.isFinite(data.fraction) || data.fraction < 0 || data.fraction >= 1 ||
        !Number.isSafeInteger(data.readAt) || data.readAt <= 0) return null;
    return data;
  } catch {
    return null;
  }
}

export function storeReadingPosition(scope: string, slug: string, position: ReadingPosition) {
  try {
    localStorage.setItem(storageKey(scope, slug), JSON.stringify(position));
  } catch {
    // Account sync is still available when the browser blocks local storage.
  }
}

export function resumeReadingPosition(book: ReaderBook, scope: string): ReadingPosition {
  const local = localReadingPosition(scope, book.slug);
  const remote = book.readingPosition ?? (book.lastPage ? { page: book.lastPage, fraction: 0, readAt: 0 } : null);
  const latest = local && (!remote || local.readAt >= remote.readAt) ? local : remote;
  const lastReadable = Math.max(1, Math.min(book.totalPages, book.readablePages));
  if (!latest) return { page: 1, fraction: 0, readAt: 0 };
  return latest.page > lastReadable ? { page: lastReadable, fraction: 0, readAt: 0 } : latest;
}
