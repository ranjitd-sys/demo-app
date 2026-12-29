#!/usr/bin/env bash
set -euo pipefail

APP_USER="ec2-user"
ENV_FILE="/opt/orbitx-demo-app/.env.json"
URL="http://127.0.0.1:3000/health"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Secret env file is missing: $ENV_FILE" >&2
  exit 1
fi

runuser -u "$APP_USER" -- node -e '
const fs = require("node:fs");
const env = JSON.parse(fs.readFileSync("/opt/orbitx-demo-app/.env.json", "utf8"));
if (!env.APP_SECRET) {
  console.error("APP_SECRET was not loaded from Secrets Manager");
  process.exit(1);
}
console.log("Secret env loaded; keys: " + Object.keys(env).join(", "));
'

for _ in $(seq 1 20); do
  if curl -fsS "$URL" >/dev/null 2>&1; then
    echo "Health check passed: $URL"
    exit 0
  fi
  sleep 1
done

echo "Health check failed after 20 attempts: $URL" >&2
curl -fsS "$URL" || true
exit 1
