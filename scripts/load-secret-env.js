#!/usr/bin/env node
"use strict";

// Reads the SecretString from stdin (as returned by:
//   aws secretsmanager get-secret-value ... --query SecretString --output text)
// and writes a normalised JSON env map to the requested file with mode 600.
// Secret values are never written to stdout/stderr.

const fs = require("node:fs");
const path = require("node:path");

const outFile = process.argv[2];
if (!outFile) {
  console.error("usage: load-secret-env.js <out-file>");
  process.exit(2);
}

let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  raw += chunk;
});
process.stdin.on("end", () => {
  let parsed;
  try {
    const value = JSON.parse(raw);
    parsed =
      value && typeof value === "object" && !Array.isArray(value)
        ? value
        : { APP_SECRET: String(value) };
  } catch {
    // Legacy secret format: a single plain-string APP_SECRET value.
    parsed = { APP_SECRET: raw.trim() };
  }

  const env = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if (value === undefined || value === null) continue;
    env[key] = typeof value === "string" ? value : JSON.stringify(value);
  }

  const tmp = path.join(
    path.dirname(outFile),
    `.${path.basename(outFile)}.${process.pid}.tmp`,
  );
  fs.writeFileSync(tmp, JSON.stringify(env, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, outFile);
  console.log(
    `Loaded ${Object.keys(env).length} env variable(s) into ${path.basename(outFile)}`,
  );
});
