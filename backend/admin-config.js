const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { validCredential } = require("./passwords");

const PERMISSIONS = ["catalog", "finance", "readers", "settings"];
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function encodeBase32(buffer) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits) output += BASE32[(value << (5 - bits)) & 31];
  return output;
}

function decodeBase32(value) {
  let bits = 0;
  let word = 0;
  const bytes = [];
  for (const character of value) {
    const digit = BASE32.indexOf(character);
    if (digit < 0) throw new Error("Invalid administrator authenticator key.");
    word = (word << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bytes.push((word >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function totpMatch(secret, value, now = Date.now()) {
  if (typeof value !== "string" || !/^\d{6}$/.test(value)) return null;
  const key = decodeBase32(secret);
  const current = Math.floor(now / 30_000);
  for (let counter = current - 1; counter <= current + 1; counter++) {
    const input = Buffer.alloc(8);
    input.writeBigUInt64BE(BigInt(counter));
    const digest = crypto.createHmac("sha1", key).update(input).digest();
    const offset = digest[digest.length - 1] & 15;
    const code = String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
    if (crypto.timingSafeEqual(Buffer.from(code), Buffer.from(value))) return counter;
  }
  return null;
}

function readPrivateConfig(filename) {
  if (!path.isAbsolute(filename)) throw new Error("Administrator configuration must use an absolute private path.");
  const stat = fs.lstatSync(filename);
  if (!stat.isFile() || (stat.mode & 0o077) !== 0 || (typeof process.getuid === "function" && stat.uid !== process.getuid())) {
    throw new Error("Administrator configuration must be a regular file owned by the service account with mode 0600.");
  }
  const data = JSON.parse(fs.readFileSync(filename, "utf8"));
  if (data?.version !== 1 || !Array.isArray(data.admins) || data.admins.length === 0) throw new Error("Invalid administrator configuration.");
  const ids = new Set();
  const names = new Set();
  for (const admin of data.admins) {
    if (!admin || typeof admin.id !== "string" || !/^[a-f0-9-]{36}$/.test(admin.id) || ids.has(admin.id) ||
        typeof admin.username !== "string" || !/^[a-zA-Z0-9_.-]{3,64}$/.test(admin.username) || names.has(admin.username.toLowerCase()) ||
        !validCredential(admin.credential) || admin.credential.version !== 2 || typeof admin.totpSecret !== "string" ||
        !/^[A-Z2-7]{32}$/.test(admin.totpSecret) || !Array.isArray(admin.permissions) || !admin.permissions.length ||
        admin.permissions.some(permission => !PERMISSIONS.includes(permission))) {
      throw new Error("Invalid administrator configuration entry.");
    }
    ids.add(admin.id);
    names.add(admin.username.toLowerCase());
  }
  return data;
}

let configured;
function admins() {
  if (configured) return configured;
  const filename = process.env.KP_ADMIN_CONFIG_FILE;
  configured = filename ? readPrivateConfig(filename).admins : [];
  return configured;
}

function adminById(id) {
  return admins().find(admin => admin.id === id);
}

function adminByName(username) {
  return typeof username === "string" ? admins().find(admin => admin.username.toLowerCase() === username.toLowerCase()) : undefined;
}

function fingerprint(admin) {
  return crypto.createHash("sha256").update(JSON.stringify([admin.id, admin.credential, admin.totpSecret, admin.permissions])).digest("hex");
}

module.exports = { admins, adminById, adminByName, fingerprint, readPrivateConfig, encodeBase32, totpMatch, PERMISSIONS };
