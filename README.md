# OrbitX demo Node app

A zero-dependency Node.js app for the OrbitX QA tunnel / CI-CD demo. It serves a
small landing page, a health endpoint for load balancers and CodeDeploy, runtime
metadata for debugging, and a CPU-work endpoint for load tests. A separate
zero-dependency load generator is included.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/` | Landing page with live status |
| `GET` | `/health` | Liveness/readiness check (`200` with JSON) |
| `GET` | `/ready` | Alias for `/health` |
| `GET` | `/api/info` | Version, PID, Node version, uptime, RSS |
| `GET` | `/api/echo` | Echoes query string and selected headers |
| `GET` | `/api/work?ms=50` | Burns CPU for 1–1000 ms (demo only) |

Load generator configuration: `TARGET_URL` (default `/health`), `CONCURRENCY`,
`DURATION_SECONDS` (`0` = until stopped), `TIMEOUT_MS`, `METHOD`.

## Run locally

```bash
cd demo-app
npm start
```

Open <http://127.0.0.1:3000>. Configuration:

| Variable | Default | Meaning |
|---|---|---|
| `HOST` | `0.0.0.0` | Listen address |
| `PORT` | `3000` | Listen port |
| `APP_NAME` | `orbitx-demo-app` | Name shown in `/api/info` |
| `NODE_ENV` | `development` | Environment label |

## Run with PM2

```bash
cd demo-app

# Install PM2 once (nvm users do not need sudo)
npm install -g pm2

# Start using the ecosystem file
pm2 start ecosystem.config.cjs

# Check it
pm2 status
pm2 logs orbitx-demo-app --lines 50
curl -s http://127.0.0.1:3000/health | jq

# Restart / stop / remove
pm2 restart orbitx-demo-app
pm2 stop orbitx-demo-app
pm2 delete orbitx-demo-app
```

The ecosystem file sets:

- `max_memory_restart: "200M"` so PM2 recycles the app before it grows too large.
- `kill_timeout: 10000` so the server's `SIGTERM` handler can close cleanly.
- Logs in `demo-app/logs/out.log` and `demo-app/logs/error.log`.
- `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT=3000`.

To keep the app running after a reboot, run `pm2 save` and follow the existing
`pm2-ubuntu` systemd setup in the repo root (`main.sh`, `pm2.md`). On a server
managed by systemd, restart PM2 with `sudo systemctl restart pm2-ubuntu`, not
with `pm2 kill`.

## Load test

The load generator uses Node's built-in `http`/`https` modules, keeps
connections alive, and reports requests per second, latency percentiles, and
status codes.

```bash
cd demo-app

# 10 concurrent clients for 15 seconds against /health
TARGET_URL=http://127.0.0.1:3000/health \
CONCURRENCY=10 \
DURATION_SECONDS=15 \
npm run load
```

Set `DURATION_SECONDS=0` to run until stopped (`SIGINT`/`SIGTERM`). Run it under
PM2 as a separate process:

```bash
cd demo-app

# Finite run (60 seconds), then exits
TARGET_URL=http://127.0.0.1:3000/api/work?ms=25 \
CONCURRENCY=20 \
DURATION_SECONDS=60 \
pm2 start scripts/loadtest.js --name orbitx-demo-load --no-autorestart

# Continuous run until you stop/delete it
TARGET_URL=http://127.0.0.1:3000/health \
CONCURRENCY=5 \
DURATION_SECONDS=0 \
pm2 start scripts/loadtest.js --name orbitx-demo-load

pm2 logs orbitx-demo-load --lines 50
pm2 stop orbitx-demo-load
pm2 delete orbitx-demo-load
```

`/api/work` is deliberately capped at 1000 ms. Do not expose it publicly without
a rate limit or authentication; it exists to make load visible in a demo.

## CI/CD deployment

`buildspec.yml` and `appspec.yml` are included so this folder can be used as the
root of the GitHub repository the pipeline reads. CodeBuild runs `npm run check`
and publishes the app files; CodeDeploy copies them to
`/opt/orbitx-demo-app` on the `Name=orbitx-qa` instance and uses PM2 hooks:

| Hook | Script | What it does |
|---|---|---|
| `ApplicationStop` | `deploy/stop.sh` | Deletes the PM2 app if it exists |
| `BeforeInstall` | `deploy/before_install.sh` | Installs Node/PM2 if missing, creates the app dir |
| `AfterInstall` | `deploy/after_install.sh` | Installs production deps, fixes ownership |
| `ApplicationStart` | `deploy/start.sh` | Loads `orbitx/demo/app` from Secrets Manager into `.env.json`, then `pm2 startOrReload` and `pm2 save` |
| `ValidateService` | `deploy/validate.sh` | Verifies `APP_SECRET` was loaded (keys only), then polls `/health` for 20 seconds |

The scripts assume Amazon Linux 2023 and the `ec2-user` account, matching the
`orbitx-qa` instance in the IaC stack. If the app runs on a different user or
path, update `APP_USER`/`APP_DIR` in the scripts and `destination` in
`appspec.yml`.

> The pipeline source is configured in `deepecom-cicd-setup/infra/.env`
> (`GITHUB_REPO`). Copy this folder's contents to that repository's root (or
> point the pipeline at this folder) before running **Release change**.

## Runtime secrets from Secrets Manager

`ApplicationStart` runs `deploy/load-env.sh` before starting PM2. On the EC2
instance the AWS CLI uses the attached `EC2InstanceRole` instance profile to
call `secretsmanager:GetSecretValue` for `orbitx/demo/app` in
`ap-southeast-2` (no keys or secret values in the artifact or user data).

The secret can be a JSON env map (for example `{"APP_SECRET":"...",
"API_BASE_URL":"...","FEATURE_X":"false"}`) or a legacy plain string, which
is treated as `APP_SECRET`. `scripts/load-secret-env.js` normalises the value
into `/opt/orbitx-demo-app/.env.json` (`ec2-user:ec2-user`, mode `600`), and
`ecosystem.config.cjs` merges those keys into the PM2 process environment.

- Update the secret value and run the pipeline again (no rebuild required) to
  pick up new values; `load-env.sh` rewrites `.env.json` on every deployment.
- Override the secret name or region with `APP_SECRET_ID` / `AWS_REGION` if
  needed; defaults are `orbitx/demo/app` and `ap-southeast-2`.
- Values are never printed by the hooks; `validate.sh` only checks that
  `APP_SECRET` exists and lists key names.

## Files

| File | Purpose |
|---|---|
| `server.js` | HTTP server and routes |
| `public/index.html` | Landing page |
| `scripts/loadtest.js` | HTTP load generator |
| `scripts/load-secret-env.js` | Normalises the Secrets Manager value into `.env.json` |
| `ecosystem.config.cjs` | PM2 app definition (merges `.env.json`) |
| `buildspec.yml` | CodeBuild build and artifact definition |
| `appspec.yml` | CodeDeploy file mapping and lifecycle hooks |
| `deploy/*.sh` | CodeDeploy hooks that install, load env, and run PM2 |
