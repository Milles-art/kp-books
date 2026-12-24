const crypto = require("node:crypto");
const { load, save, log, auditEvent } = require("./store");
const { check, cookieAttributes } = require("./http");
const { publicHosting, requestOrigin, authRetryAfter, clearAuthAttempts } = require("./security");
const { adminById, adminByName, totpMatch } = require("./admin-config");
const { preparePassword, verifyPassword, validCredential } = require("./passwords");
const { enqueueMail, validEmail, validateMailConfiguration } = require("./auth-mail");
const sessions = require("./sessions");

const COOKIE = publicHosting ? "__Host-kp_session" : "kp_session_local";
const HEX_TOKEN = /^[a-f0-9]{64}$/;
const VERIFY_DURATION = 24 * 60 * 60_000;
const RESET_DURATION = 30 * 60_000;
const MIN_MAIL_INTERVAL = 60_000;
const MAIL_MESSAGE = "If the email can receive this request, we will send a secure link. Check your inbox and spam folder.";

function sessionToken(req) {
  const matches = (req.headers.cookie || "").split(";").map(part => part.trim())
    .filter(part => part.startsWith(COOKIE + "="));
  const value = matches.length === 1 ? matches[0].slice(COOKIE.length + 1) : null;
  return typeof value === "string" && HEX_TOKEN.test(value) ? value : null;
}

function hasAdminSession(req) {
  return sessions.sessionFor(sessionToken(req))?.role === "admin";
}

function readerActive(user) { return user?.status === "active"; }
function revision(user) { return user.authRevision ?? null; }

function account(req, store) {
  const token = sessionToken(req);
  const session = sessions.sessionFor(token);
  if (!session) return null;
  const sessionBinding = sessions.sessionBinding(token);
  if (session.role === "admin") {
    const admin = adminById(session.userId);
    return admin ? { id: admin.id, name: admin.username, username: admin.username, email: null, role: "admin", permissions: admin.permissions, stepUpUntil: session.stepUpAt + sessions.STEP_UP, sessionBinding } : null;
  }
  const user = store.users.find(entry => entry.id === session.userId);
  return readerActive(user) && (session.revision ?? null) === revision(user)
    ? { id: user.id, name: user.name, email: user.email, role: "reader", emailVerified: Boolean(user.emailVerifiedAt), sessionBinding }
    : null;
}

function requireAdminPermission(req, user, permission) {
  check(user?.role === "admin", 403, "Administrator access is required.");
  check(permission === "overview" ? user.permissions.length > 0 : user.permissions.includes(permission), 403, "You do not have permission for this operation.");
}

function setCookie(req, res, value, seconds) {
  res.appendHeader("Set-Cookie", `${COOKIE}=${value}; ${cookieAttributes(req)}; Max-Age=${seconds}`);
}
function openSession(req, res, userId, role, options) {
  const session = sessions.open(sessionToken(req), userId, role, options);
  check(session, 401, "Invalid sign-in details or authenticator code.");
  setCookie(req, res, session.token, session.expiresIn);
  return { ok: true };
}
function logout(req, res) {
  sessions.revoke(sessionToken(req));
  setCookie(req, res, "", 0);
  return { ok: true };
}
function throttle(req, res, operation, identity) {
  const retryAfter = authRetryAfter(req, operation, identity);
  if (retryAfter) res.setHeader("Retry-After", String(retryAfter));
  check(!retryAfter, 429, "Too many authentication requests. Try again later.");
}

async function adminLogin(req, res, store, fields) {
  throttle(req, res, "admin", fields.username);
  const admin = adminByName(fields.username);
  const valid = await verifyPassword(fields.password, admin?.credential);
  const counter = admin && totpMatch(admin.totpSecret, fields.otp);
  if (!valid || counter == null) {
    auditEvent(admin?.id ?? "anonymous", "auth.admin.denied", "Administrator authentication failed");
    check(false, 401, "Invalid sign-in details or authenticator code.");
  }
  const reply = openSession(req, res, admin.id, "admin", { admin, counter });
  clearAuthAttempts(req, "admin", fields.username);
  const latest = load();
  log(latest, "auth.admin.login", "Administrator authenticated", admin.username);
  save(latest);
  return reply;
}

function adminLoginFromControl(req, res, grant) {
  check(!publicHosting, 404, "Unknown endpoint.");
  const admin = adminById(grant.account);
  check(admin, 403, "The linked local account is not an administrator.");
  const session = sessions.openFromControl(sessionToken(req), admin, grant.generation);
  setCookie(req, res, session.token, session.expiresIn);
  auditEvent(admin.id, "auth.admin.control", "Administrator authenticated through local KP Control");
}

