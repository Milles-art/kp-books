const crypto = require("node:crypto");
const { check } = require("./http");
const { save, log } = require("./store");
const { bookTermsLocked, hasPurchasedAccess, pricing, publicBook, saleTerms } = require("./catalog");
const { requireMedia } = require("./media");
const { createReader, editReader } = require("./accounts");
const { addDemoOrder, getOrder, grantAccess, markFailed, markPaid, orderView, paymentOptions, readerFinancialStats, refundOrder } = require("./orders");

const uploads = new Map();
const MAX_PAGES = 2000;

function text(value, name, max, required = false) {
  check(typeof value === "string", 400, `${name} must be text.`);
  const clean = value.trim();
  check((!required || clean.length > 0) && clean.length <= max, 400, `Check the length of ${name.toLowerCase()}.`);
  return clean;
}

function whole(value, name, min, max = 100_000_000) {
  check(Number.isSafeInteger(value) && value >= min && value <= max, 400, `${name} must be a whole number from ${min} to ${max}.`);
  return value;
}

function pdfContents(entries, pageCount) {
  check(Array.isArray(entries) && entries.length <= 150, 400, "Upload up to 150 contents entries.");
  return entries.map((entry) => ({
    title: text(entry?.title, "Chapter title", 160, true),
    page: whole(entry?.page, "Chapter page", 1, pageCount),
  })).sort((a, b) => a.page - b.page);
}

function uniqueSlug(input, entries, fallback) {
  const base = input.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 75) || fallback;
  let slug = base;
  for (let suffix = 2; entries.some((entry) => entry.slug === slug); suffix++) slug = `${base}-${suffix}`;
  return slug;
}

function bookFields(store, args, book) {
  const title = text(args.title, "Title", 200, true);
  const priceTzs = whole(args.priceTzs, "Price", 1);
  const pageCount = book?.pagesUploaded || whole(args.pageCount, "Page count", 1, MAX_PAGES);
  const author = store.authors.find((entry) => entry.slug === args.authorId && !entry.archived);
  check(author, 400, "Choose an existing author.");
  check(args.status === "draft" || args.status === "published", 400, "Invalid publication status.");
  return {
    title, authorSlug: author.slug,
    subtitle: text(args.subtitle, "Subtitle", 200),
    blurb: text(args.blurb, "Blurb", 1000, true),
    description: text(args.description, "Description", 20_000),
    genre: text(args.genre, "Genre", 100, true),
    language: text(args.language, "Language", 100, true),
    publishedYear: whole(args.publishedYear, "Year", 1, 9999),
    sampleTitle: text(args.sampleTitle, "Sample title", 200),
    featured: args.featured === true, isNew: args.isNew === true,
    status: args.status, pageCount,
    access: {
      priceTzs,
      minPaymentTzs: whole(args.minPaymentTzs, "Minimum payment", 1, priceTzs),
      samplePages: whole(args.samplePages, "Free pages", 0, pageCount),
      blockSize: whole(args.blockSize, "Pages per block", 1, MAX_PAGES),
    },
  };
}

function adminBook(store, book) {
  return {
    ...book,
    pageImages: undefined,
    ...pricing(book),
    description: publicBook(store, book).description,
    subtitle: book.subtitle || "",
    blurb: book.blurb || "",
    sampleTitle: book.sampleTitle || "",
    _id: book.slug,
    authorId: book.authorSlug,
    authorName: store.authors.find((author) => author.slug === book.authorSlug)?.name ?? "Unknown",
    pagesUploaded: book.pagesUploaded || 0,
    coverUrl: book.cover || null,
    coverDisplayUrl: book.cover || null,
    termsLocked: bookTermsLocked(store, book),
    editionId: saleTerms(book).editionId,
  };
}

