// The reader API provides page metadata in groups of four.
export const PAGE_WINDOW = 4;

export function windowStart(page: number) {
  return Math.floor((page - 1) / PAGE_WINDOW) * PAGE_WINDOW + 1;
}

export function readerPageUrl(slug: string, page: number) {
  return `/api/local/page/${encodeURIComponent(slug)}/${page}`;
}
