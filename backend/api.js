const { load, loadReadOnly, save } = require("./store");
const { account, adminLogin, adminLoginFromControl, readerLogin, readerRegister, readerVerify, readerResend, readerRecover, readerReset,
  adminStepUp, requireAdminPermission, prepareReaderPassword, logout } = require("./accounts");
const { runAdmin } = require("./admin-api");
const media = require("./media");
const { addOrder, orderInstructions, readerOrderView, paymentOptions } = require("./orders");
const {
  accessFor, canReadBook, creditBreakdown, library, pricing, publicAuthor, publicBook, published, readerBook, readerPages, updateAccess,
} = require("./catalog");
const { HttpError, check, checkOrigin, parseObject, readBytes, sendJson } = require("./http");
const { admitAccount } = require("./request-limits");

const PREFIX = "/api/local/";

const SESSION_FREE = new Set(["session", "session/admin", "session/login", "session/register", "session/verify",
  "session/resend", "session/recover", "session/reset", "settings", "books", "books/detail", "authors", "authors/detail"]);

function requireSessionBinding(req, operation, user) {
  if (SESSION_FREE.has(operation) || operation.startsWith("page/") || operation.startsWith("media/")) return;
  if (req.headers["x-kp-session"] !== (user?.sessionBinding ?? "guest")) {
    const error = new HttpError(409, "Your account session changed. Please refresh and try again.");
    error.code = "SESSION_CHANGED";
    throw error;
  }
}

function authorizeAdmin(req, user, operation) {
  const area = operation.split("/")[1];
  const permission = { overview: "overview", books: "catalog", authors: "catalog", media: "catalog",
    readers: "readers", settings: "settings", orders: "finance" }[area];
  check(permission, 404, "Unknown admin endpoint.");
  requireAdminPermission(req, user, permission);
}

function publicSettings(settings) {
  const { siteName, tagline, contactEmail, contactPhone, location, currency, minPaymentTzs, paymentsEnabled } = settings;
  return { siteName, tagline, contactEmail, contactPhone, location, currency, minPaymentTzs,
    paymentsEnabled: paymentsEnabled !== false && typeof settings.paymentInstructions === "string" && Boolean(settings.paymentInstructions.trim()) };
}

function savedBooks(store, user) {
  if (!user) return [];
  return (store.savedBooks ?? []).filter((row) => row.userId === user.id)
    .map((row) => published(store).find((book) => book.slug === row.bookSlug)).filter(Boolean);
}

function requirePublished(store, slug) {
  const book = published(store).find((entry) => entry.slug === slug);
  check(book, 404, "Book not found.");
  return book;
}

function bookmarksForBook(store, user, book) {
  if (user?.role !== "reader" || !book) return [];
  return (store.pageBookmarks ?? [])
    .filter((row) => row.userId === user.id && row.bookSlug === book.slug && row.page <= book.totalPages)
    .map((row) => row.page)
    .sort((a, b) => a - b);
}

const reads = {
  session: ({ user }) => ({ user, binding: user?.sessionBinding ?? "guest" }),
  settings: ({ store }) => publicSettings(store.settings),
  books: ({ store }) => published(store).map((book) => publicBook(store, book)),
  "books/detail": ({ store, args }) => {
    const books = published(store);
    const book = books.find((entry) => entry.slug === args.slug);
    return book ? {
      ...publicBook(store, book),
      moreByAuthor: books.filter((entry) => entry !== book && entry.authorSlug === book.authorSlug)
        .slice(0, 4).map((entry) => publicBook(store, entry)),
    } : null;
  },
  authors: ({ store }) => {
    const books = published(store);
    return store.authors.filter((author) => !author.archived).map((author) => ({
      ...publicAuthor(author),
      bookCount: books.filter((book) => book.authorSlug === author.slug).length,
    }));
  },
  "authors/detail": ({ store, args }) => {
    const author = store.authors.find((entry) => entry.slug === args.slug && !entry.archived);
    return author ? {
      ...publicAuthor(author),
      books: published(store).filter((book) => book.authorSlug === author.slug).map((book) => publicBook(store, book)),
    } : null;
  },
  "reader/book": ({ store, args, user }) => readerBook(store, args.slug, user),
  "reader/pages": ({ store, args, user }) => readerPages(store, args.slug, args.start, user),
  "reader/bookmarks": ({ store, args, user }) => bookmarksForBook(store, user, readerBook(store, args.bookId, user)),
  saved: ({ store, user }) => savedBooks(store, user).map((book) => publicBook(store, book)),
  "saved/ids": ({ store, user }) => savedBooks(store, user).map((book) => book.slug),
  library: ({ store, user }) => library(store, user),
  "payments/quote": ({ store, args, user }) => {
    const book = published(store).find((entry) => entry.slug === args.bookId);
    if (!book) return null;
    const access = accessFor(store, user?.id, book.slug);
    return { pricing: pricing(book), ...creditBreakdown(store, user?.id, book.slug), openPages: access?.openPages ?? 0,
      ...paymentOptions(store) };
  },
  "payments/orders": ({ store, args, user }) => {
    if (user?.role !== "reader") return [];
    const orders = store.orders.filter((order) => order.userId === user.id && order.bookSlug === args.bookId);
    return [...orders.filter((order) => order.status === "pending"), ...orders.filter((order) => order.status !== "pending").slice(0, 5)]
      .map((order) => readerOrderView(store, order));
  },
};

