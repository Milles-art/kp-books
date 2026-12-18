const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { publicHosting } = require("./security");
const { dataDir, writeJsonAtomic, assertOutsidePublic } = require("./store");

const emailPattern = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
const from = process.env.KP_MAIL_FROM;
const executable = process.env.KP_MAIL_SENDMAIL;
const localOutbox = !publicHosting && process.env.KP_LOCAL_MAIL_OUTBOX === "1";
let queued = 0;

function validEmail(value) {
  return typeof value === "string" && value.length <= 254 && emailPattern.test(value);
}

function validateMailConfiguration() {
  if (localOutbox) return;
  if (!validEmail(from) || !executable || !path.isAbsolute(executable)) throw new Error("Configure KP_MAIL_FROM and the absolute KP_MAIL_SENDMAIL path for email verification and recovery.");
  const registered = fs.realpathSync(executable);
  if (!fs.statSync(registered).isFile() || (fs.statSync(registered).mode & 0o022) !== 0) throw new Error("KP_MAIL_SENDMAIL must refer to a trusted, non-writable mail program.");
  fs.accessSync(registered, fs.constants.X_OK);
}

function sendMail(to, subject, body) {
  if (!validEmail(to) || /[\r\n]/.test(subject)) throw new Error("Invalid email destination.");
  validateMailConfiguration();
  if (localOutbox) {
    const outbox = path.join(dataDir, "mail-outbox");
    assertOutsidePublic(outbox);
    fs.mkdirSync(outbox, { mode: 0o700, recursive: true });
    const stat = fs.lstatSync(outbox);
    if (!stat.isDirectory() || (stat.mode & 0o077) !== 0 || (typeof process.getuid === "function" && stat.uid !== process.getuid())) throw new Error("Local outbox must be private.");
    writeJsonAtomic(path.join(outbox, `${crypto.randomUUID()}.json`), { to, subject, body, at: new Date().toISOString() });
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const process = spawn(executable, ["-t", "-i"], { stdio: ["pipe", "ignore", "ignore"], shell: false });
    const timeout = setTimeout(() => { process.kill("SIGKILL"); reject(new Error("Email delivery timed out.")); }, 15_000);
    process.once("error", error => { clearTimeout(timeout); reject(error); });
    process.once("close", code => { clearTimeout(timeout); if (code === 0) resolve(); else reject(new Error("Email delivery failed.")); });
    process.stdin.once("error", () => {});
    process.stdin.end(`From: ${from}\r\nTo: ${to}\r\nSubject: ${subject}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${body}\r\n`);
  });
}

function enqueueMail(to, subject, body, onFailure) {
  if (queued >= 16) { onFailure(); return; }
  queued++;
  setImmediate(async () => {
    try { await sendMail(to, subject, body); }
    catch { onFailure(); }
    finally { queued--; }
  });
}

module.exports = { validateMailConfiguration, enqueueMail, validEmail };
