#!/usr/bin/env bash
set -euo pipefail

APP_USER="ec2-user"
APP_DIR="/opt/orbitx-demo-app"
PM2_HOME_DIR="/home/$APP_USER/.pm2"
PM2_BIN="$(command -v pm2)"

cd "$APP_DIR"

bash "$APP_DIR/deploy/load-env.sh"

runuser -u "$APP_USER" -- env \
  HOME="/home/$APP_USER" \
  PM2_HOME="$PM2_HOME_DIR" \
  "$PM2_BIN" startOrReload ecosystem.config.cjs --update-env

runuser -u "$APP_USER" -- env \
  HOME="/home/$APP_USER" \
  PM2_HOME="$PM2_HOME_DIR" \
  "$PM2_BIN" save

echo "PM2 process list saved"
