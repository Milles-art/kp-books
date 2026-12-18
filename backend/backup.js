const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const {
  dataDir, mediaDir, auditFile, load, verifyMedia, syncDirectory, writeJsonAtomic,
  resolvedPath, within, assertOutsidePublic, mediaIdPattern,
} = require("./store");

const MAGIC = Buffer.from("KPBK2\n");
const NONCE_SIZE = 12;
const TAG_SIZE = 16;
const HEADER_SIZE = MAGIC.length + NONCE_SIZE;
const MAX_MANIFEST = 16 * 1024 * 1024;
const MAX_ENTRIES = 100_000;
const NO_FOLLOW = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW;

const existsEntry = (filename) => !!fs.lstatSync(filename, { throwIfNoEntry: false });

function requirePrivate(stat, directory = false) {
  if (!(directory ? stat.isDirectory() : stat.isFile()) || (stat.mode & 0o077) !== 0 ||
      (typeof process.getuid === "function" && stat.uid !== process.getuid())) {
    throw new Error("Backup files and directories must be private and owned by the current service account (0600 files, 0700 directories).");
  }
}

function keyPath(location = process.env.KP_BACKUP_KEY_FILE) {
  if (!location || !path.isAbsolute(location)) throw new Error("Set KP_BACKUP_KEY_FILE to an absolute private key file path.");
  assertOutsidePublic(location);
  const real = resolvedPath(location);
  if (within(real, resolvedPath(dataDir))) throw new Error("Keep the backup key outside the live data directory.");
  return path.resolve(location);
}

function getKey() {
  const filename = keyPath();
  const fd = fs.openSync(filename, NO_FOLLOW);
  try {
    const stat = fs.fstatSync(fd);
    requirePrivate(stat);
    if (stat.size !== 32) throw new Error("The backup key must contain exactly 32 bytes.");
    return fs.readFileSync(fd);
  } finally { fs.closeSync(fd); }
}

function generateKey(filename) {
  if (!filename) throw new Error("Provide a new absolute pathname for the backup key.");
  const location = keyPath(filename);
  fs.mkdirSync(path.dirname(location), { recursive: true, mode: 0o700 });
  fs.writeFileSync(location, crypto.randomBytes(32), { flag: "wx", mode: 0o600, flush: true });
  syncDirectory(path.dirname(location));
  console.log(`Backup key created: ${location}`);
}

async function* fileChunks(source) {
  if (source.buffer) {
    yield source.buffer;
  } else if (source.size > 0) {
    const stream = fs.createReadStream(source.filename, { start: 0, end: source.size - 1, flags: NO_FOLLOW });
    for await (const chunk of stream) yield chunk;
  }
}

function fileSource(name, filename) {
  const stat = fs.lstatSync(filename);
  if (!stat.isFile()) throw new Error(`Cannot back up a non-regular file: ${name}`);
  return { name, filename, size: stat.size };
}

async function hashSource(source) {
  const hash = crypto.createHash("sha256");
  let size = 0;
  for await (const chunk of fileChunks(source)) { hash.update(chunk); size += chunk.length; }
  if (size !== source.size) throw new Error(`File changed while preparing the backup: ${source.name}`);
  return hash.digest("hex");
}

async function collectSources() {
  const snapshot = load();
  verifyMedia(snapshot);
  const buffer = Buffer.from(JSON.stringify(snapshot, null, 2) + "\n");
  const sources = [{ name: "admin.json", buffer, size: buffer.length }];
  for (const [name, filename] of [["audit.jsonl", auditFile], ["watermark.key", path.join(dataDir, "watermark.key")]]) {
    if (existsEntry(filename)) sources.push(fileSource(name, filename));
  }
  for (const name of fs.readdirSync(mediaDir).sort()) {
    if (mediaIdPattern.test(name)) sources.push(fileSource(`media/${name}`, path.join(mediaDir, name)));
  }
  if (sources.length > MAX_ENTRIES) throw new Error("Too many files in one backup.");
  const entries = [];
  for (const source of sources) {
    entries.push({ name: source.name, size: source.size, sha256: await hashSource(source) });
  }
  return { sources, entries };
}

