const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

function run(args) {
  const result = spawnSync(process.execPath, [path.join(__dirname, "backup.js"), ...args], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || "Backup command failed.");
  process.stdout.write(result.stdout);
  return result.stdout;
}

let scratch;
try {
  if (!process.env.KP_BACKUP_DIR) throw new Error("Set KP_BACKUP_DIR to the private backup directory.");
  const output = run(["create", process.env.KP_BACKUP_DIR]);
  const filename = output.match(/^Encrypted backup complete: (.+\.kpb) \(\d+ files verified\)$/m)?.[1];
  if (!filename) throw new Error("Could not locate the completed backup.");
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), "kp-books-recovery-test-"));
  run(["restore", filename, path.join(scratch, "restored")]);
  console.log("Backup creation and disposable recovery test passed.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
}
