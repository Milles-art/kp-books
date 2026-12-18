const crypto = require("node:crypto");
const { promisify } = require("node:util");
const scrypt = promisify(crypto.scrypt);

const OPTIONS = { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 };
const LEGACY = { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 };
const DUMMY_SALT = "kp-books-auth-dummy-salt-v2";
const COMMON = new Set(["password", "password123", "password123456789", "123456789012345", "qwertyuiopasdfgh", "letmeinletmeinletmein", "adminadminadmin", "kipanyabookstore", "kpbookskpbookskpbooks"]);
let active = 0;

function error(status, message) {
  const exception = new Error(message);
  exception.status = status;
  return exception;
}

function newPassword(value) {
  if (typeof value !== "string" || value.length < 15 || value.length > 128 || value.trim().length < 15 ||
      /^(.)\1+$/su.test(value) || COMMON.has(value.toLowerCase())) {
    throw error(400, "Choose a strong, unique password between 15 and 128 characters.");
  }
  return value;
}

function loginPassword(value) {
  if (typeof value !== "string" || value.length < 1 || value.length > 128) throw error(401, "Invalid sign-in details.");
  return value;
}

async function derive(value, salt, options) {
  if (active >= 2) throw error(429, "Sign-in is busy. Please try again in a moment.");
  active++;
  try {
    return Buffer.from(await scrypt(value, salt, 64, options));
  } finally {
    active--;
  }
}

async function preparePassword(value, { legacyUpgrade = false } = {}) {
  const password = legacyUpgrade ? loginPassword(value) : newPassword(value);
  const salt = crypto.randomBytes(24).toString("hex");
  return { version: 2, salt, hash: (await derive(password, salt, OPTIONS)).toString("hex") };
}

function validCredential(credential) {
  return credential && (credential.version === undefined || credential.version === 2) &&
    typeof credential.salt === "string" && /^[a-f0-9]{32,48}$/.test(credential.salt) &&
    typeof credential.hash === "string" && /^[a-f0-9]{128}$/.test(credential.hash);
}

async function verifyPassword(value, credential) {
  const password = loginPassword(value);
  const valid = validCredential(credential);
  const computed = await derive(password, valid ? credential.salt : DUMMY_SALT,
    valid && credential.version === undefined ? LEGACY : OPTIONS);
  const matches = Boolean(valid && crypto.timingSafeEqual(computed, Buffer.from(credential.hash, "hex")));
  // A failed legacy-password check also incurs the modern cost to reduce the
  // account-enumeration difference while successful logins upgrade the hash.
  if (valid && credential.version === undefined && !matches) await derive(password, DUMMY_SALT, OPTIONS);
  return matches;
}

module.exports = { preparePassword, verifyPassword, validCredential };
