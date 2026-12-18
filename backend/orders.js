const crypto = require("node:crypto");
const { check } = require("./http");
const { accessFor, creditBreakdown, pricing, saleTerms, updateAccess } = require("./catalog");
const { pagesOpenedByPayment } = require("./pricing.mjs");

const sourceOf = (order) => order.source || (order.userId ? "reader" : "demo");

function uniqueOrderReference(store) {
  let reference;
  do {
    reference = "KP-" + crypto.randomBytes(12).toString("hex").toUpperCase();
  } while (store.orders.some((row) => [row.reference, row.paymentReference, row.refundReference].some((value) => sameReference(value, reference))));
  return reference;
}

function appendFinancialEvent(store, order, type, actor, details = {}) {
  check(typeof actor?.id === "string" && actor.id.length > 0, 403, "Financial actions require a named administrator.");
  store.financialEvents ??= [];
  store.financialEvents.push({
    id: crypto.randomUUID(), orderId: order.id, bookSlug: order.bookSlug, readerId: order.userId,
    type, source: sourceOf(order), amountTzs: order.amountTzs,
    actorId: actor.id, actorName: actor.name, at: new Date().toISOString(), ...details,
  });
}

function readerFinancialStats(store, reader) {
  if (reader.financialStatsVersion === 1) {
    return { orders: reader.orders ?? 0, spentTzs: reader.spentTzs ?? 0, grantedTzs: reader.grantedTzs ?? 0 };
  }
  const legacyGrants = store.orders.filter((order) => order.userId === reader.id &&
    sourceOf(order) === "admin_grant" && ["paid", "completed"].includes(order.status));
  const grantedTzs = legacyGrants.reduce((sum, order) => sum + order.amountTzs, 0);
  return {
    orders: Math.max(0, (reader.orders ?? 0) - legacyGrants.length),
    spentTzs: Math.max(0, (reader.spentTzs ?? 0) - grantedTzs), grantedTzs,
  };
}

function initializeFinancialStats(store, reader) {
  if (reader.financialStatsVersion === 1) return;
  const stats = readerFinancialStats(store, reader);
  reader.legacyFinancialTotals = { orders: reader.orders ?? 0, spentTzs: reader.spentTzs ?? 0 };
  Object.assign(reader, stats, { financialStatsVersion: 1 });
}

function orderTerms(order, book) {
  const current = saleTerms(book);
  if (order.saleTerms) {
    check(Object.keys(current).every((key) => order.saleTerms[key] === current[key]), 409,
      "The catalog edition or sale terms no longer match this order. Reconcile the order before confirming it.");
    return order.saleTerms;
  }
  // Older records did not record sale terms. Preserve a disclosed snapshot at
  // reconciliation, and keep the existing edition locked against future edits.
  order.saleTerms = current;
  order.saleTermsBackfilled = true;
  return current;
}

function paymentOptions(store) {
  const instructions = store.settings.paymentInstructions;
  const paymentInstructions = typeof instructions === "string" ? instructions.trim() : "";
  return {
    paymentInstructions,
    paymentsEnabled: store.settings.paymentsEnabled !== false && paymentInstructions.length > 0,
  };
}

function orderInstructions(order) {
  return order.paymentInstructions || "";
}

function orderView(store, order) {
  const reader = store.users.find((user) => user.id === order.userId);
  const status = order.status === "completed" ? "paid" : order.status;
  return {
    _id: order.id,
    status: ["pending", "paid", "failed", "refunded"].includes(status) ? status : "failed",
    amountTzs: order.amountTzs,
    reference: order.reference,
    createdAt: order.createdAt || order.paidAt || "1970-01-01T00:00:00.000Z",
    source: sourceOf(order),
    bookTitle: order.bookTitle || store.books.find((book) => book.slug === order.bookSlug)?.title || "",
    readerName: reader?.name ?? order.customer ?? null,
    readerEmail: reader?.email ?? null,
    ...(sourceOf(order) === "reader" && status === "pending" ? { paymentInstructions: orderInstructions(order) } : {}),
    paymentReference: order.paymentReference,
    receivedTzs: order.receivedTzs,
    refundReference: order.refundReference,
    refundReason: order.refundReason,
    refundedTzs: order.refundedTzs,
    saleTerms: order.saleTerms,
    saleTermsBackfilled: order.saleTermsBackfilled === true,
    confirmedBy: order.confirmedBy,
    refundedBy: order.refundedBy,
  };
}

function readerOrderView(store, order) {
  const view = orderView(store, order);
  return {
    _id: view._id, amountTzs: view.amountTzs, status: view.status, reference: view.reference,
    createdAt: view.createdAt, paymentInstructions: view.paymentInstructions, refundedTzs: view.refundedTzs,
    source: view.source, saleTerms: view.saleTerms, saleTermsBackfilled: view.saleTermsBackfilled,
  };
}

