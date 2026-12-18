const crypto = require("node:crypto");
const { amountToReach, pagesOpenedByPayment } = require("./pricing.mjs");
const { check } = require("./http");

const PAGE_WINDOW = 4;

function publicBook(store, book) {
  const author = store.authors.find((entry) => entry.slug === book.authorSlug);
  return {
    _id: book.slug,
    slug: book.slug,
    title: book.title,
    subtitle: book.subtitle || "",
    blurb: book.blurb || "",
    description: book.description ?? book.blurb ?? "",
    genre: book.genre || "",
    language: book.language || "",
    publishedYear: book.publishedYear,
    featured: Boolean(book.featured),
    isNew: Boolean(book.isNew),
    sampleTitle: book.sampleTitle || "",
    ...pricing(book),
    coverUrl: book.cover || null,
    author: author ? { slug: author.slug, name: author.name, role: author.role || "" } : null,
  };
}

function publicAuthor(author) {
  return {
    _id: author.slug, slug: author.slug, name: author.name, role: author.role || "",
    location: author.location || "", bio: author.bio || [], portraitUrl: author.portrait || null,
  };
}

function published(store) {
  return store.books.filter((book) => book.status === "published");
}

function pricing(book) {
  const pageCount = book.pagesUploaded > 0 ? book.pagesUploaded : book.pageCount;
  return {
    pageCount,
    priceTzs: book.access.priceTzs,
    minPaymentTzs: book.access.minPaymentTzs,
    samplePages: Math.min(book.access.samplePages, pageCount),
    blockSize: book.access.blockSize,
  };
}

function saleTerms(book) {
  const terms = pricing(book);
  const pages = Object.entries(book.pageImages ?? {}).sort(([a], [b]) => Number(a) - Number(b));
  const editionId = crypto.createHash("sha256").update(JSON.stringify([book.slug, terms.pageCount, pages])).digest("hex");
  return { ...terms, editionId };
}

function accessFor(store, userId, bookSlug) {
  return store.bookAccess?.find((row) => row.userId === userId && row.bookSlug === bookSlug) ?? null;
}

// paidTzs remains the total credit which unlocks pages. Cash and gifts are
// tracked separately. Backfill the breakdown from legacy grant records when read.
function creditBreakdown(store, userId, bookSlug) {
  const access = accessFor(store, userId, bookSlug);
  if (!access) return { paidTzs: 0, cashPaidTzs: 0, grantedTzs: 0 };
  const paidTzs = access?.paidTzs ?? 0;
  const grantedTzs = Number.isSafeInteger(access.grantedTzs) ? access.grantedTzs : Math.min(paidTzs,
    store.orders.filter((order) => order.userId === userId && order.bookSlug === bookSlug &&
      order.source === "admin_grant" && ["paid", "completed"].includes(order.status))
      .reduce((total, order) => total + order.amountTzs, 0));
  const cashPaidTzs = Number.isSafeInteger(access?.cashPaidTzs) ? access.cashPaidTzs : paidTzs - grantedTzs;
  return { paidTzs, cashPaidTzs, grantedTzs };
}

function bookTermsLocked(store, book) {
  return store.orders.some((order) => order.userId && order.bookSlug === book.slug && ["pending", "paid", "completed"].includes(order.status)) ||
    (store.bookAccess ?? []).some((row) => row.bookSlug === book.slug && hasPurchasedAccess(store, book, row.userId));
}

function readablePages(book, access, admin = false) {
  const total = (book.pagesUploaded ?? 0);
  if (admin || (access && access.paidTzs >= book.access.priceTzs)) return total;
  return Math.min(total, Math.max(book.access.samplePages, access?.openPages ?? 0));
}

function hasPurchasedAccess(store, book, userId) {
  const access = accessFor(store, userId, book.slug);
  return Boolean(access && (access.paidTzs > 0 || access.openPages > pricing(book).samplePages));
}

function canReadBook(store, book, user) {
  return book.status === "published" || (book.status === "draft" && ((user?.role === "admin" && user.permissions?.includes("catalog")) ||
    (user?.role === "reader" && hasPurchasedAccess(store, book, user.id))));
}

function readerBook(store, slug, user) {
  const admin = user?.role === "admin" && user.permissions?.includes("catalog");
  const book = store.books.find((entry) => entry.slug === slug && canReadBook(store, entry, user));
  if (!book) return null;
  const by = store.authors.find((entry) => entry.slug === book.authorSlug);
  const access = accessFor(store, user?.id, slug);
  const totalPages = (book.pagesUploaded ?? 0);
  const readable = readablePages(book, access, admin);
  const credit = creditBreakdown(store, user?.id, slug);
  const paidTzs = credit.paidTzs;
  const terms = pricing(book);
  const isForSale = book.status === "published";
  const nextStepTzs = isForSale && readable < totalPages ? amountToReach(terms, paidTzs, readable + 1) : null;
  return {
    bookId: slug, slug, title: book.title, authorName: by?.name ?? null, coverUrl: book.cover || null,
    totalPages, samplePages: Math.min(terms.samplePages, totalPages), readablePages: readable,
    contents: book.contents ?? [],
    isForSale,
    ...credit, priceTzs: terms.priceTzs, minPaymentTzs: terms.minPaymentTzs, blockSize: terms.blockSize,
    nextStepTzs, nextStepPages: nextStepTzs ? pagesOpenedByPayment(terms, paidTzs + nextStepTzs) - readable : 0,
    isAdminPreview: admin, lastPage: access?.lastPage ?? null,
    readingPosition: access?.lastPage ? {
      page: access.lastPage, fraction: access.lastPageFraction ?? 0, readAt: access.lastReadAt ?? 0,
    } : null,
  };
}

function readerPages(store, slug, start, user) {
  check(Number.isSafeInteger(start) && start > 0, 400, "Invalid start page.");
  const info = readerBook(store, slug, user);
  if (!info) return [];
  const book = store.books.find((entry) => entry.slug === slug);
  const end = Math.min(start + PAGE_WINDOW - 1, info.readablePages);
  const result = [];
  for (let pageNumber = start; pageNumber <= end; pageNumber++) {
    if (book.pageImages?.[pageNumber]) {
      result.push({ pageNumber, url: `/api/local/page/${encodeURIComponent(slug)}/${pageNumber}` });
    }
  }
  return result;
}

function library(store, user) {
  if (!user) return [];
  return (store.bookAccess ?? []).filter((row) => row.userId === user.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((row) => {
      const item = readerBook(store, row.bookSlug, user);
      if (!item) return null;
      if (item.totalPages > 0) return { ...item, pagesReady: true };
      const book = store.books.find((entry) => entry.slug === row.bookSlug);
      return {
        ...item,
        pagesReady: false,
        totalPages: pricing(book).pageCount,
        readablePages: Math.min(pricing(book).pageCount, Math.max(book.access.samplePages, row.openPages)),
      };
    })
    .filter(Boolean);
}

function updateAccess(store, userId, bookSlug, changes) {
  store.bookAccess ??= [];
  const previous = accessFor(store, userId, bookSlug);
  if (previous) Object.assign(previous, changes, { updatedAt: new Date().toISOString() });
  else store.bookAccess.push({
    userId, bookSlug, paidTzs: 0, openPages: 0, ...changes, updatedAt: new Date().toISOString(),
  });
}

module.exports = {
  accessFor, bookTermsLocked, canReadBook, creditBreakdown, hasPurchasedAccess, library, pricing, publicAuthor, publicBook, published, readerBook, readerPages, saleTerms, updateAccess,
};
