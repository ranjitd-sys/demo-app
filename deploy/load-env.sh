#!/usr/bin/env bash
set -euo pipefail

APP_USER="ec2-user"
APP_DIR="/opt/orbitx-demo-app"
SECRET_ID="${APP_SECRET_ID:-orbitx/demo/app}"
REGION="${AWS_REGION:-ap-southeast-2}"

# Amazon Linux 2023 ships AWS CLI v2 as awscli-2; install only if missing.
command -v aws >/dev/null 2>&1 || dnf install -y awscli-2
command -v node >/dev/null 2>&1 || {
  echo "node is required before loading env" >&2
  exit 1
}

cd "$APP_DIR"

# Runs on the EC2 instance with the EC2InstanceRole instance profile.
# The secret value flows through the pipe only; it is never echoed or logged.
aws secretsmanager get-secret-value \
  --secret-id "$SECRET_ID" \
  --region "$REGION" \
  --query SecretString \
  --output text \
| node "$APP_DIR/scripts/load-secret-env.js" "$APP_DIR/.env.json"

chown "$APP_USER:$APP_USER" "$APP_DIR/.env.json"
chmod 600 "$APP_DIR/.env.json"
echo "Environment secret $SECRET_ID loaded"
