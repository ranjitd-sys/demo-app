#!/usr/bin/env bash
set -euo pipefail

APP_USER="ec2-user"
APP_DIR="/opt/orbitx-demo-app"

if ! command -v node >/dev/null 2>&1; then
  dnf install -y nodejs npm
fi

if ! command -v pm2 >/dev/null 2>&1; then
  npm install -g pm2
fi

install -d -o "$APP_USER" -g "$APP_USER" "$APP_DIR" "$APP_DIR/logs"
echo "Node: $(node --version)"
echo "PM2:  $(pm2 --version)"
