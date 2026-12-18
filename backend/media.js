const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const sharp = require("sharp");
const { dataDir, mediaDir, mediaIdPattern, syncDirectory } = require("./store");
const { check, readBytes } = require("./http");

const LIMIT = 12 * 1024 * 1024;
const MAX_PIXELS = 20_000_000;
const MAX_DIMENSION = 8192;
const MEDIA_QUOTA = Number(process.env.KP_MAX_MEDIA_BYTES ?? 10 * 1024 ** 3);
const MIN_DISK_FREE = 256 * 1024 ** 2;
const CACHE_LIMIT = 32 * 1024 ** 2;
const CACHE_TTL = 5 * 60_000;
const watermarkFile = path.join(dataDir, "watermark.key");
let watermarkKey;
let mediaBytes;
let uploads = 0;
let rendering = 0;
let cachedBytes = 0;
const renderQueue = [];
const rendered = new Map();
sharp.cache({ memory: 32, files: 0, items: 50 });
sharp.concurrency(2);
const formats = {
  webp: { mime: "image/webp", valid: (data) => data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP" },
  png: { mime: "image/png", valid: (data) => data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) },
  jpg: { mime: "image/jpeg", valid: (data) => data.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex")) },
};

function boundedImage(input) {
  return sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "warning", sequentialRead: true });
}

function verifyDimensions(metadata) {
  check(metadata.width > 0 && metadata.height > 0 && metadata.width <= MAX_DIMENSION &&
    metadata.height <= MAX_DIMENSION && metadata.width * metadata.height <= MAX_PIXELS,
  413, "The image is too large to decode safely.");
  check(!metadata.pages || metadata.pages === 1, 415, "Choose a single-frame image.");
}

function initializeQuota() {
  if (!Number.isSafeInteger(MEDIA_QUOTA) || MEDIA_QUOTA < LIMIT) {
    throw new Error("KP_MAX_MEDIA_BYTES must be a whole byte count of at least 12582912.");
  }
  if (mediaBytes !== undefined) return;
  fs.mkdirSync(mediaDir, { recursive: true, mode: 0o700 });
  mediaBytes = fs.readdirSync(mediaDir).reduce((total, name) => {
    if (!mediaIdPattern.test(name)) return total;
    const stat = fs.lstatSync(path.join(mediaDir, name));
    return total + (stat.isFile() ? stat.size : 0);
  }, 0);
}

function reserveQuota(amount) {
  initializeQuota();
  check(mediaBytes + amount <= MEDIA_QUOTA, 413, "The media library storage quota has been reached.");
  const disk = fs.statfsSync(mediaDir);
  check(disk.bavail * disk.bsize - amount >= MIN_DISK_FREE, 503, "Storage is low. Try again after freeing space.");
  mediaBytes += amount;
}

async function upload(req) {
  check(uploads < 2, 503, "The image processor is busy. Try again shortly.");
  uploads++;
  try {
    const data = await readBytes(req, LIMIT);
    const format = Object.keys(formats).find((extension) => formats[extension].valid(data));
    check(format, 415, "Choose a WebP, PNG, or JPEG image.");
    let canonical;
    try {
      const image = boundedImage(data);
      const metadata = await image.metadata();
      check(metadata.format === (format === "jpg" ? "jpeg" : format), 415, "The image format is invalid.");
      verifyDimensions(metadata);
      canonical = await image.autoOrient().webp({ quality: 88, effort: 3 }).toBuffer();
    } catch (error) {
      check(error?.status, 415, "The image could not be decoded safely.");
      throw error;
    }
    check(canonical.length <= LIMIT, 413, "The encoded image is too large.");
    reserveQuota(canonical.length);
    const storageId = `${crypto.randomUUID()}.webp`;
    const pending = path.join(mediaDir, `.media-${storageId}.tmp`);
    let committed = false;
    try {
      await fs.promises.writeFile(pending, canonical, { flag: "wx", mode: 0o600, flush: true });
      await fs.promises.rename(pending, path.join(mediaDir, storageId));
      committed = true;
      syncDirectory(mediaDir);
    } catch (error) {
      if (!committed) {
        mediaBytes -= canonical.length;
        await fs.promises.rm(pending, { force: true });
      }
      throw error;
    }
    return { storageId };
  } finally { uploads--; }
}

function mediaFile(id) {
  if (typeof id !== "string" || !mediaIdPattern.test(id)) return null;
  const filename = path.join(mediaDir, id);
  const stat = fs.lstatSync(filename, { throwIfNoEntry: false });
  return stat?.isFile() ? { filename, size: stat.size, type: formats[path.extname(id).slice(1)].mime } : null;
}

function requireMedia(id) {
  check(mediaFile(id), 400, "Uploaded image could not be found.");
  return id;
}

