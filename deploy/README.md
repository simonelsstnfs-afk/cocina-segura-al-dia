# Deploy (Hostinger VPS Infrastructure)

## Overview
Self-hosted Hostinger VPS deployment manifests, reverse-proxy templates, environment configuration, and automated PostgreSQL + uploads backup automation for Cocina Segura al Día (`https://cocina.srv1711200.hstgr.cloud`).

## Interface
- `[backup-postgres.sh:BACKUP_DIR,POSTGRES_DB,POSTGRES_USER,POSTGRES_HOST,POSTGRES_PORT]` — Bash backup script with 30-day retention (`/var/backups/cocina-appcc`).
- `[docker-compose.vps.yml:services.postgres]` — Isolated `postgres:16-alpine` service (`cocina-appcc-db`) on private bridge network `cocina_appcc_net` (`TZ=Atlantic/Canary`, `mem_limit: 256m`).
- `[docker-compose.vps.yml:services.cocina-appcc]` — Standalone Nitro/Node service (`cocina-appcc-web`) pulling `ghcr.io/simonelsstnfs-afk/cocina-segura-al-dia:latest`, mounting `appcc_uploads:/app/uploads`, and exposing HTTPS routing to Traefik via `traefik.*` labels (`cocina.srv1711200.hstgr.cloud`, `websecure`, `certresolver=letsencrypt`, `mem_limit: 384m`).
- `[docker-compose.vps.yml:services.backup]` — Daily `crond` sidecar (`cocina-appcc-backup`, `mem_limit: 64m`) running `/tmp/backup.sh` at `03:30 Atlantic/Canary` to dump PostgreSQL + `/uploads` tarballs into `appcc_backups` with 30-day pruning.
- `[.env.vps.example]` — Environment template defining `APP_HOST`, `APP_PUBLIC_URL`, `TZ`, `POSTGRES_*`, `SESSION_SECRET`, `UPLOADS_DIR`, and `VAPID_*`.
- `[VPS_ARCHITECTURE.md]` — Deployment topology specification and backup overview.
- [Postgres VPS Bootstrap & Standalone Schema](./postgres/README.md) — PostgreSQL initialization (`00_init_vps_db.sql`) and standalone schema (`01_standalone_schema_draft.sql`).

## Invariants
- `[docker-compose.vps.yml]` — Zero host ports exposed; Traefik routes external HTTPS directly over `cocina_appcc_net` without touching other VPS projects.
- `[docker-compose.vps.yml:services.cocina-appcc]` — Forces `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT=3000`, `TZ=Atlantic/Canary`, `UPLOADS_DIR=/app/uploads`.
- `[.env.vps.example]` — Never commit real credentials (`deploy/.env.production` is gitignored).

## Verification
- Run: `npm.cmd test; if ($LASTEXITCODE -eq 0) { npx.cmd tsc --noEmit }; if ($LASTEXITCODE -eq 0) { npm.cmd run build:vps }`
