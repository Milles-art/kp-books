#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { preparePassword } = require("./passwords");
const { readPrivateConfig, PERMISSIONS, encodeBase32 } = require("./admin-config");

async function run() {
  const [filename, username, roles] = process.argv.slice(2);
  if (!filename || !path.isAbsolute(filename) || !/^[a-zA-Z0-9_.-]{3,64}$/.test(username ?? "")) {
    throw new Error("Usage: node backend/enroll-admin.js /private/admins.json username [catalog,finance,readers,settings]");
  }
  const permissions = roles ? [...new Set(roles.split(","))] : PERMISSIONS;
  if (!permissions.length || permissions.some(permission => !PERMISSIONS.includes(permission))) throw new Error("Invalid administrator permissions.");
  const directory = path.dirname(filename);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const dirStat = fs.statSync(directory);
  if ((dirStat.mode & 0o077) !== 0 || (typeof process.getuid === "function" && dirStat.uid !== process.getuid())) throw new Error("Use a dedicated private administrator configuration directory (0700). ");
  const data = fs.existsSync(filename) ? readPrivateConfig(filename) : { version: 1, admins: [] };
  if (data.admins.some(admin => admin.username.toLowerCase() === username.toLowerCase())) throw new Error("This administrator already exists.");
  const password = crypto.randomBytes(24).toString("base64url");
  const totpSecret = encodeBase32(crypto.randomBytes(20));
  const credential = await preparePassword(password);
  const admin = { id: crypto.randomUUID(), username, credential, totpSecret, permissions };
  const enrollment = path.join(directory, `${username}.${admin.id}.enrollment.json`);
  const provisioningUri = `otpauth://totp/${encodeURIComponent(`KP Books:${username}`)}?secret=${totpSecret}&issuer=KP%20Books&algorithm=SHA1&digits=6&period=30`;
  const pending = path.join(directory, `.admin-config-${crypto.randomUUID()}.tmp`);
  fs.writeFileSync(enrollment, JSON.stringify({ username, password, authenticatorSecret: totpSecret, provisioningUri }, null, 2) + "\n", { mode: 0o600, flag: "wx", flush: true });
  try {
    fs.writeFileSync(pending, JSON.stringify({ version: 1, admins: [...data.admins, admin] }, null, 2) + "\n", { mode: 0o600, flag: "wx", flush: true });
    if (fs.existsSync(filename) && JSON.stringify(readPrivateConfig(filename)) !== JSON.stringify(data)) throw new Error("Administrator configuration changed. Run enrollment again.");
    if (!fs.existsSync(filename) && data.admins.length) throw new Error("Administrator configuration changed. Run enrollment again.");
    fs.renameSync(pending, filename);
  } catch (error) {
    fs.rmSync(pending, { force: true });
    fs.rmSync(enrollment, { force: true });
    throw error;
  }
  console.log(`Enrollment file created privately at ${enrollment}. Configure an authenticator using its provisioning URI or secret, store the generated password securely, then remove the enrollment file when finished.`);
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