async function adminStepUp(req, res, store, fields, user) {
  const current = account(req, store);
  check(current?.role === "admin", 403, "Administrator access is required.");
  throttle(req, res, "stepup", current.id);
  const admin = adminById(current.id);
  const valid = await verifyPassword(fields.password, admin?.credential);
  const counter = admin && totpMatch(admin.totpSecret, fields.otp);
  const currentAgain = account(req, load());
  const until = valid && counter != null && currentAgain?.sessionBinding === current.sessionBinding
    ? sessions.stepUp(sessionToken(req), admin, counter) : null;
  if (!until) {
    auditEvent(current.id, "auth.admin.stepup.denied", "Administrator reauthentication failed");
    check(false, 401, "Invalid sign-in details or authenticator code.");
  }
  clearAuthAttempts(req, "stepup", current.id);
  auditEvent(current.id, "auth.admin.stepup", "Administrator reauthenticated");
  return { ok: true, stepUpUntil: until };
}

function emailValue(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  check(validEmail(email), 400, "Enter a valid email address.");
  return email;
}
function nameValue(value) {
  const name = typeof value === "string" ? value.trim() : "";
  check(name.length > 0 && name.length <= 100, 400, "Enter a name up to 100 characters.");
  return name;
}
function prepareReaderPassword(password) { return preparePassword(password); }
function installCredential(store, user, credential) {
  check(validCredential(credential) && credential.version === 2, 400, "A strong new password is required.");
  store.readerCredentials ??= {};
  store.readerCredentials[user.id] = credential;
  user.authRevision = crypto.randomUUID();
  sessions.revokeReader(user.id);
}
function invalidateTokens(store, email, userId) {
  if (store.authTokens) store.authTokens = store.authTokens.filter(row => row.email !== email && (!userId || row.userId !== userId));
}
function newReader(store, name, email, credential, verified = false) {
  const user = { id: crypto.randomUUID(), name, email, joined: new Date().toISOString().slice(0, 10), status: "active", orders: 0, spentTzs: 0 };
  if (verified) user.emailVerifiedAt = new Date().toISOString();
  installCredential(store, user, credential);
  store.users.push(user);
  return user;
}
function createReader(store, fields, preparedCredential) {
  const email = emailValue(fields.email);
  const name = nameValue(fields.name);
  check(!store.users.some(entry => entry.email?.toLowerCase() === email), 409, "An account already uses that email.");
  invalidateTokens(store, email);
  return newReader(store, name, email, preparedCredential);
}
function editReader(store, user, fields, preparedCredential) {
  const email = emailValue(fields.email);
  const name = nameValue(fields.name);
  check(fields.status === "active" || fields.status === "suspended", 400, "Choose an account status.");
  check(!store.users.some(entry => entry.id !== user.id && entry.email?.toLowerCase() === email), 409, "An account already uses that email.");
  if (user.email?.toLowerCase() !== email) {
    invalidateTokens(store, user.email, user.id);
    invalidateTokens(store, email);
    delete user.emailVerifiedAt;
    user.authRevision = crypto.randomUUID();
    sessions.revokeReader(user.id);
  }
  if (fields.password) {
    installCredential(store, user, preparedCredential);
    invalidateTokens(store, email, user.id);
    delete user.emailVerifiedAt;
  }
  Object.assign(user, { name, email, status: fields.status });
  if (fields.status === "suspended") {
    invalidateTokens(store, email, user.id);
    user.authRevision = crypto.randomUUID();
    sessions.revokeReader(user.id);
  }
}

