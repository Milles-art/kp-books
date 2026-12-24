const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { dataDir, writeJsonAtomic } = require("./store");
const { publicHosting, publicOrigin } = require("./security");
const { adminById, fingerprint } = require("./admin-config");

const DAY = 86_400_000;
const ADMIN_ABSOLUTE = 8 * 60 * 60_000;
const ADMIN_IDLE = 15 * 60_000;
const STEP_UP = 5 * 60_000;
const file = path.join(dataDir, "sessions.json");
const hexDigest = /^[a-f0-9]{64}$/;
const originScope = publicOrigin ?? "local";

function readSessions() {
  let data;
  try { data = JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (error) {
    if (error.code === "ENOENT") return { sessions: new Map(), adminCounters: {} };
    throw new Error("Could not read saved sessions.", { cause: error });
  }
  if (![1, 2].includes(data?.version) || !Array.isArray(data.sessions)) throw new Error("Invalid persisted sessions file.");
  const entries = new Map();
  const now = Date.now();
  for (const entry of data.sessions) {
    if (!entry || typeof entry.tokenHash !== "string" || !hexDigest.test(entry.tokenHash) || typeof entry.userId !== "string" ||
        !entry.userId || !["reader", "admin"].includes(entry.role) || !Number.isSafeInteger(entry.expires)) throw new Error("Invalid persisted session.");
    if (entry.expires <= now || (data.version === 1 && entry.role === "admin")) continue;
    if (entry.role === "admin" && (!Number.isSafeInteger(entry.lastSeen) || !Number.isSafeInteger(entry.stepUpAt) || typeof entry.fingerprint !== "string")) continue;
    const { tokenHash, ...record } = entry;
    entries.set(tokenHash, record);
  }
  const adminCounters = {};
  for (const [id, record] of Object.entries(data.adminCounters ?? {})) {
    if (adminById(id) && record?.fingerprint === fingerprint(adminById(id)) && Number.isSafeInteger(record.counter)) adminCounters[id] = record;
  }
  return { sessions: entries, adminCounters };
}

let { sessions, adminCounters } = readSessions();
function commit(next, counters = adminCounters) {
  writeJsonAtomic(file, { version: 2, sessions: [...next].map(([tokenHash, session]) => ({ tokenHash, ...session })), adminCounters: counters });
  sessions = next;
  adminCounters = counters;
}

function tokenHashes(token) {
  if (typeof token !== "string" || !hexDigest.test(token)) return [];
  return [crypto.createHash("sha256").update(JSON.stringify(["kp-reader-session-v1", originScope, token])).digest("hex"),
    crypto.createHash("sha256").update(JSON.stringify(["kp-admin-session-v2", originScope, token])).digest("hex")];
}

function sessionBinding(token) {
  return typeof token === "string" && hexDigest.test(token) ? crypto.createHash("sha256").update(JSON.stringify(["kp-client-binding-v1", originScope, token])).digest("hex") : null;
}

function validAdmin(session, now) {
  const admin = adminById(session.userId);
  if (!admin || session.fingerprint !== fingerprint(admin) || now - session.lastSeen >= ADMIN_IDLE) return false;
  const directory = !publicHosting && process.env.KP_LOCAL_SSO_DIR;
  if (!directory) return session.controlGeneration == null || session.controlGeneration === "standalone";
  const { ownerSessionAllows } = require("../../KP Control/local-sso/redeem.cjs");
  return ownerSessionAllows(directory, "kp-books", session.userId, session.controlGeneration);
}

function lookup(token, touch = false) {
  const hashes = tokenHashes(token);
  for (let index = 0; index < hashes.length; index++) {
    const hash = hashes[index];
    const session = sessions.get(hash);
    const now = Date.now();
    if (!session || session.expires <= now || session.role !== (index === 0 ? "reader" : "admin") ||
        (session.role === "admin" && !validAdmin(session, now))) continue;
    if (touch && session.role === "admin" && now - session.lastSeen >= 30_000) {
      const next = new Map(sessions);
      const refreshed = { ...session, lastSeen: now };
      next.set(hash, refreshed);
      commit(next);
      return { hash, session: refreshed };
    }
    return { hash, session };
  }
  return null;
}

function sessionFor(token) { return lookup(token, true)?.session ?? null; }
function acceptedCounter(admin, counter) {
  const identity = fingerprint(admin);
  const previous = adminCounters[admin.id];
  if (!Number.isSafeInteger(counter) || (previous?.fingerprint === identity && counter <= previous.counter)) return null;
  return { ...adminCounters, [admin.id]: { fingerprint: identity, counter } };
}

function open(oldToken, userId, role, { revision = null, admin, counter } = {}) {
  return startSession(oldToken, userId, role, { revision, admin, counter, controlGeneration: "standalone" });
}

function openFromControl(oldToken, admin, controlGeneration) {
  return startSession(oldToken, admin.id, "admin", { admin, controlGeneration });
}

function startSession(oldToken, userId, role, { revision, admin, counter, controlGeneration }) {
  const now = Date.now();
  const next = new Map([...sessions].filter(([, session]) => session.expires > now && (session.role !== "admin" || validAdmin(session, now))));
  for (const hash of tokenHashes(oldToken)) next.delete(hash);
  const token = crypto.randomBytes(32).toString("hex");
  const hash = tokenHashes(token)[role === "admin" ? 1 : 0];
  let counters = adminCounters;
  if (role === "admin") {
    const standalone = controlGeneration === "standalone";
    if (standalone) counters = admin && acceptedCounter(admin, counter);
    if (!counters) return null;
    next.set(hash, { userId, role, expires: now + ADMIN_ABSOLUTE, lastSeen: now, stepUpAt: standalone ? now : 0, fingerprint: fingerprint(admin), controlGeneration });
  } else {
    next.set(hash, { userId, role, expires: now + DAY, revision });
  }
  commit(next, counters);
  return { token, expiresIn: Math.floor((role === "admin" ? ADMIN_ABSOLUTE : DAY) / 1000) };
}

function stepUp(token, admin, counter) {
  const current = lookup(token);
  const counters = acceptedCounter(admin, counter);
  if (!current || current.session.role !== "admin" || current.session.userId !== admin.id || !counters) return null;
  const now = Date.now();
  const next = new Map(sessions);
  next.set(current.hash, { ...current.session, lastSeen: now, stepUpAt: now });
  commit(next, counters);
  return now + STEP_UP;
}

function revoke(token) {
  const next = new Map(sessions);
  for (const hash of tokenHashes(token)) next.delete(hash);
  if (next.size !== sessions.size) commit(next);
}

function revokeReader(userId) {
  const next = new Map([...sessions].filter(([, session]) => session.role !== "reader" || session.userId !== userId));
  if (next.size !== sessions.size) commit(next);
}

module.exports = { STEP_UP, sessionFor, sessionBinding, open, openFromControl, stepUp, revoke, revokeReader };
