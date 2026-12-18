const { publicHosting, requestOrigin } = require("./security");

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function check(condition, status, message) {
  if (!condition) throw new HttpError(status, message);
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  }).end(JSON.stringify(data));
}

async function readBytes(req, limit) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > limit) {
      req.resume();
      throw new HttpError(413, "The upload is too large.");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

function parseObject(text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new HttpError(400, "Invalid JSON request.");
  }
  check(value && typeof value === "object" && !Array.isArray(value), 400, "Expected a JSON object.");
  return value;
}

function checkOrigin(req) {
  if (publicHosting || req.headers.origin) {
    const allowedOrigin = requestOrigin(req);
    check(req.headers.origin === allowedOrigin, 403, "Cross-origin requests are not allowed.");
  }
}

function cookieAttributes(req) {
  const secure = req.socket.encrypted || publicHosting;
  return `HttpOnly; SameSite=Lax; Path=/${secure ? "; Secure" : ""}`;
}

module.exports = { HttpError, check, sendJson, readBytes, parseObject, checkOrigin, cookieAttributes };
