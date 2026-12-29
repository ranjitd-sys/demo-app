#!/usr/bin/env bash
set -euo pipefail

APP_USER="ec2-user"
APP_NAME="orbitx-demo-app"
PM2_HOME_DIR="/home/$APP_USER/.pm2"

if ! command -v pm2 >/dev/null 2>&1; then
  echo "PM2 is not installed; nothing to stop"
  exit 0
fi

PM2_BIN="$(command -v pm2)"
PID_FILE="$PM2_HOME_DIR/pm2.pid"

# Do not start a PM2 daemon just to stop an app that was never started.
if [[ ! -f "$PID_FILE" ]] || ! kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  echo "PM2 daemon is not running; nothing to stop"
  exit 0
fi

runuser -u "$APP_USER" -- env \
  HOME="/home/$APP_USER" \
  PM2_HOME="$PM2_HOME_DIR" \
  "$PM2_BIN" delete "$APP_NAME" 2>/dev/null || true

runuser -u "$APP_USER" -- env \
  HOME="/home/$APP_USER" \
  PM2_HOME="$PM2_HOME_DIR" \
  "$PM2_BIN" save >/dev/null

echo "Stopped $APP_NAME (if it was running)"