function addOrder(store, reader, book, amountTzs, source = "reader") {
  const currentReader = store.users.find((entry) => entry.id === reader?.id);
  check(currentReader?.status === "active", 403, "An active reader account is required.");
  reader = currentReader;
  const pending = store.orders.filter((order) => order.userId === reader.id && order.bookSlug === book.slug &&
    order.status === "pending" && sourceOf(order) === "reader");
  if (source === "reader") {
    const matchingOrder = pending.find((order) => order.amountTzs === amountTzs);
    if (matchingOrder) return matchingOrder;
    check(paymentOptions(store).paymentsEnabled, 409, "Payment requests are unavailable. Contact the bookstore for assistance.");
  }
  check(Boolean(reader.emailVerifiedAt), 403, "Verify your email address before requesting payment or access.");
  check(book.pagesUploaded > 0, 409, "The complete book edition must be uploaded before accepting a new payment or grant.");
  check(!pending.length, 409, "Resolve the existing pending payment before opening another order or granting access.");
  const terms = saleTerms(book);
  const access = accessFor(store, reader.id, book.slug);
  const paidTzs = access?.paidTzs ?? 0;
  const remaining = Math.max(0, terms.priceTzs - paidTzs);
  check(remaining > 0 && (access?.openPages ?? 0) < terms.pageCount, 409, "The whole book is already open.");
  const minimum = Math.min(terms.minPaymentTzs, remaining);
  check(Number.isSafeInteger(amountTzs) && amountTzs >= minimum && amountTzs <= remaining, 400,
    `Enter a whole amount from TSh ${minimum.toLocaleString("en-US")} to TSh ${remaining.toLocaleString("en-US")}.`);
  const existingGrant = source === "admin_grant" && store.orders.find((order) => order.userId === reader.id &&
    order.bookSlug === book.slug && order.status === "pending" && order.amountTzs === amountTzs && sourceOf(order) === source);
  if (existingGrant) return existingGrant;
  const order = {
    id: crypto.randomUUID(),
    reference: uniqueOrderReference(store),
    userId: reader.id,
    bookSlug: book.slug,
    bookTitle: book.title,
    amountTzs,
    method: "manual",
    status: "pending",
    customer: reader.name,
    source,
    saleTerms: terms,
    createdAt: new Date().toISOString(),
    ...(source === "reader" ? { paymentInstructions: paymentOptions(store).paymentInstructions } : {}),
  };
  store.orders.unshift(order);
  return order;
}

function addDemoOrder(store, record) {
  const book = store.books.find((entry) => entry.slug === record.bookSlug);
  check(book, 404, "Book not found.");
  check(Number.isSafeInteger(record.amountTzs) && record.amountTzs > 0 &&
    record.amountTzs <= 100_000_000, 400, "Enter a positive whole payment amount.");
  const reference = typeof record.reference === "string" && record.reference.trim()
    ? record.reference.trim() : uniqueOrderReference(store);
  check(reference.length <= 80 && !store.orders.some((entry) => [entry.reference, entry.paymentReference, entry.refundReference]
    .some((value) => sameReference(value, reference))),
    409, "That order reference already exists or is too long.");
  const date = typeof record.paidAt === "string" ? new Date(record.paidAt) : new Date();
  check(Number.isFinite(date.getTime()), 400, "Enter a valid payment date.");
  const order = {
    id: crypto.randomUUID(), reference, bookSlug: book.slug, bookTitle: book.title,
    amountTzs: record.amountTzs, status: "completed", source: "demo",
    method: typeof record.method === "string" ? record.method.slice(0, 32) : "manual",
    paidAt: date.toISOString(), customer: "Demo Reader",
  };
  store.orders.unshift(order);
  return order;
}

function getOrder(store, orderId) {
  const order = store.orders.find((entry) => entry.id === orderId);
  check(order, 404, "Order not found.");
  return order;
}

function currentSettlement(store, order) {
  const access = accessFor(store, order.userId, order.bookSlug);
  return { ...creditBreakdown(store, order.userId, order.bookSlug), openPages: access?.openPages ?? 0 };
}

function transactionReference(value, name) {
  check(typeof value === "string", 400, `Enter the ${name}.`);
  const trimmed = value.trim();
  check(trimmed.length > 0 && trimmed.length <= 120 && !/[\u0000-\u001f\u007f]/.test(trimmed),
    400, `Enter a valid ${name} up to 120 characters.`);
  return trimmed;
}