function authorFields(args) {
  check(Array.isArray(args.bio) && args.bio.length <= 40, 400, "Enter up to 40 bio paragraphs.");
  return {
    name: text(args.name, "Name", 150, true),
    role: text(args.role, "Role", 150),
    location: text(args.location, "Location", 150),
    bio: args.bio.map((entry) => text(entry, "Bio paragraph", 4000)).filter(Boolean),
  };
}

function bookFor(store, id) {
  const book = store.books.find((entry) => entry.slug === id && entry.status !== "archived");
  check(book, 404, "Book not found.");
  return book;
}

function authorFor(store, id) {
  const author = store.authors.find((entry) => entry.slug === id && !entry.archived);
  check(author, 404, "Author not found.");
  return author;
}

function getUpload(book, id) {
  const current = uploads.get(book.slug);
  check(current && current.id === id && current.expires > Date.now(), 409, "The upload expired or was replaced. Start again.");
  return current;
}

const adminReads = {
  "admin/overview": ({ store }) => {
    const books = store.books.filter((book) => book.status !== "archived");
    return {
      books: books.length,
      published: books.filter((book) => book.status === "published").length,
      withPages: books.filter((book) => book.pagesUploaded > 0).length,
      authors: store.authors.filter((author) => !author.archived).length,
      readers: store.users.length,
      pendingOrders: store.orders.filter((order) => order.status === "pending").length,
      activity: store.activity.slice(0, 15),
    };
  },
  "admin/books": ({ store }) => store.books.filter((book) => book.status !== "archived").map((book) => adminBook(store, book)),
  "admin/books/detail": ({ store, args }) => adminBook(store, bookFor(store, args.id)),
  "admin/authors": ({ store }) => store.authors.filter((author) => !author.archived).map((author) => ({
    ...author, _id: author.slug, portraitDisplayUrl: author.portrait || null,
  })),
  "admin/readers": ({ store }) => store.users.map((reader) => ({
    id: reader.id,
    name: reader.name,
    email: reader.email,
    status: reader.status === "active" ? "active" : "suspended",
    joined: reader.joined,
    ...readerFinancialStats(store, reader),
    emailVerified: Boolean(reader.emailVerifiedAt),
    hasPassword: Boolean(store.readerCredentials?.[reader.id]),
  })),
  "admin/settings": ({ store }) => store.settings,
  "admin/orders/books": ({ store }) => store.books
    .filter((book) => book.status !== "archived" && book.pagesUploaded > 0)
    .map((book) => ({ _id: book.slug, title: book.title, priceTzs: pricing(book).priceTzs })),
  "admin/orders": ({ store, args }) => {
    const limit = whole(args.limit ?? 25, "Order limit", 1, 250);
    const offset = whole(args.offset ?? 0, "Order offset", 0, Number.MAX_SAFE_INTEGER);
    const rows = store.orders.filter((order) => args.status === undefined ||
      (order.status === "completed" ? "paid" : order.status) === args.status);
    return {
      items: rows.slice(offset, offset + limit).map((order) => orderView(store, order)),
      hasMore: rows.length > offset + limit,
    };
  },
};

