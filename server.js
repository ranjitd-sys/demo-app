#!/usr/bin/env node
"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const pkg = require("./package.json");

const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT || 3000);
const APP_NAME = process.env.APP_NAME || pkg.name;
const STARTED_AT = Date.now();
const PUBLIC_DIR = path.join(__dirname, "public");
const INDEX_FILE = path.join(PUBLIC_DIR, "index.html");

function sendJson(res, status, body) {
  const payload = JSON.stringify(body, null, 2);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function sendHtml(res, status, body) {
  res.writeHead(status, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "content-length": body.length,
  });
  res.end(body);
}

function appInfo() {
  const mem = process.memoryUsage();
  return {
    name: APP_NAME,
    version: pkg.version,
    pid: process.pid,
    node: process.version,
    platform: `${os.platform()} ${os.release()}`,
    hostname: os.hostname(),
    env: process.env.NODE_ENV || "development",
    uptimeSeconds: Math.round(process.uptime()),
    startedAt: new Date(STARTED_AT).toISOString(),
    memory: {
      rssMb: Number((mem.rss / 1024 / 1024).toFixed(1)),
      heapUsedMb: Number((mem.heapUsed / 1024 / 1024).toFixed(1)),
    },
  };
}

function readIndex() {
  try {
    return fs.readFileSync(INDEX_FILE);
  } catch {
    return null;
  }
}

const server = http.createServer((req, res) => {
  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  } catch {
    return sendJson(res, 400, { error: "bad request" });
  }

  const pathname = url.pathname;

  if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
    const body = readIndex();
    if (!body) {
      return sendJson(res, 500, { error: "public/index.html is missing" });
    }
    return sendHtml(res, 200, body);
  }

  if (req.method === "GET" && (pathname === "/health" || pathname === "/ready")) {
    return sendJson(res, 200, {
      status: "ok",
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  }

  if (req.method === "GET" && pathname === "/api/info") {
    return sendJson(res, 200, appInfo());
  }

  if (req.method === "GET" && pathname === "/api/echo") {
    return sendJson(res, 200, {
      method: req.method,
      path: pathname,
      query: Object.fromEntries(url.searchParams),
      headers: {
        host: req.headers.host || null,
        "user-agent": req.headers["user-agent"] || null,
      },
    });
  }

  if (req.method === "GET" && pathname === "/api/work") {
    const requested = Number(url.searchParams.get("ms") || 50);
    const ms = Math.min(Math.max(Number.isFinite(requested) ? requested : 50, 1), 1000);
    const end = Date.now() + ms;
    while (Date.now() < end) {
      // Simulated CPU work for load-testing demos.
    }
    return sendJson(res, 200, { workedMs: ms });
  }

  return sendJson(res, 404, { error: "not found", path: pathname });
});

server.on("clientError", (err, socket) => {
  if (socket.writable) {
    socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
  }
});

server.on("error", (err) => {
  console.error(`[${new Date().toISOString()}] server error: ${err.message}`);
  process.exitCode = 1;
});

server.listen(PORT, HOST, () => {
  console.log(
    `[${new Date().toISOString()}] ${APP_NAME} v${pkg.version} listening on http://${HOST}:${PORT}`,
  );
});

let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[${new Date().toISOString()}] ${signal} received, shutting down`);
  const forceExit = setTimeout(() => process.exit(1), 10000);
  forceExit.unref();
  server.close(() => {
    console.log(`[${new Date().toISOString()}] server closed`);
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
