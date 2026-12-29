#!/usr/bin/env node
"use strict";

const http = require("node:http");
const https = require("node:https");
const { URL } = require("node:url");

function intEnv(name, fallback, min, max) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(Math.max(value, min), max);
}

const TARGET_URL = process.env.TARGET_URL || "http://127.0.0.1:3000/health";
const CONCURRENCY = intEnv("CONCURRENCY", 10, 1, 1000);
// 0 means run until SIGINT/SIGTERM, which is useful when PM2 supervises it.
const DURATION_SECONDS = intEnv("DURATION_SECONDS", 30, 0, 86400);
const TIMEOUT_MS = intEnv("TIMEOUT_MS", 5000, 100, 120000);
const METHOD = (process.env.METHOD || "GET").toUpperCase();

let target;
try {
  target = new URL(TARGET_URL);
} catch {
  console.error(`loadtest: invalid TARGET_URL: ${TARGET_URL}`);
  process.exit(1);
}

if (target.protocol !== "http:" && target.protocol !== "https:") {
  console.error(`loadtest: TARGET_URL must be http or https, got ${target.protocol}`);
  process.exit(1);
}

const client = target.protocol === "https:" ? https : http;
const agent = new client.Agent({ keepAlive: true, maxSockets: CONCURRENCY });

const startedAt = Date.now();
const endAt = DURATION_SECONDS === 0 ? Infinity : startedAt + DURATION_SECONDS * 1000;
const latencies = [];
const statusCounts = new Map();

let sent = 0;
let ok = 0;
let failed = 0;
let bytes = 0;
let stopped = false;

function requestOnce() {
  return new Promise((resolve) => {
    const t0 = process.hrtime.bigint();
    let settled = false;

    const finish = (success, status, size) => {
      if (settled) return;
      settled = true;
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      latencies.push(ms);
      sent += 1;
      bytes += size || 0;
      if (status !== null && status !== undefined) {
        const key = String(status);
        statusCounts.set(key, (statusCounts.get(key) || 0) + 1);
      }
      if (success) ok += 1;
      else failed += 1;
      resolve();
    };

    const req = client.request(
      target,
      { method: METHOD, agent, timeout: TIMEOUT_MS },
      (res) => {
        let size = 0;
        res.on("data", (chunk) => {
          size += chunk.length;
        });
        res.on("end", () => {
          finish(res.statusCode >= 200 && res.statusCode < 400, res.statusCode, size);
        });
        res.on("error", () => finish(false, res.statusCode, size));
      },
    );

    req.on("timeout", () => {
      req.destroy(new Error("timeout"));
    });
    req.on("error", () => finish(false, null, 0));
    req.end();
  });
}

async function worker() {
  while (!stopped && Date.now() < endAt) {
    await requestOnce();
  }
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[index];
}

async function main() {
  const durationLabel = DURATION_SECONDS === 0 ? "until stopped" : `${DURATION_SECONDS}s`;
  console.log(
    `loadtest: ${METHOD} ${target.href} for ${durationLabel} at concurrency ${CONCURRENCY}`,
  );

  const workers = Array.from({ length: CONCURRENCY }, () => worker());
  let timer = null;
  if (DURATION_SECONDS > 0) {
    timer = setInterval(() => {
      if (Date.now() >= endAt) stopped = true;
    }, 100);
  }

  await Promise.all(workers);
  if (timer) clearInterval(timer);
  agent.destroy();

  const elapsed = (Date.now() - startedAt) / 1000;
  latencies.sort((a, b) => a - b);

  const summary = {
    target: target.href,
    method: METHOD,
    concurrency: CONCURRENCY,
    elapsedSeconds: Number(elapsed.toFixed(2)),
    requests: sent,
    ok,
    failed,
    requestsPerSecond: Number((sent / elapsed).toFixed(2)),
    bytes,
    latencyMs: {
      min: Number((latencies[0] || 0).toFixed(2)),
      p50: Number(percentile(latencies, 50).toFixed(2)),
      p95: Number(percentile(latencies, 95).toFixed(2)),
      p99: Number(percentile(latencies, 99).toFixed(2)),
      max: Number((latencies[latencies.length - 1] || 0).toFixed(2)),
    },
    statusCodes: Object.fromEntries([...statusCounts.entries()].sort()),
  };

  console.log(JSON.stringify(summary, null, 2));
  if (sent === 0 || failed === sent) process.exitCode = 1;
}

process.on("SIGINT", () => {
  stopped = true;
  console.log("loadtest: stopping...");
});
process.on("SIGTERM", () => {
  stopped = true;
});

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