function sameReference(left, right) {
  return typeof left === "string" && typeof right === "string" && left.toUpperCase() === right.toUpperCase();
}

function checkUnusedReference(store, reference) {
  check(!store.orders.some((entry) => sameReference(entry.paymentReference, reference) ||
    sameReference(entry.refundReference, reference) || (sourceOf(entry) !== "demo" && sameReference(entry.reference, reference))),
    409, "That transaction reference is already recorded or is an order reference. Enter the external reference.");
}

function receivedAmount(value) {
  check(Number.isSafeInteger(value) && value > 0 && value <= 100_000_000, 400, "Enter the whole amount actually received in TSh.");
  return value;
}

function settleOrder(store, order, evidence, actor) {
  const access = accessFor(store, order.userId, order.bookSlug);
  check(order.status === "pending" && order.userId, 409, "Only pending account orders can be confirmed.");
  const book = store.books.find((entry) => entry.slug === order.bookSlug);
  const reader = store.users.find((entry) => entry.id === order.userId);
  check(book && reader, 404, "The reader or book could not be found.");
  check(book.status !== "archived", 409, "This book was withdrawn. Reconcile the transfer before recording a refund.");
  const terms = orderTerms(order, book);
  const before = creditBreakdown(store, reader.id, book.slug);
  const paidBefore = before.paidTzs;
  check(Number.isSafeInteger(order.amountTzs) && order.amountTzs > 0 && Number.isSafeInteger(paidBefore) && paidBefore >= 0 &&
    order.amountTzs <= terms.priceTzs - paidBefore && (access?.openPages ?? 0) < terms.pageCount,
  409, "This order exceeds the reader's current unpaid balance or the book is already open. Reconcile any transfer before recording it.");
  const paidTzs = paidBefore + order.amountTzs;
  const openPages = Math.max(access?.openPages ?? 0, pagesOpenedByPayment(terms, paidTzs));
  const grant = sourceOf(order) === "admin_grant";
  const cashPaidTzs = before.cashPaidTzs + (grant ? 0 : order.amountTzs);
  const grantedTzs = before.grantedTzs + (grant ? order.amountTzs : 0);
  initializeFinancialStats(store, reader);
  order.status = "paid";
  Object.assign(order, evidence);
  order.paidAt = new Date().toISOString();
  order.settledAt = order.paidAt;
  order.confirmedBy = { id: actor.id, name: actor.name };
  updateAccess(store, reader.id, book.slug, { paidTzs, cashPaidTzs, grantedTzs, openPages });
  if (grant) reader.grantedTzs += order.amountTzs;
  else {
    reader.orders += 1;
    reader.spentTzs += order.amountTzs;
  }
  const settlement = { paidTzs, cashPaidTzs, grantedTzs, openPages };
  appendFinancialEvent(store, order, grant ? "access_granted" : "payment_confirmed", actor,
    { ...evidence, saleTerms: terms, before, after: settlement });
  order.settlementResult = settlement;
  return settlement;
}

function markPaid(store, order, args, actor) {
  check(order.userId && sourceOf(order) === "reader", 409, "Only manual reader payments can be verified here.");
  const paymentReference = transactionReference(args.paymentReference, "payment transaction reference");
  const receivedTzs = receivedAmount(args.receivedTzs);
  check(receivedTzs === order.amountTzs, 400, "The received amount must match the order. Return mismatched payments before recording a refund.");
  if (order.status === "paid") {
    check(sameReference(order.paymentReference, paymentReference) && order.receivedTzs === receivedTzs,
      409, "This order is already paid with different payment details.");
    return order.settlementResult ?? currentSettlement(store, order);
  }
  checkUnusedReference(store, paymentReference);
  return settleOrder(store, order, { paymentReference, receivedTzs }, actor);
}

function grantAccess(store, reader, book, amountTzs, requestId, actor) {
  check(typeof requestId === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(requestId),
    400, "Each access grant needs a valid request ID.");
  requestId = requestId.toLowerCase();
  const previous = store.orders.find((order) => sameReference(order.grantRequestId, requestId));
  if (previous) {
    check(sourceOf(previous) === "admin_grant" && previous.userId === reader.id && previous.bookSlug === book.slug &&
      previous.amountTzs === amountTzs && previous.confirmedBy?.id === actor.id, 409, "This grant request ID has already been used.");
    return { ...previous.settlementResult, reference: previous.reference, alreadyGranted: true };
  }
  const order = addOrder(store, reader, book, amountTzs, "admin_grant");
  order.grantRequestId = requestId;
  return { ...settleOrder(store, order, {}, actor), reference: order.reference, alreadyGranted: false };
}