function serve(res, id) {
  const file = mediaFile(id);
  check(file, 404, "Image not found.");
  const stream = fs.createReadStream(file.filename, { flags: fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW });
  stream.on("error", () => res.destroy());
  res.once("close", () => stream.destroy());
  res.writeHead(200, {
    "Content-Type": file.type,
    "Content-Length": file.size,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  stream.pipe(res);
}

function getWatermarkKey() {
  if (watermarkKey) return watermarkKey;
  if (!fs.existsSync(watermarkFile)) {
    const key = crypto.randomBytes(32);
    try {
      fs.writeFileSync(watermarkFile, key, { flag: "wx", mode: 0o600, flush: true });
      syncDirectory(dataDir);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
  const fd = fs.openSync(watermarkFile, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size !== 32 || (stat.mode & 0o077) !== 0 ||
      (typeof process.getuid === "function" && stat.uid !== process.getuid())) {
      throw new Error("Invalid private watermark key.");
    }
    watermarkKey = fs.readFileSync(fd);
    return watermarkKey;
  } finally { fs.closeSync(fd); }
}

function watermarkIdentity(viewer) {
  if (!viewer?.id) return "Kp Books Preview";
  const code = crypto.createHmac("sha256", getWatermarkKey()).update(String(viewer.id)).digest("hex").slice(0, 16).toUpperCase();
  return `Kp Books ${code}`;
}

function watermarkOverlay(width, height, label) {
  const size = Math.max(8, Math.min(40, Math.round(width / 48)));
  const spacingX = Math.max(120, size * (label.length * 0.7 + 4));
  const spacingY = Math.max(80, size * 7);
  return Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="wm" width="${spacingX}" height="${spacingY}" patternUnits="userSpaceOnUse" patternTransform="rotate(-31)"><text x="${size * 2}" y="${size * 2}" font-family="sans-serif" font-size="${size}" font-weight="bold" fill="#738494" fill-opacity="0.3" stroke="#ffffff" stroke-opacity="0.18" stroke-width="0.6" paint-order="stroke">${label}</text></pattern></defs><rect width="100%" height="100%" fill="url(#wm)"/></svg>`);
}

async function renderWatermark(file, label) {
  const fd = await fs.promises.open(file.filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  let source;
  try {
    const metadata = await fd.stat();
    check(metadata.isFile() && metadata.size > 0 && metadata.size <= LIMIT, 413, "The page image is too large to process safely.");
    source = await fd.readFile();
  } finally { await fd.close(); }
  const image = boundedImage(source);
  const metadata = await image.metadata();
  verifyDimensions(metadata);
  const rotated = await image.autoOrient().toBuffer({ resolveWithObject: true });
  const overlay = watermarkOverlay(rotated.info.width, rotated.info.height, label);
  return boundedImage(rotated.data).composite([{ input: overlay }]).webp({ quality: 88, effort: 2 }).toBuffer();
}

function forgetCached(key) {
  const entry = rendered.get(key);
  if (entry) cachedBytes -= entry.data.length;
  rendered.delete(key);
}

function rememberedImage(key) {
  const entry = rendered.get(key);
  if (entry && entry.until > Date.now()) {
    rendered.delete(key);
    rendered.set(key, entry);
    return entry.data;
  }
  forgetCached(key);
  return null;
}

function rememberImage(key, data) {
  if (data.length > CACHE_LIMIT) return;
  forgetCached(key);
  while (cachedBytes + data.length > CACHE_LIMIT || rendered.size >= 64) {
    forgetCached(rendered.keys().next().value);
  }
  rendered.set(key, { data, until: Date.now() + CACHE_TTL });
  cachedBytes += data.length;
}

async function renderingSlot(work) {
  check(renderQueue.length < 32, 503, "The reader is busy. Retry in a moment.");
  if (rendering >= 3) await new Promise((resolve) => renderQueue.push(resolve));
  else rendering++;
  try { return await work(); }
  finally {
    const next = renderQueue.shift();
    if (next) next();
    else rendering--;
  }
}

async function servePage(res, id, viewer) {
  const file = mediaFile(id);
  check(file, 404, "Image not found.");
  const label = watermarkIdentity(viewer);
  const key = `${id}:${label}`;
  const data = rememberedImage(key) || await renderingSlot(async () => {
    if (res.destroyed) return null;
    const cached = rememberedImage(key);
    if (cached) return cached;
    const marked = await renderWatermark(file, label);
    rememberImage(key, marked);
    return marked;
  });
  if (!data || res.destroyed) return;
  res.writeHead(200, { "Content-Type": "image/webp", "Content-Length": data.length,
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
  res.end(data);
}

function isPageImage(store, id) {
  return store.books.some((book) => Object.values(book.pageImages ?? {}).includes(id));
}

module.exports = { requireMedia, serve, servePage, upload, isPageImage, watermarkIdentity };
