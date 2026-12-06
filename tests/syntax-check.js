"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const failures = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile() && full.endsWith(".js")) {
      const result = spawnSync(process.execPath, ["--check", full], { encoding: "utf8" });
      if (result.status !== 0) failures.push(path.relative(root, full) + "\n" + (result.stderr || result.stdout));
      else console.log("PASS JS", path.relative(root, full));
    }
  }
}
walk(path.join(root, "api"));

const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scripts = [...html.matchAll(/<script(?:[^>]*)>([\s\S]*?)<\/script>/gi)];
if (!scripts.length) failures.push("index.html has no inline scripts");
for (let i = 0; i < scripts.length; i++) {
  try {
    new vm.Script(scripts[i][1], { filename: "index.html:inline-script-" + i });
    console.log("PASS inline script", i);
  } catch (error) {
    failures.push("index.html inline script " + i + ": " + error.message);
  }
}
if (failures.length) {
  console.error("\nFAILED " + failures.length + " syntax check(s)\n" + failures.join("\n\n"));
  process.exit(1);
}
console.log("\nAll JavaScript syntax checks passed.");
