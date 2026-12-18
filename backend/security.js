const crypto = require("node:crypto");
const net = require("node:net");
const path = require("node:path");
const fs = require("node:fs");

const bindHost = process.env.HOST || "127.0.0.1";
const bindAddress = canonicalIp(bindHost);
const loopback = bindHost === "localhost" || bindAddress === "::1" || bindAddress?.startsWith("127.");
const publicHosting = process.env.NODE_ENV === "production" || process.env.KP_PUBLIC_ORIGIN !== undefined || !loopback;
const publicOrigin = process.env.KP_PUBLIC_ORIGIN || null;

function canonicalIp(value) {
  if (typeof value !== "string") return null;
  if (net.isIP(value) === 4) return value;
  if (net.isIP(value) !== 6) return null;
  try {
    const ip = new URL(`http://[${value}]/`).hostname.slice(1, -1);
    const mapped = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(ip);
    if (!mapped) return ip;
    const high = parseInt(mapped[1], 16);
    const low = parseInt(mapped[2], 16);
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  } catch {
    return null;
  }
}

function isLoopback(ip) { return ip === "::1" || ip?.startsWith("127."); }
function privateOutsideProject(filename) {
  const location = fs.realpathSync(filename);
  const project = fs.realpathSync(path.resolve(__dirname, ".."));
  if (location === project || location.startsWith(project + path.sep)) throw new Error("Keep administrator credentials outside the application source and public webroot.");
}

const trustedProxy = canonicalIp(process.env.KP_TRUSTED_PROXY_IP);
function validateHostingSecurity() {
  if (process.env.KP_TRUSTED_PROXY_IP !== undefined && !trustedProxy) throw new Error("KP_TRUSTED_PROXY_IP must be the literal IP address of a trusted reverse proxy.");
  if (process.env.KP_ADMIN_CONFIG_FILE) {
    privateOutsideProject(process.env.KP_ADMIN_CONFIG_FILE);
    require("./store").assertOutsidePublic(process.env.KP_ADMIN_CONFIG_FILE);
  }
  const configuredAdmins = require("./admin-config").admins();
  if (!publicHosting) return;
  if (!loopback) throw new Error("Bind the application to loopback and use a configured HTTPS reverse proxy on the same host.");
  if (!trustedProxy || !isLoopback(trustedProxy)) throw new Error("Set KP_TRUSTED_PROXY_IP to the loopback address of the HTTPS reverse proxy.");
  let origin;
  try { origin = new URL(publicOrigin); } catch { /* Checked below. */ }
  if (origin?.protocol !== "https:" || origin.origin !== publicOrigin) throw new Error("KP_PUBLIC_ORIGIN must be the exact HTTPS site origin, without a trailing slash or path.");
  if (!configuredAdmins.length) throw new Error("Enroll an administrator with backend/enroll-admin.js and set KP_ADMIN_CONFIG_FILE to its private configuration file.");
  require("./auth-mail").validateMailConfiguration();
}

function singleHeader(req, name) {
  if (Array.isArray(req.rawHeaders)) {
    let value;
    let count = 0;
    for (let index = 0; index < req.rawHeaders.length; index += 2) {
      if (req.rawHeaders[index].toLowerCase() === name) {
        value = req.rawHeaders[index + 1];
        count++;
      }
    }
    return count === 1 ? value : undefined;
  }
  const value = req.headers?.[name];
  return typeof value === "string" && !value.includes(",") ? value : undefined;
}

function requestOrigin(req) {
  return publicOrigin ?? `http://${singleHeader(req, "host")}`;
}

function validateRequest(req) {
  const { HttpError } = require("./http");
  const host = singleHeader(req, "host");
  const peer = canonicalIp(req.socket.remoteAddress);
  if (publicHosting) {
    const expectedHost = new URL(publicOrigin).host;
    const real = canonicalIp(singleHeader(req, "x-real-ip"));
    if (!trustedProxy || peer !== trustedProxy || singleHeader(req, "x-forwarded-proto") !== "https" || host?.toLowerCase() !== expectedHost.toLowerCase() || !real) {
      throw new HttpError(403, "Request must use the configured HTTPS reverse proxy.");
    }
    return;
  }
  if (!isLoopback(peer) || !host || !/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host) ||
      Object.keys(req.headers ?? {}).some(name => name.startsWith("x-forwarded-") || name === "forwarded" || name === "x-real-ip")) {
    throw new HttpError(403, "Local development accepts direct loopback requests only.");
  }
  const target = new URL(`http://${host}`);
  const port = Number(target.port || 80);
  if (req.socket.localPort && port !== req.socket.localPort) throw new HttpError(403, "Host does not match the local service.");
}

function requestAddress(req) {
  const peer = canonicalIp(req.socket.remoteAddress);
  if (publicHosting && trustedProxy && peer === trustedProxy) return canonicalIp(singleHeader(req, "x-real-ip")) ?? "unknown";
  return peer ?? "unknown";
}

const WINDOW_MS = 5 * 60_000;
const MAX_BUCKETS = 12_000;
const IP_LIMITS = { admin: 12, login: 30, register: 10, resend: 6, recover: 6, verify: 12, reset: 12, stepup: 12 };
const PAIRED_LIMITS = { admin: 8, login: 10, register: 5, resend: 3, recover: 3, verify: 8, reset: 8, stepup: 8 };
const attempts = new Map();
let nextCleanup = 0;

function key(req, operation, identity) {
  const value = typeof identity === "string" && identity.length <= 254 ? identity.trim().toLowerCase() : "";
  return `pair:${operation}:${requestAddress(req)}:${crypto.createHash("sha256").update(value).digest("hex")}`;
}

function consume(key, limit, time) {
  let bucket = attempts.get(key);
  if (!bucket || bucket.expires <= time) {
    if (!bucket && attempts.size >= MAX_BUCKETS) return Math.ceil(WINDOW_MS / 1000);
    bucket = { count: 0, expires: time + WINDOW_MS };
    attempts.set(key, bucket);
  }
  if (bucket.count >= limit) return Math.ceil((bucket.expires - time) / 1000);
  bucket.count++;
  return 0;
}

function authRetryAfter(req, operation, identity) {
  const time = Date.now();
  if (time >= nextCleanup) {
    for (const [name, bucket] of attempts) if (bucket.expires <= time) attempts.delete(name);
    nextCleanup = time + 60_000;
  }
  return consume(`global:${operation}`, 900, time) || consume(`ip:${operation}:${requestAddress(req)}`, IP_LIMITS[operation], time) ||
    consume(key(req, operation, identity), PAIRED_LIMITS[operation], time);
}

function clearAuthAttempts(req, operation, identity) { attempts.delete(key(req, operation, identity)); }
module.exports = { validateHostingSecurity, validateRequest, requestAddress, requestOrigin, publicHosting, publicOrigin, authRetryAfter, clearAuthAttempts };