const adminWrites = {
  "admin/books/create": ({ store, args }) => {
    const book = bookFields(store, args);
    book.slug = uniqueSlug(book.title, store.books, "book");
    store.books.unshift(book);
    return { value: book.slug, detail: book.title };
  },
  "admin/books/update": ({ store, args }) => {
    const book = bookFor(store, args.id);
    const fields = bookFields(store, args, book);
    if (bookTermsLocked(store, book)) {
      const previous = pricing(book);
      const next = pricing({ ...book, ...fields });
      check(Object.keys(previous).every((key) => previous[key] === next[key]), 409,
        "This edition has reader orders or access. Keep its original terms and create a separate book record for a new edition.");
    }
    Object.assign(book, fields);
    return { detail: book.title };
  },
  "admin/books/remove": ({ store, args }) => {
    const book = bookFor(store, args.id);
    check(!store.orders.some((order) => order.bookSlug === book.slug && order.status !== "failed") &&
      !(store.bookAccess ?? []).some((row) => row.bookSlug === book.slug && hasPurchasedAccess(store, book, row.userId)),
      409, "This book has orders. Set it to Draft to hide it from the shelf.");
    book.status = "archived";
    return { detail: book.title };
  },
  "admin/books/cover": ({ store, args }) => {
    const book = bookFor(store, args.id);
    book.cover = "/api/local/media/" + requireMedia(args.storageId);
    return { detail: book.title };
  },
  "admin/books/pages/begin": ({ store, args }) => {
    const book = bookFor(store, args.id);
    check(!book.pagesUploaded || !bookTermsLocked(store, book), 409,
      "This edition has reader orders or access. Create a separate book record to upload a new edition.");
    for (const [slug, upload] of uploads) {
      if (upload.expires <= Date.now()) uploads.delete(slug);
    }
    const upload = { id: crypto.randomUUID(), pages: new Map(), expires: Date.now() + 3_600_000 };
    uploads.set(book.slug, upload);
    return { value: { uploadId: upload.id }, persist: false };
  },
  "admin/books/pages/add": ({ store, args }) => {
    const book = bookFor(store, args.id);
    const upload = getUpload(book, args.uploadId);
    const page = whole(args.pageNumber, "Page number", 1, MAX_PAGES);
    upload.pages.set(page, requireMedia(args.storageId));
    return { persist: false };
  },
  "admin/books/pages/finish": ({ store, args }) => {
    const book = bookFor(store, args.id);
    const upload = getUpload(book, args.uploadId);
    const count = whole(args.count, "Page count", 1, MAX_PAGES);
    if (bookTermsLocked(store, book)) {
      check(!book.pagesUploaded && count === pricing(book).pageCount, 409,
        "This edition has reader orders or access. Keep its original content and page count. Create a separate book record for a new edition.");
    }
    check(upload.pages.size === count &&
      Array.from({ length: count }, (_, index) => index + 1).every((number) => upload.pages.has(number)),
    409, "Some pages are missing from the upload.");
    book.contents = pdfContents(args.contents === undefined ? [] : args.contents, count);
    book.pageImages = Object.fromEntries(upload.pages);
    book.pagesUploaded = count;
    book.pageCount = count;
    book.access.samplePages = Math.min(book.access.samplePages, count);
    return { detail: book.title, afterSave: () => uploads.delete(book.slug) };
  },
  "admin/authors/create": ({ store, args }) => {
    const author = authorFields(args);
    author.slug = uniqueSlug(author.name, store.authors, "author");
    store.authors.unshift(author);
    return { value: author.slug, detail: author.name };
  },
  "admin/authors/update": ({ store, args }) => {
    const author = authorFor(store, args.id);
    Object.assign(author, authorFields(args));
    return { detail: author.name };
  },
  "admin/authors/remove": ({ store, args }) => {
    const author = authorFor(store, args.id);
    check(!store.books.some((book) => book.authorSlug === author.slug && book.status !== "archived"),
      409, "Reassign this author's books before removing the author.");
    author.archived = true;
    return { detail: author.name };
  },
  "admin/authors/portrait": ({ store, args }) => {
    const author = authorFor(store, args.id);
    author.portrait = "/api/local/media/" + requireMedia(args.storageId);
    return { detail: author.name };
  },
  "admin/readers/create": ({ store, args, preparedCredential }) => {
    const reader = createReader(store, args, preparedCredential);
    return { value: reader.id, detail: `Reader ${reader.id}` };
  },
  "admin/readers/update": ({ store, args, preparedCredential }) => {
    const reader = store.users.find((entry) => entry.id === args.id);
    check(reader, 404, "Reader not found.");
    editReader(store, reader, args, preparedCredential);
    return { detail: `Reader ${reader.id}` };
  },
  "admin/settings/update": ({ store, args }) => {
    const contactEmail = text(args.contactEmail, "Contact email", 254);
    check(!contactEmail || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail), 400, "Enter a valid contact email.");
    check(typeof args.paymentsEnabled === "boolean", 400, "Choose whether to allow payment requests.");
    const previousInstructions = paymentOptions(store).paymentInstructions;
    const paymentInstructions = args.paymentInstructions === undefined ? previousInstructions : text(args.paymentInstructions, "Payment instructions", 2000);
    Object.assign(store.settings, {
      siteName: text(args.siteName, "Site name", 100, true),
      tagline: text(args.tagline, "Tagline", 200),
      contactEmail,
      contactPhone: text(args.contactPhone, "Contact phone", 70),
      location: text(args.location, "Location", 200),
      minPaymentTzs: whole(args.minPaymentTzs, "Default minimum payment", 1),
      paymentsEnabled: args.paymentsEnabled,
      paymentInstructions,
    });
    return { value: store.settings, detail: "Site settings updated" };
  },
  "admin/orders/demo": ({ store, args }) => {
    const order = addDemoOrder(store, args);
    return { value: orderView(store, order), detail: order.reference };
  },
  "admin/orders/import": ({ store, args }) => {
    check(Array.isArray(args.payments) && args.payments.length <= 250, 400, "Import up to 250 payments at a time.");
    const references = new Set(store.orders.map((order) => order.reference));
    let added = 0;
    for (const payment of args.payments) {
      const reference = typeof payment?.reference === "string" ? payment.reference.trim() : "";
      if (!reference || references.has(reference) ||
          !store.books.some((book) => book.slug === payment.bookSlug)) continue;
      const order = addDemoOrder(store, payment);
      references.add(order.reference);
      added++;
    }
    return { value: { added }, detail: `Imported ${added} browser ledger orders`, persist: added > 0 };
  },
  "admin/orders/demo/status": ({ store, args }) => {
    const order = getOrder(store, args.orderId);
    check(!order.userId, 409, "Use payment confirmation for account orders.");
    check(args.status === "paid" || args.status === "refunded", 400, "Invalid demo status.");
    order.status = args.status === "paid" ? "completed" : "refunded";
    return { detail: order.reference };
  },
  "admin/orders/paid": ({ store, args, user }) => {
    const order = getOrder(store, args.orderId);
    const alreadyPaid = order.status === "paid";
    return { value: markPaid(store, order, args, user), detail: order.reference, persist: !alreadyPaid };
  },
  "admin/orders/refund": ({ store, args, user }) => {
    const order = getOrder(store, args.orderId);
    const alreadyRefunded = order.status === "refunded";
    return { value: refundOrder(store, order, args, user), detail: order.reference, persist: !alreadyRefunded };
  },
  "admin/orders/failed": ({ store, args, user }) => {
    const order = getOrder(store, args.orderId);
    markFailed(store, order, user);
    return { detail: order.reference };
  },
  "admin/orders/grant": ({ store, args, user }) => {
    const email = typeof args.email === "string" ? args.email.trim().toLowerCase() : "";
    const reader = store.users.find((entry) => entry.email?.toLowerCase() === email && entry.status === "active");
    check(reader, 404, "No active reader has that email.");
    const book = bookFor(store, args.bookId);
    const value = grantAccess(store, reader, book, args.amountTzs, args.requestId, user);
    return { value, detail: value.reference, persist: !value.alreadyGranted };
  },
};

function runAdmin(path, method, context) {
  check(context.user?.role === "admin", 403, "Sign in as an administrator.");
  const operations = method === "GET" ? adminReads : adminWrites;
  check(Object.hasOwn(operations, path), 404, "Unknown admin endpoint.");
  const result = operations[path](context);
  if (method === "GET") return result;
  if (result.persist !== false) {
    log(context.store, path.replaceAll("/", "."), result.detail, context.user.name);
    save(context.store);
    result.afterSave?.();
  }
  return result.value ?? null;
}

module.exports = { runAdmin };