function tokenHash(token) { return crypto.createHash("sha256").update(token).digest("hex"); }
function issueToken(req, kind, email, user, name) {
  const latest = load();
  const now = Date.now();
  const rows = (latest.authTokens ?? []).filter(row => row.expires > now);
  if (rows.some(row => row.kind === kind && row.email === email && now - row.createdAt < MIN_MAIL_INTERVAL)) return;
  const current = latest.users.find(entry => entry.email?.toLowerCase() === email);
  if ((user && (current?.id !== user.id || revision(current) !== revision(user))) || (!user && current)) return;
  if (kind === "reset" && !current?.emailVerifiedAt) return;
  if (kind === "verify" && (current?.emailVerifiedAt || (current && !readerActive(current)))) return;
  if (rows.length >= 2000) return;
  const token = crypto.randomBytes(32).toString("hex");
  const hash = tokenHash(token);
  latest.authTokens = rows.filter(row => row.kind !== kind || row.email !== email);
  latest.authTokens.push({ kind, email, userId: current?.id ?? null, revision: current ? revision(current) : null, name, hash, createdAt: now, expires: now + (kind === "verify" ? VERIFY_DURATION : RESET_DURATION) });
  save(latest);
  const link = new URL("/auth/sign-in", requestOrigin(req));
  link.hash = new URLSearchParams({ mode: kind === "verify" ? "verify" : "reset", token }).toString();
  const action = kind === "verify" ? "Verify your KP Books email and set your password" : "Reset your KP Books password";
  enqueueMail(email, action, `${action} using this link:\n\n${link.href}\n\nIf you did not request this, you can ignore this message.`, () => {
    try {
      const fresh = load();
      const remaining = (fresh.authTokens ?? []).filter(row => row.hash !== hash);
      if (remaining.length !== (fresh.authTokens ?? []).length) { fresh.authTokens = remaining; save(fresh); }
      auditEvent(current?.id ?? "anonymous", "auth.mail.failed", "Authentication email delivery failed");
    } catch { console.error("Authentication email delivery failed."); }
  });
}
function safeMailConfiguration() {
  try { validateMailConfiguration(); }
  catch { check(false, 503, "Email verification is unavailable. Please contact the bookstore."); }
}
async function readerRegister(req, res, store, fields) {
  throttle(req, res, "register", fields.email);
  const email = emailValue(fields.email);
  const name = nameValue(fields.name);
  safeMailConfiguration();
  const existing = store.users.find(entry => entry.email?.toLowerCase() === email);
  if (!existing || (!existing.emailVerifiedAt && readerActive(existing))) issueToken(req, "verify", email, existing, name);
  return { ok: true, message: MAIL_MESSAGE };
}
async function readerResend(req, res, store, fields) {
  throttle(req, res, "resend", fields.email);
  const email = emailValue(fields.email);
  safeMailConfiguration();
  const existing = store.users.find(entry => entry.email?.toLowerCase() === email);
  const pending = (store.authTokens ?? []).find(row => row.email === email && row.kind === "verify");
  if ((existing && readerActive(existing) && !existing.emailVerifiedAt) || (!existing && pending)) {
    issueToken(req, "verify", email, existing, pending?.name || existing?.name);
  }
  return { ok: true, message: MAIL_MESSAGE };
}
async function readerRecover(req, res, store, fields) {
  throttle(req, res, "recover", fields.email);
  const email = emailValue(fields.email);
  safeMailConfiguration();
  const user = store.users.find(entry => entry.email?.toLowerCase() === email && readerActive(entry));
  if (user) issueToken(req, user.emailVerifiedAt ? "reset" : "verify", email, user, user.name);
  return { ok: true, message: MAIL_MESSAGE };
}
function findToken(store, token, kind) {
  if (typeof token !== "string" || !HEX_TOKEN.test(token)) return null;
  const hash = tokenHash(token);
  const row = (store.authTokens ?? []).find(row => row.kind === kind && row.hash === hash && row.expires > Date.now());
  if (!row) return null;
  const user = store.users.find(entry => entry.email?.toLowerCase() === row.email);
  if (row.userId) {
    if (user?.id !== row.userId || !readerActive(user) || revision(user) !== row.revision) return null;
    if (kind === "reset" ? !user.emailVerifiedAt : Boolean(user.emailVerifiedAt)) return null;
  } else if (user || kind !== "verify") return null;
  return { row, user };
}
async function consumeToken(req, res, store, fields, kind) {
  throttle(req, res, kind === "verify" ? "verify" : "reset", fields.token);
  check(findToken(store, fields.token, kind), 400, "This link is invalid or expired. Request a new link.");
  const prepared = await preparePassword(fields.password);
  const latest = load();
  const match = findToken(latest, fields.token, kind);
  check(match, 400, "This link has already been used or expired.");
  const { row, user } = match;
  let reader;
  if (user) {
    installCredential(latest, user, prepared);
    if (kind === "verify") user.emailVerifiedAt = new Date().toISOString();
    reader = user;
  } else {
    reader = newReader(latest, nameValue(fields.name || row.name), row.email, prepared, true);
  }
  invalidateTokens(latest, reader.email, reader.id);
  auditEvent(reader.id, kind === "verify" ? "auth.reader.verified" : "auth.reader.reset", "Reader credential confirmed using an emailed link");
  save(latest);
  return { ok: true, message: kind === "verify" ? "Email verified. You can now sign in with your new password." : "Password updated. Sign in again with your new password." };
}
const readerVerify = (req, res, store, fields) => consumeToken(req, res, store, fields, "verify");
const readerReset = (req, res, store, fields) => consumeToken(req, res, store, fields, "reset");

async function readerLogin(req, res, store, fields) {
  throttle(req, res, "login", fields.email);
  const email = emailValue(fields.email);
  const initial = store.users.find(entry => entry.email?.toLowerCase() === email);
  const credential = initial && store.readerCredentials?.[initial.id];
  const valid = await verifyPassword(fields.password, credential);
  if (!valid || !readerActive(initial)) {
    auditEvent(initial?.id ?? "anonymous", "auth.reader.denied", "Reader authentication failed");
    check(false, 401, "Invalid email or password.");
  }
  const upgrade = credential.version === undefined ? await preparePassword(fields.password, { legacyUpgrade: true }) : null;
  const latest = load();
  const reader = latest.users.find(entry => entry.id === initial.id && entry.email?.toLowerCase() === email);
  check(readerActive(reader) && revision(reader) === revision(initial) && JSON.stringify(latest.readerCredentials?.[reader.id]) === JSON.stringify(credential), 401, "Invalid email or password.");
  if (upgrade) {
    latest.readerCredentials[reader.id] = upgrade;
    save(latest);
  }
  clearAuthAttempts(req, "login", email);
  auditEvent(reader.id, "auth.reader.login", "Reader authenticated");
  return openSession(req, res, reader.id, "reader", { revision: revision(reader) });
}
module.exports = { account, hasAdminSession, logout, adminLogin, adminLoginFromControl, adminStepUp, requireAdminPermission, prepareReaderPassword, createReader, editReader, readerRegister, readerLogin, readerVerify, readerResend, readerRecover, readerReset };
