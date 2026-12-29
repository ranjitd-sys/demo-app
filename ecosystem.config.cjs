const fs = require("node:fs");
const path = require("node:path");

// Populated by deploy/load-env.sh from Secrets Manager (orbitx/demo/app).
function loadSecretEnv() {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(__dirname, ".env.json"), "utf8"),
    );
    const env = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (value === undefined || value === null) continue;
      env[key] = typeof value === "string" ? value : JSON.stringify(value);
    }
    return env;
  } catch {
    return {};
  }
}

module.exports = {
  apps: [
    {
      name: "orbitx-demo-app",
      script: path.join(__dirname, "server.js"),
      cwd: __dirname,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "200M",
      kill_timeout: 10000,
      time: true,
      env: {
        NODE_ENV: "production",
        HOST: "0.0.0.0",
        PORT: 3000,
        ...loadSecretEnv(),
      },
      error_file: path.join(__dirname, "logs", "error.log"),
      out_file: path.join(__dirname, "logs", "out.log"),
      merge_logs: true,
    },
  ],
};
