const fs = require("node:fs");
const path = require("node:path");
const { assertOutsidePublic } = require("./store");

try {
  const directory = process.argv[2];
  if (!directory || !path.isAbsolute(directory)) throw new Error("Usage: node backend/init-data.js /absolute/new-data-directory");
  assertOutsidePublic(directory);
  fs.mkdirSync(directory, { mode: 0o700 });
  fs.mkdirSync(path.join(directory, "media"), { mode: 0o700 });
  fs.writeFileSync(path.join(directory, "admin.json"), fs.readFileSync(path.join(__dirname, "data/seed.json")), {
    mode: 0o600, flag: "wx", flush: true,
  });
  console.log(`A new empty catalog is ready at ${directory}.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
