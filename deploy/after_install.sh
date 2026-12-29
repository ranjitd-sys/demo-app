#!/usr/bin/env bash
set -euo pipefail

APP_USER="ec2-user"
APP_DIR="/opt/orbitx-demo-app"

cd "$APP_DIR"

if [[ -f package.json ]]; then
  npm install --omit=dev --no-audit --no-fund
fi

install -d -o "$APP_USER" -g "$APP_USER" "$APP_DIR/logs"
chown -R "$APP_USER:$APP_USER" "$APP_DIR"
chmod +x "$APP_DIR"/deploy/*.sh

echo "Installed app files in $APP_DIR"
