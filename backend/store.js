const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const dataDir = path.resolve(process.env.KP_BOOKS_DATA_DIR || path.join(__dirname, "data"));
const file = path.join(dataDir, "admin.json");
const databaseFile = path.join(dataDir, "catalog.sqlite");
const mediaDir = path.join(dataDir, "media");
const auditFile = path.join(dataDir, "audit.jsonl");
const publicDir = path.resolve(__dirname, "../frontend/dist");
const mediaIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(webp|png|jpg)$/;

let cached;
let cachedVersion;
let connection;
const versions = new WeakMap();

function database() {
  if (connection) return connection;
  if (!fs.existsSync(databaseFile)) {
    try { fs.closeSync(fs.openSync(databaseFile, "wx", 0o600)); }
    catch (error) { if (error.code !== "EEXIST") throw error; }
  }
  requirePrivateFile(databaseFile, false);
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(databaseFile, { timeout: 2000 });
  try {
    db.exec(`PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA trusted_schema = OFF;
      CREATE TABLE IF NOT EXISTS catalog_sections (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS catalog_revision (id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL) STRICT;`);
    db.exec("BEGIN IMMEDIATE");
    const existing = db.prepare("SELECT revision FROM catalog_revision WHERE id = 1").get();
    if (!existing) {
      const original = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!Array.isArray(original.books) || !Array.isArray(original.users) || !Array.isArray(original.orders)) {
        throw new Error("The existing catalog cannot be migrated safely.");
      }
      const insert = db.prepare("INSERT INTO catalog_sections (name, value) VALUES (?, ?)");
      for (const [name, value] of Object.entries(original)) insert.run(name, JSON.stringify(value));
      db.prepare("INSERT INTO catalog_revision (id, revision) VALUES (1, 0)").run();
    }
    db.exec("COMMIT");
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    db.close();
    throw error;
  }
  connection = {
    db,
    revision: db.prepare("SELECT revision FROM catalog_revision WHERE id = 1"),
    sections: db.prepare("SELECT name, value FROM catalog_sections ORDER BY name"),
    upsert: db.prepare("INSERT INTO catalog_sections (name, value) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value"),
    remove: db.prepare("DELETE FROM catalog_sections WHERE name = ?"),
    advance: db.prepare("UPDATE catalog_revision SET revision = revision + 1 WHERE id = 1"),
  };
  return connection;
}

function catalogSnapshot(state) {
  return Object.fromEntries(state.sections.all().map(({ name, value }) => [name, JSON.parse(value)]));
}

function freezeSnapshot(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeSnapshot(child);
    Object.freeze(value);
  }
  return value;
}

function loadReadOnly() {
  const state = database();
  const version = state.revision.get().revision;
  if (cachedVersion !== version) {
    state.db.exec("BEGIN");
    try {
      const consistentVersion = state.revision.get().revision;
      const snapshot = catalogSnapshot(state);
      state.db.exec("COMMIT");
      cached = freezeSnapshot(snapshot);
      cachedVersion = consistentVersion;
    } catch (error) {
      if (state.db.isTransaction) state.db.exec("ROLLBACK");
      throw error;
    }
  }
  return cached;
}

function load() {
  const result = structuredClone(loadReadOnly());
  versions.set(result, cachedVersion);
  return result;
}

function syncDirectory(directory) {
  const descriptor = fs.openSync(directory, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY);
  try { fs.fsyncSync(descriptor); }
  finally { fs.closeSync(descriptor); }
}

function writeJsonAtomic(filename, value) {
  const pending = path.join(path.dirname(filename), `.${path.basename(filename, ".json")}-${crypto.randomUUID()}.tmp`);
  try {
    fs.writeFileSync(pending, JSON.stringify(value, null, 2) + "\n", { mode: 0o600, flag: "wx", flush: true });
    fs.renameSync(pending, filename);
    syncDirectory(path.dirname(filename));
  } catch (error) {
    fs.rmSync(pending, { force: true });
    throw error;
  }
}

function save(store) {
  const expected = versions.get(store);
  const state = database();
  state.db.exec("BEGIN IMMEDIATE");
  let revision;
  try {
    revision = state.revision.get().revision;
    if (expected !== revision) {
      const error = new Error("The catalog changed while this operation was in progress. Please try again.");
      error.status = 409;
      throw error;
    }
    const previous = cachedVersion === revision ? cached : catalogSnapshot(state);
    const keys = new Set([...Object.keys(previous), ...Object.keys(store)]);
    let changed = false;
    for (const key of keys) {
      const next = JSON.stringify(store[key]);
      if (next === JSON.stringify(previous[key])) continue;
      if (next === undefined) state.remove.run(key);
      else state.upsert.run(key, next);
      changed = true;
    }
    if (changed) {
      state.advance.run();
      revision++;
    }
    state.db.exec("COMMIT");
  } catch (error) {
    if (state.db.isTransaction) state.db.exec("ROLLBACK");
    throw error;
  }
  cached = freezeSnapshot(structuredClone(store));
  cachedVersion = revision;
  versions.set(store, cachedVersion);
}