async function backup(destination) {
  if (!destination) throw new Error("Provide a private backup directory.");
  const root = path.resolve(destination);
  assertOutsidePublic(root);
  if (within(resolvedPath(root), resolvedPath(dataDir)) || within(resolvedPath(keyPath()), resolvedPath(root))) {
    throw new Error("Keep backups separate from live data and the encryption key.");
  }
  const key = getKey();
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  requirePrivate(fs.lstatSync(root), true);
  const { sources, entries } = await collectSources();
  const manifest = Buffer.from(JSON.stringify({ version: 2, createdAt: new Date().toISOString(), entries }));
  if (manifest.length > MAX_MANIFEST) throw new Error("Backup manifest exceeds the size limit.");
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32BE(manifest.length);
  const nonce = crypto.randomBytes(NONCE_SIZE);
  const header = Buffer.concat([MAGIC, nonce]);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(header);
  const pending = path.join(root, `.kp-books-backup-${crypto.randomUUID()}.tmp`);
  const target = path.join(root, `kp-books-${new Date().toISOString().replace(/[:.]/g, "-")}-${crypto.randomUUID()}.kpb`);
  let fd;
  try {
    fd = await fs.promises.open(pending, "wx", 0o600);
    await fd.writeFile(header);
    await fd.writeFile(cipher.update(prefix));
    await fd.writeFile(cipher.update(manifest));
    for (let index = 0; index < sources.length; index++) {
      const source = sources[index];
      const hash = crypto.createHash("sha256");
      let size = 0;
      for await (const chunk of fileChunks(source)) {
        hash.update(chunk);
        size += chunk.length;
        await fd.writeFile(cipher.update(chunk));
      }
      if (size !== source.size || hash.digest("hex") !== entries[index].sha256) {
        throw new Error(`File changed during backup: ${source.name}`);
      }
    }
    await fd.writeFile(cipher.final());
    await fd.writeFile(cipher.getAuthTag());
    await fd.sync();
    await fd.close();
    fd = null;
    // Verify both the authentication tag and the file manifest before publishing.
    await inspectBackup(pending, key);
    fs.renameSync(pending, target);
    syncDirectory(root);
    console.log(`Encrypted backup complete: ${target} (${entries.length} files verified)`);
  } catch (error) {
    await fd?.close();
    fs.rmSync(pending, { force: true });
    throw error;
  }
}

function validateManifest(manifest) {
  const names = new Set();
  if (manifest?.version !== 2 || !Array.isArray(manifest.entries) || manifest.entries.length < 1 || manifest.entries.length > MAX_ENTRIES) {
    throw new Error("The backup manifest is invalid.");
  }
  for (const { name, size, sha256 } of manifest.entries) {
    const validName = name === "admin.json" || name === "audit.jsonl" || name === "watermark.key" ||
      (typeof name === "string" && name.startsWith("media/") && mediaIdPattern.test(name.slice(6)));
    if (!validName || names.has(name) || !Number.isSafeInteger(size) || size < 0 ||
        typeof sha256 !== "string" || !/^[a-f0-9]{64}$/.test(sha256)) {
      throw new Error("The backup contains an invalid or repeated file record.");
    }
    if (name === "watermark.key" && size !== 32) throw new Error("The watermark key is invalid.");
    names.add(name);
  }
  if (!names.has("admin.json")) throw new Error("The backup is missing its catalog.");
  return manifest.entries;
}

// Read encrypted data in bounded chunks. The last iteration checks the GCM authentication tag.
async function* decryptedChunks(fd, size, header, tag, key) {
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, header.subarray(MAGIC.length));
  decipher.setAAD(header);
  decipher.setAuthTag(tag);
  const stream = fd.createReadStream({ start: HEADER_SIZE, end: size - TAG_SIZE - 1, autoClose: false });
  try {
    for await (const chunk of stream) yield decipher.update(chunk);
    yield decipher.final();
  } finally { stream.destroy(); }
}

class ChunkReader {
  constructor(iterator) {
    this.iterator = iterator;
    this.remaining = Buffer.alloc(0);
  }
  async take(size) {
    const parts = [];
    let length = 0;
    while (length < size) {
      if (!this.remaining.length) {
        const value = await this.iterator.next();
        if (value.done) throw new Error("The backup ended unexpectedly.");
        this.remaining = value.value;
      }
      const n = Math.min(size - length, this.remaining.length);
      parts.push(this.remaining.subarray(0, n));
      this.remaining = this.remaining.subarray(n);
      length += n;
    }
    return Buffer.concat(parts, size);
  }
  async end() {
    if (this.remaining.length) throw new Error("Unexpected trailing backup data.");
    for (;;) {
      const value = await this.iterator.next();
      if (value.done) return;
      if (value.value.length) throw new Error("Unexpected trailing backup data.");
    }
  }
}