function refundOrder(store, order, args, actor) {
  check(order.userId && sourceOf(order) === "reader", 409, "Only manual reader payments can be refunded here.");
  const refundReference = transactionReference(args.refundReference, "refund transaction reference");
  const reason = typeof args.reason === "string" ? args.reason.trim() : "";
  check(reason.length > 0 && reason.length <= 500, 400, "Enter a refund reason up to 500 characters.");
  if (order.status === "refunded") {
    const uncredited = order.refundWasCredited === false;
    const paymentReference = args.paymentReference === undefined ? undefined : transactionReference(args.paymentReference, "original payment transaction reference");
    check(sameReference(order.refundReference, refundReference) && order.refundReason === reason &&
      ((!uncredited && paymentReference === undefined) || sameReference(order.paymentReference, paymentReference)) &&
      ((!uncredited && args.receivedTzs === undefined) || order.receivedTzs === args.receivedTzs),
    409, "This order already has a different refund record.");
    return order.refundResult ?? currentSettlement(store, order);
  }
  const paid = order.status === "paid" || order.status === "completed";
  check(paid || order.status === "pending" || order.status === "failed", 409, "This order cannot be refunded.");
  checkUnusedReference(store, refundReference);

  let refundedTzs;
  let settlement = currentSettlement(store, order);
  const before = settlement;
  if (paid) {
    const book = store.books.find((entry) => entry.slug === order.bookSlug);
    const reader = store.users.find((entry) => entry.id === order.userId);
    check(book && reader, 404, "The reader or book could not be found.");
    refundedTzs = order.receivedTzs ?? order.amountTzs;
    check(Number.isSafeInteger(refundedTzs) && refundedTzs > 0 && refundedTzs === order.amountTzs &&
      Number.isSafeInteger(settlement.paidTzs) && settlement.paidTzs >= refundedTzs,
    409, "Payment balances need review before a refund can be recorded.");
    check((args.paymentReference === undefined || sameReference(order.paymentReference, transactionReference(args.paymentReference, "payment transaction reference"))) &&
      (args.receivedTzs === undefined || args.receivedTzs === refundedTzs), 409, "The refund must match the recorded payment.");
    const terms = order.saleTerms ?? pricing(book);
    const paidTzs = settlement.paidTzs - refundedTzs;
    check(settlement.cashPaidTzs >= refundedTzs, 409, "Cash and gift credit balances need review before a refund can be recorded.");
    const cashPaidTzs = settlement.cashPaidTzs - refundedTzs;
    const grantedTzs = settlement.grantedTzs;
    const calculatedPages = pagesOpenedByPayment(terms, paidTzs);
    const lostPages = pagesOpenedByPayment(terms, before.paidTzs) - calculatedPages;
    const openPages = paidTzs === 0 ? calculatedPages : Math.max(calculatedPages, before.openPages - lostPages);
    initializeFinancialStats(store, reader);
    updateAccess(store, reader.id, book.slug, { paidTzs, cashPaidTzs, grantedTzs, openPages });
    reader.orders = Math.max(0, (reader.orders ?? 0) - 1);
    reader.spentTzs = Math.max(0, (reader.spentTzs ?? 0) - refundedTzs);
    settlement = { paidTzs, cashPaidTzs, grantedTzs, openPages };
  } else {
    // Return the whole transfer for an uncredited order, including late or overpaid transfers.
    const paymentReference = transactionReference(args.paymentReference, "original payment transaction reference");
    refundedTzs = receivedAmount(args.receivedTzs);
    check(!sameReference(paymentReference, refundReference), 400, "The payment and refund must have different references.");
    checkUnusedReference(store, paymentReference);
    Object.assign(order, { paymentReference, receivedTzs: refundedTzs });
  }

  Object.assign(order, {
    status: "refunded", refundReference, refundReason: reason, refundedTzs, refundWasCredited: paid, refundedAt: new Date().toISOString(),
    refundedBy: { id: actor.id, name: actor.name }, refundResult: settlement,
  });
  appendFinancialEvent(store, order, "refund_recorded", actor, {
    refundReference, refundReason: reason, refundedTzs, refundWasCredited: paid,
    paymentReference: order.paymentReference, before, after: settlement,
  });
  return settlement;
}

function markFailed(store, order, actor) {
  check(order.status === "pending" && order.userId && sourceOf(order) === "reader", 409, "Only pending reader payments can be marked failed.");
  order.status = "failed";
  order.settledAt = new Date().toISOString();
  appendFinancialEvent(store, order, "order_marked_failed", actor);
}

module.exports = { addOrder, addDemoOrder, getOrder, markPaid, markFailed, grantAccess, orderView, readerOrderView, orderInstructions, paymentOptions, readerFinancialStats, refundOrder };