function verifyMedia(store, directory = mediaDir) {
  const ids = new Set();
  function addPublicImage(url) {
    const prefix = "/api/local/media/";
    if (typeof url === "string" && url.startsWith(prefix)) ids.add(url.slice(prefix.length));
  }
  for (const book of store.books) {
    addPublicImage(book.cover);
    for (let page = 1; page <= (book.pagesUploaded ?? 0); page++) {
      const id = book.pageImages?.[page];
      if (!id) throw new Error(`Missing uploaded page ${page} for ${book.slug}.`);
      ids.add(id);
    }
    for (const id of Object.values(book.pageImages ?? {})) ids.add(id);
  }
  for (const author of store.authors) addPublicImage(author.portrait);
  for (const id of ids) {
    if (typeof id !== "string" || !mediaIdPattern.test(id)) {
      throw new Error("Invalid stored image identifier.");
    }
    const stat = fs.lstatSync(path.join(directory, id), { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size === 0) throw new Error(`Missing or empty stored image: ${id}`);
  }
  return ids.size;
}

/** Resolve even a future path through its closest existing ancestor. */
function resolvedPath(location) {
  let parent = path.resolve(location);
  const suffix = [];
  while (!fs.existsSync(parent)) {
    const next = path.dirname(parent);
    if (next === parent) throw new Error("Could not resolve storage location.");
    suffix.unshift(path.basename(parent));
    parent = next;
  }
  return path.join(fs.realpathSync(parent), ...suffix);
}

function within(child, root) {
  const relative = path.relative(root, child);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

function assertOutsidePublic(location, webroot = publicDir) {
  const real = resolvedPath(location);
  const publicReal = resolvedPath(webroot);
  if (within(real, publicReal) || within(publicReal, real)) {
    throw new Error("Private storage must be separate from the public frontend directory.");
  }
}

function assertPrivatePaths(webroot = publicDir) {
  for (const location of [dataDir, mediaDir, file, databaseFile, `${databaseFile}-wal`, `${databaseFile}-shm`,
    auditFile, path.join(dataDir, "sessions.json")]) {
    assertOutsidePublic(location, webroot);
  }
}

function requirePrivateFile(location, isDirectory) {
  const info = fs.lstatSync(location);
  if ((isDirectory ? !info.isDirectory() : !info.isFile()) ||
      (typeof process.getuid === "function" && info.uid !== process.getuid()) ||
      (info.mode & 0o077) !== 0) {
    throw new Error("Production data must be owned by the service account with private file permissions (0600 files, 0700 directories).");
  }
}

function assertPersistentStorage(webroot = publicDir) {
  if (!process.env.KP_BOOKS_DATA_DIR || !path.isAbsolute(process.env.KP_BOOKS_DATA_DIR)) {
    throw new Error("Set KP_BOOKS_DATA_DIR to an absolute persistent data directory before public hosting.");
  }
  fs.accessSync(dataDir, fs.constants.R_OK | fs.constants.W_OK | fs.constants.X_OK);
  fs.accessSync(mediaDir, fs.constants.R_OK | fs.constants.W_OK | fs.constants.X_OK);
  assertPrivatePaths(webroot);
  requirePrivateFile(dataDir, true);
  requirePrivateFile(mediaDir, true);
  requirePrivateFile(file, false);
  for (const name of ["sessions.json", "audit.jsonl", ".kp-books.lock", "watermark.key", "catalog.sqlite", "catalog.sqlite-wal", "catalog.sqlite-shm"]) {
    const location = path.join(dataDir, name);
    if (fs.existsSync(location)) requirePrivateFile(location, false);
  }
  for (const name of fs.readdirSync(mediaDir)) {
    if (mediaIdPattern.test(name)) requirePrivateFile(path.join(mediaDir, name), false);
  }

  // The launcher leaves the locked open file description on descriptor 9.
  // Verify that Node inherited the same file and still holds the exclusive lock.
  try {
    const lock = fs.statSync(path.join(dataDir, ".kp-books.lock"));
    const descriptor = fs.fstatSync(9);
    if (lock.dev !== descriptor.dev || lock.ino !== descriptor.ino) throw new Error();
    const checked = spawnSync("flock", ["--exclusive", "--nonblock", "3"], {
      stdio: ["ignore", "ignore", "ignore", 9],
    });
    if (checked.status !== 0) throw new Error();
  } catch {
    throw new Error("Start public hosting with sh backend/serve.sh to lock the persistent data directory.");
  }
  verifyMedia(load());
}

function log(store, action, detail, by) {
  const entry = { id: crypto.randomUUID(), at: new Date().toISOString(), action, detail, by };
  auditEvent(by, action, detail, { eventId: entry.id });
  store.activity.unshift(entry);
  store.activity = store.activity.slice(0, 100);
}

/** Append operations to the private journal. Database activity remains a recent-event view. */
function auditEvent(actor, action, detail, fields = {}) {
  const value = {
    ...fields,
    id: crypto.randomUUID(), at: new Date().toISOString(),
    actor: typeof actor === "string" ? actor : actor?.username || actor?.id || "anonymous",
    action: String(action).slice(0, 128), detail: typeof detail === "string" ? detail.slice(0, 1024) : "",
  };
  const line = JSON.stringify(value) + "\n";
  if (Buffer.byteLength(line) > 8 * 1024) throw new Error("Audit record exceeds its size limit.");
  const fd = fs.openSync(auditFile, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_APPEND | fs.constants.O_NOFOLLOW, 0o600);
  try { fs.writeFileSync(fd, line); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
}

module.exports = { load, loadReadOnly, save, log, auditEvent, dataDir, mediaDir, auditFile, publicDir, mediaIdPattern,
  writeJsonAtomic, verifyMedia, syncDirectory, resolvedPath, within, assertOutsidePublic, assertPrivatePaths, assertPersistentStorage };