async function inspectBackup(filename, key, destination) {
  assertOutsidePublic(filename);
  const fd = await fs.promises.open(filename, NO_FOLLOW);
  let reader;
  try {
    const stat = await fd.stat();
    requirePrivate(stat);
    if (stat.size < HEADER_SIZE + TAG_SIZE + 4) throw new Error("The backup is too short.");
    const header = Buffer.alloc(HEADER_SIZE);
    const tag = Buffer.alloc(TAG_SIZE);
    await fd.read(header, 0, header.length, 0);
    if (!header.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("Unsupported backup format.");
    await fd.read(tag, 0, tag.length, stat.size - TAG_SIZE);
    reader = new ChunkReader(decryptedChunks(fd, stat.size, header, tag, key));
    const manifestSize = (await reader.take(4)).readUInt32BE();
    if (manifestSize === 0 || manifestSize > MAX_MANIFEST) throw new Error("Invalid backup manifest size.");
    const entries = validateManifest(JSON.parse((await reader.take(manifestSize)).toString("utf8")));
    const declaredSize = entries.reduce((total, entry) => total + entry.size, 0);
    if (declaredSize !== stat.size - HEADER_SIZE - TAG_SIZE - 4 - manifestSize) throw new Error("Backup file sizes do not match the archive length.");
    for (const entry of entries) {
      const hash = crypto.createHash("sha256");
      let remaining = entry.size;
      const output = destination && await fs.promises.open(path.join(destination, entry.name), "wx", 0o600);
      try {
        while (remaining > 0) {
          const chunk = await reader.take(Math.min(remaining, 64 * 1024));
          hash.update(chunk);
          await output?.writeFile(chunk);
          remaining -= chunk.length;
        }
        if (hash.digest("hex") !== entry.sha256) throw new Error(`Backup checksum mismatch: ${entry.name}`);
        await output?.sync();
      } finally { await output?.close(); }
    }
    await reader.end();
    return entries.length;
  } finally {
    await reader?.iterator.return();
    await fd.close();
  }
}

async function restore(filename, destination) {
  if (!destination) throw new Error("Provide a new destination directory.");
  const target = path.resolve(destination);
  assertOutsidePublic(target);
  if (within(resolvedPath(target), resolvedPath(dataDir)) || within(resolvedPath(dataDir), resolvedPath(target))) {
    throw new Error("Choose a restore destination separate from live data.");
  }
  if (existsEntry(target)) throw new Error("The restore destination already exists.");
  const key = getKey();
  // Authenticate and check every byte before writing any plaintext to disk.
  await inspectBackup(filename, key);
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  const pending = fs.mkdtempSync(path.join(path.dirname(target), ".kp-books-restore-"));
  try {
    fs.mkdirSync(path.join(pending, "media"), { mode: 0o700 });
    const count = await inspectBackup(filename, key, pending);
    const snapshot = JSON.parse(fs.readFileSync(path.join(pending, "admin.json"), "utf8"));
    verifyMedia(snapshot, path.join(pending, "media"));
    // One-use links are transient authentication state and must not be revived by a restore.
    if (snapshot.authTokens?.length) {
      snapshot.authTokens = [];
      writeJsonAtomic(path.join(pending, "admin.json"), snapshot);
    }
    syncDirectory(path.join(pending, "media"));
    syncDirectory(pending);
    if (existsEntry(target)) throw new Error("The restore destination already exists.");
    fs.renameSync(pending, target);
    syncDirectory(path.dirname(target));
    console.log(`Verified restore complete: ${target} (${count} files)`);
  } catch (error) {
    fs.rmSync(pending, { recursive: true, force: true });
    throw error;
  }
}

async function main() {
  const [operation, source, destination] = process.argv.slice(2);
  if (operation === "keygen") return generateKey(source);
  if (operation === "create") return backup(source);
  if ((operation === "verify" || operation === "restore") && !source) throw new Error("Provide an encrypted backup file.");
  if (operation === "verify") {
    const count = await inspectBackup(source, getKey());
    console.log(`Encrypted backup authenticated and verified (${count} files).`);
  } else if (operation === "restore") {
    await restore(source, destination);
  } else {
    throw new Error("Usage: backup.js keygen <key-file> | create <backup-dir> | verify <backup.kpb> | restore <backup.kpb> <new-dir>");
  }
}

main().catch((error) => { console.error(`Kp Books backup failed: ${error.message}`); process.exitCode = 1; });