const writes = {
  "session/admin": ({ req, res, store, args }) => adminLogin(req, res, store, args),
  "session/login": ({ req, res, store, args }) => readerLogin(req, res, store, args),
  "session/register": ({ req, res, store, args }) => readerRegister(req, res, store, args),
  "session/verify": ({ req, res, store, args }) => readerVerify(req, res, store, args),
  "session/resend": ({ req, res, store, args }) => readerResend(req, res, store, args),
  "session/recover": ({ req, res, store, args }) => readerRecover(req, res, store, args),
  "session/reset": ({ req, res, store, args }) => readerReset(req, res, store, args),
  "session/step-up": ({ req, res, store, args }) => adminStepUp(req, res, store, args),
  "session/logout": ({ req, res }) => logout(req, res),
  "reader/bookmarks/update": ({ store, args, user }) => {
    const { bookId, page, saved } = args;
    const info = readerBook(store, bookId, user);
    check(info, 404, "Book not found.");
    check(typeof saved === "boolean", 400, "Choose whether to save the bookmark.");
    const limit = saved ? info.readablePages : info.totalPages;
    check(Number.isSafeInteger(page) && page >= 1 && page <= limit, 400, "This page is unavailable.");

    store.pageBookmarks ??= [];
    const index = store.pageBookmarks.findIndex((row) =>
      row.userId === user.id && row.bookSlug === bookId && row.page === page);
    if (saved !== (index >= 0)) {
      if (saved) store.pageBookmarks.push({ userId: user.id, bookSlug: bookId, page });
      else store.pageBookmarks.splice(index, 1);
      save(store);
    }
    return bookmarksForBook(store, user, info);
  },
  "saved/toggle": ({ store, args, user }) => {
    requirePublished(store, args.bookId);
    store.savedBooks ??= [];
    const index = store.savedBooks.findIndex((row) => row.userId === user.id && row.bookSlug === args.bookId);
    if (index < 0) store.savedBooks.unshift({ userId: user.id, bookSlug: args.bookId });
    else store.savedBooks.splice(index, 1);
    save(store);
    return index < 0;
  },
  "library/progress": ({ store, args, user }) => {
    const info = readerBook(store, args.bookId, user);
    check(info && Number.isSafeInteger(args.page) && args.page >= 1 && args.page <= info.readablePages,
      400, "This page is unavailable.");
    const fraction = args.fraction ?? 0;
    const now = Date.now();
    const observedAt = args.readAt ?? now;
    check(Number.isFinite(fraction) && fraction >= 0 && fraction < 1 &&
      Number.isSafeInteger(observedAt) && observedAt > 0, 400, "Invalid reading position.");
    const readAt = Math.min(observedAt, now);
    if (info.readingPosition && info.readingPosition.readAt > readAt) return info.readingPosition;
    if (info.readingPosition?.page === args.page && info.readingPosition.fraction === fraction) return info.readingPosition;

    updateAccess(store, user.id, args.bookId, {
      lastPage: args.page, lastPageFraction: fraction, lastReadAt: readAt,
    });
    save(store);
    return { page: args.page, fraction, readAt };
  },
  "payments/orders": ({ store, args, user }) => {
    const book = requirePublished(store, args.bookId);
    const reader = store.users.find((entry) => entry.id === user.id);
    check(reader, 401, "Sign in with a reader account.");
    const previousCount = store.orders.length;
    const order = addOrder(store, reader, book, args.amountTzs);
    if (store.orders.length !== previousCount) save(store);
    return { orderId: order.id, reference: order.reference, amountTzs: order.amountTzs, paymentInstructions: orderInstructions(order) };
  },
};

