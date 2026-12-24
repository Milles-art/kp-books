#!/usr/bin/env node
// Kp Books server: static frontend + locally implemented backend routes.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { publicHosting, validateHostingSecurity, validateRequest } = require("./backend/security");
const { assertPersistentStorage, assertPrivatePaths } = require("./backend/store");
const { admit } = require("./backend/request-limits");

const PORT = Number(process.env.PORT ?? 4175);
const FRONTEND = path.join(__dirname, "frontend", "dist");
const FRONTEND_INDEX = path.join(FRONTEND, "index.html");
const publicRoot = fs.existsSync(FRONTEND) ? fs.realpathSync(FRONTEND) : null;

const [nodeMajor, nodeMinor, nodePatch] = process.versions.node.split(".").map(Number);
const minimum = { 22: [24, 0], 24: [24, 0], 26: [15, 1] }[nodeMajor];
if (!minimum || nodeMinor < minimum[0] || (nodeMinor === minimum[0] && nodePatch < minimum[1])) {
  throw new Error("Kp Books requires the patched Node.js 22.24.0 or a newer supported release.");
}
if (!process.env.KP_BOOKS_DATA_DIR) throw new Error("Set KP_BOOKS_DATA_DIR or use sh backend/local.sh for the private local data directory.");

validateHostingSecurity();
assertPrivatePaths(FRONTEND);
if (publicHosting) {
  assertPersistentStorage(FRONTEND);
  if (!fs.existsSync(FRONTEND_INDEX)) throw new Error("Build the frontend before public hosting.");
}
const api = require("./backend/api");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".wasm": "application/wasm",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

const CSP = [
  "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "font-src 'self'", "connect-src 'self'",
  "worker-src 'self' blob:", "object-src 'none'", "base-uri 'self'",
  "frame-ancestors 'none'", "form-action 'self'",
].join("; ");

const server = http.createServer({ requestTimeout: 120_000, headersTimeout: 15_000, keepAliveTimeout: 5000 }, (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), fullscreen=(self)");
  if (publicHosting) res.setHeader("Strict-Transport-Security", "max-age=31536000");
  let url;
  try {
    validateRequest(req);
    url = new URL(req.url, "http://localhost");
  } catch (error) {
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500 ? error.status : 400;
    res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }).end("Request rejected");
    return;
  }

  const urlPath = url.pathname;
  if (!admit(req, res, urlPath)) return;
  if (urlPath.startsWith("/api/")) {
    void api.handle(req, res, url);
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" }).end("Method not allowed");
    return;
  }

  if (!publicHosting && process.env.KP_LOCAL_SSO_DIR) {
    const adminPage = /^\/admin(?:\/|$)/.test(urlPath);
    const requestedPage = url.searchParams.get("returnTo");
    const adminSignIn = urlPath === "/auth/sign-in"
      && (url.searchParams.get("admin") === "true" || /^\/admin(?:\/|$)/.test(requestedPage ?? ""))
      && url.searchParams.get("standalone") !== "1";
    if (adminPage || adminSignIn) {
      const { hasAdminSession } = require("./backend/accounts");
      const { ORIGIN, localAdminReturn } = require("../KP Control/local-sso/redeem.cjs");
      const isAdmin = hasAdminSession(req);
      if (!isAdmin || adminSignIn) {
        const returnTo = localAdminReturn(adminSignIn ? requestedPage : urlPath + url.search);
        const location = isAdmin ? returnTo
          : ORIGIN + "/auth/open-admin/kp-books?" + new URLSearchParams({ returnTo });
        return res.writeHead(303, { Location: location, "Cache-Control": "no-store" }).end();
      }
    }
  }

  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    decoded = urlPath;
  }
  if (decoded.includes("\0") || decoded.includes("\\")) {
    res.writeHead(400).end("Bad request");
    return;
  }
  const safe = path.posix.normalize(`/${decoded}`);
  if (safe.split("/").some((part) => part.startsWith("."))) {
    res.writeHead(404).end("Not found");
    return;
  }

  const serve = (p, missingStatus = 404, missingMessage = "Not found") => {
    fs.realpath(p, (realError, realFile) => {
      if (realError || !publicRoot || !realFile.startsWith(publicRoot + path.sep)) {
        res.writeHead(missingStatus, { "Content-Type": "text/plain" }).end(missingMessage);
        return;
      }
      fs.stat(realFile, (err, stat) => {
        const ext = path.extname(realFile).toLowerCase();
        const type = MIME[ext];
        if (err || !stat.isFile() || !type || ext === ".json") {
          res.writeHead(missingStatus, { "Content-Type": "text/plain" }).end(missingMessage);
          return;
        }
        res.writeHead(200, {
          "Content-Type": type,
          "Cache-Control": ext === ".html" ? "no-store" : "no-cache",
        });
        if (req.method === "HEAD") {
          res.end();
          return;
        }
        const stream = fs.createReadStream(realFile);
        stream.on("error", () => res.destroy());
        res.once("close", () => stream.destroy());
        stream.pipe(res);
      });
    });
  };

  if (!path.extname(safe) && !safe.startsWith("/_") && !safe.startsWith("/api/")) {
    serve(FRONTEND_INDEX, 503, "Build the Kp Books frontend with npm run build --prefix frontend.");
    return;
  }

  serve(path.join(FRONTEND, safe));
});

server.maxConnections = 256;
server.maxRequestsPerSocket = 1000;

server.listen(PORT, process.env.HOST || "127.0.0.1", () => {
  console.log(`Kp Books running at http://localhost:${server.address().port}`);
  if (!fs.existsSync(FRONTEND_INDEX)) {
    console.log("Build the frontend with npm run build --prefix frontend.");
  }
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => server.closeAllConnections(), 10_000).unref();
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
