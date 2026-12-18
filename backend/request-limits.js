const { requestAddress } = require("./security");

const MAX_BUCKETS = 25_000;
const buckets = new Map();
const active = new Map();
let cleanupAt = 0;

function consume(key, limit, interval) {
  const now = Date.now();
  if (now >= cleanupAt) {
    for (const [name, bucket] of buckets) if (bucket.until <= now) buckets.delete(name);
    cleanupAt = now + 30_000;
  }
  let bucket = buckets.get(key);
  if (!bucket || bucket.until <= now) {
    if (!bucket && buckets.size >= MAX_BUCKETS) return 30;
    bucket = { count: 0, until: now + interval };
    buckets.set(key, bucket);
  }
  if (bucket.count >= limit) return Math.max(1, Math.ceil((bucket.until - now) / 1000));
  bucket.count++;
  return 0;
}

function reject(res, retry) {
  res.writeHead(429, { "Content-Type": "application/json", "Cache-Control": "no-store", "Retry-After": String(retry) });
  res.end(JSON.stringify({ error: "Too many requests. Please try again shortly." }));
  return false;
}

function admit(req, res, pathname) {
  const api = pathname.startsWith("/api/local/");
  const image = pathname.startsWith("/api/local/page/") || pathname.startsWith("/api/local/media/");
  const upload = ["/api/local/admin/media", "/api/local/admin/books/pages/add"].includes(pathname) && req.method === "POST";
  const group = upload ? "upload" : image ? "image" : api ? "api" : "static";
  const address = requestAddress(req);
  const ipLimit = { upload: 720, image: 240, api: 360, static: 600 }[group];
  const globalRate = { upload: 16, image: 140, api: 150, static: 200 }[group];
  const retry = consume(`ip:${address}:${group}`, ipLimit, 60_000) ||
    consume(`global:${group}`, globalRate, 1000);
  if (retry) return reject(res, retry);
  const concurrent = active.get(group) ?? 0;
  const max = { upload: 4, image: 24, api: 48, static: 96 }[group];
  if (concurrent >= max) return reject(res, 1);
  active.set(group, concurrent + 1);
  let released = false;
  const release = () => {
    if (!released) {
      released = true;
      active.set(group, Math.max(0, (active.get(group) ?? 1) - 1));
    }
  };
  res.once("finish", release);
  res.once("close", release);
  return true;
}

function admitAccount(req, res, user, operation) {
  if (!user) return true;
  const group = operation.startsWith("page/") ? "content"
    : ["admin/media", "admin/books/pages/add"].includes(operation) ? "upload"
      : req.method === "POST" ? "write" : "read";
  const limit = group === "upload" ? 720 : group === "content" ? 180 : group === "read" ? 240 : user.role === "admin" ? 160 : 60;
  const retry = consume(`user:${user.id}:${group}`, limit, 60_000);
  return retry ? reject(res, retry) : true;
}

module.exports = { admit, admitAccount };