async function servePage(res, route, store, user) {
  const [slug, rawPage, extra] = route.split("/");
  const page = Number(rawPage);
  check(!extra && Number.isSafeInteger(page) && page >= 1, 404, "Page not found.");
  const bookSlug = decodeURIComponent(slug);
  const info = readerBook(store, bookSlug, user);
  check(info && page <= info.readablePages, 404, "Page not found.");
  const book = store.books.find((entry) => entry.slug === bookSlug);
  return media.servePage(res, book.pageImages?.[page], user);
}

function servePublicMedia(res, route, store, user) {
  const url = PREFIX + "media/" + route;
  check(!media.isPageImage(store, route), 404, "Image not found.");
  const cover = store.books.some((book) => book.cover === url &&
    (canReadBook(store, book, user) || (user?.role === "admin" && user.permissions?.includes("catalog"))));
  const portrait = store.authors.some((author) => author.portrait === url && (!author.archived || (user?.role === "admin" && user.permissions?.includes("catalog"))));
  check(cover || portrait, 404, "Image not found.");
  return media.serve(res, route);
}

async function handle(req, res, url) {
  try {
    check(url.pathname.startsWith(PREFIX), 404, "Unknown endpoint.");
    const path = url.pathname.slice(PREFIX.length);
    const { method } = req;
    check(method === "GET" || method === "POST", 405, "Method not allowed.");
    if (path === "session/control" && method === "POST") {
      const { publicHosting } = require("./security");
      const directory = process.env.KP_LOCAL_SSO_DIR;
      check(!publicHosting && directory, 404, "Unknown endpoint.");
      const { ORIGIN, redeem } = require("../../KP Control/local-sso/redeem.cjs");
      check(req.headers.host === "localhost:4175" && req.headers.origin === ORIGIN, 403, "Cross-origin request rejected.");
      check(req.headers["content-type"]?.split(";")[0] === "application/x-www-form-urlencoded", 415, "Expected a form post.");
      const body = new URLSearchParams((await readBytes(req, 512)).toString("utf8"));
      const grant = redeem(directory, "kp-books", body.get("code"));
      check(grant, 403, "Open this panel again from KP Control.");
      adminLoginFromControl(req, res, grant);
      return res.writeHead(303, { Location: grant.returnTo, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" }).end();
    }
    if (method === "POST") checkOrigin(req);
    if (path === "admin/media" && method === "POST") {
      const user = account(req, loadReadOnly());
      requireSessionBinding(req, path, user);
      authorizeAdmin(req, user, path);
      if (!admitAccount(req, res, user, path)) return;
      return sendJson(res, 201, await media.upload(req));
    }

    // Parse the request before reading the store. All JSON mutations then finish
    // synchronously in this process, so another request cannot overwrite their snapshot.
    const params = method === "GET" ? url.searchParams.get("args") ?? "{}"
      : (await readBytes(req, 128 * 1024)).toString("utf8");
    const args = parseObject(params);
    let store = method === "GET" ? loadReadOnly() : load();
    let user = account(req, store);
    requireSessionBinding(req, path, user);
    if (!admitAccount(req, res, user, path)) return;
    if (method === "GET" && path.startsWith("page/")) return await servePage(res, path.slice(5), store, user);
    if (method === "GET" && path.startsWith("media/")) return servePublicMedia(res, path.slice(6), store, user);
    let preparedCredential;
    if (path.startsWith("admin/")) {
      authorizeAdmin(req, user, path);
      if (method === "POST" && ["admin/readers/create", "admin/readers/update"].includes(path) && args.password) {
        preparedCredential = await prepareReaderPassword(args.password);
        store = load();
        user = account(req, store);
        requireSessionBinding(req, path, user);
        authorizeAdmin(req, user, path);
      }
      return sendJson(res, 200, runAdmin(path, method, { req, res, store, args, user, preparedCredential }));
    }

    const operations = method === "GET" ? reads : writes;
    check(Object.hasOwn(operations, path), 404, "Unknown endpoint.");
    if (method === "POST" && !path.startsWith("session/")) {
      check(user?.role === "reader", 401, "Sign in with a reader account.");
    }
    return sendJson(res, 200, await operations[path]({ req, res, store, args, user }));
  } catch (error) {
    if (res.headersSent || res.destroyed) return res.destroy();
    if (error instanceof HttpError || (Number.isInteger(error.status) && error.status >= 400 && error.status < 500)) {
      return sendJson(res, error.status, { error: error.message, ...(error.code ? { code: error.code } : {}) });
    }
    if (error instanceof URIError) return sendJson(res, 400, { error: "Invalid URL." });
    console.error(error);
    return sendJson(res, 500, { error: "The local server could not complete the request." });
  }
}

module.exports = { handle };
