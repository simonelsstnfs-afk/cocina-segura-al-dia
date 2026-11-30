# Deploy (Hostinger VPS Infrastructure)

## Overview
Self-hosted Hostinger VPS deployment manifests, reverse-proxy templates, environment configuration, and PostgreSQL backup automation for Cocina Segura al Día.

## Interface
- `[backup-postgres.sh:BACKUP_DIR,POSTGRES_DB,POSTGRES_USER,POSTGRES_HOST,POSTGRES_PORT]` — Bash backup script accepting environment overrides with defaults (`/var/backups/cocina-appcc`, `cocina_appcc`, `appcc_user`, `127.0.0.1`, `5432`).
- `[docker-compose.vps.yml:services.cocina-appcc]` — Web service (`cocina-appcc-web`) built from `../Dockerfile` with `VITE_SUPABASE_*` build args, exposed on `127.0.0.1:${APP_HOST_PORT:-3010}:3000`.
- `[docker-compose.vps.yml:services.postgres]` — Optional profile-gated (`profiles: bundled-db`) `postgres:16-alpine` service (`cocina-appcc-db`) exposed on `127.0.0.1:${POSTGRES_HOST_PORT:-5433}:5432`.
- `[docker-compose.vps.yml:volumes]` — Named volumes `appcc_uploads` and `appcc_pgdata`.
- `[Caddyfile.example:appcc.tu-dominio.com]` — Caddy reverse-proxy site block encoding `gzip`/`zstd` and forwarding to `127.0.0.1:3010`.
- `[nginx-site.conf.example:server]` — Nginx VirtualHost listening on port 80 for `appcc.tu-dominio.com`, proxying `/` to `http://127.0.0.1:3010` with HTTP/1.1, WebSocket `Upgrade`/`Connection`, and `X-Real-IP`/`X-Forwarded-*` headers.
- `[.env.vps.example:APP_HOST_PORT..SUPABASE_PUBLISHABLE_KEY]` — Environment template defining `APP_HOST_PORT`, `APP_PUBLIC_URL`, `DATABASE_URL`, `POSTGRES_*`, `SESSION_SECRET`, `UPLOADS_DIR`, `VAPID_*`, `VITE_SUPABASE_*`, and `SUPABASE_*`.
- `[VPS_ARCHITECTURE.md:1-66]` — Deployment topology specification, file inventory, and 5-step VPS checklist.
- [Postgres VPS Bootstrap & Standalone Schema](./postgres/README.md) — PostgreSQL initialization (`00_init_vps_db.sql`) and standalone schema draft (`01_standalone_schema_draft.sql`).

## Invariants
- `[backup-postgres.sh:set -euo pipefail]` — Fails fast on any command error, unset variable, or pipe failure.
- `[backup-postgres.sh:find]` — Retains compressed SQL dumps for 30 days (`-mtime +30 -delete`).
- `[docker-compose.vps.yml:services.cocina-appcc.ports,services.postgres.ports]` — Both containers bind strictly to `127.0.0.1` with `restart: unless-stopped`.
- `[docker-compose.vps.yml:services.cocina-appcc]` — Forces `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT=3000`, `UPLOADS_DIR=/app/uploads`, requires `.env.production`, and maps `host.docker.internal:host-gateway`.
- `[docker-compose.vps.yml:services.postgres]` — Mounts `./postgres/01_standalone_schema_draft.sql` read-only (`:ro`) into `/docker-entrypoint-initdb.d/01_schema.sql` and checks readiness via `pg_isready` (`interval: 10s`, `timeout: 5s`, `retries: 5`).
- `[nginx-site.conf.example:client_max_body_size,proxy_read_timeout]` — Caps upload body size at `15M` and proxy read timeout at `60s`.
- `[.env.vps.example:1]` — Must be copied to `deploy/.env.production` on the VPS and never committed with real credentials.

## Side Effects
- `[backup-postgres.sh:mkdir,pg_dump,gzip]` — Creates `BACKUP_DIR` if missing and writes `${BACKUP_DIR}/${DB_NAME}_${STAMP}.sql.gz`.
- `[backup-postgres.sh:find -delete]` — Deletes `${DB_NAME}_*.sql.gz` files older than 30 days from `BACKUP_DIR`.
- `[backup-postgres.sh:echo]` — Writes the backup completion path to stdout.
- `[docker-compose.vps.yml:services.cocina-appcc.volumes]` — Persists uploaded incident photos in `appcc_uploads` (`/app/uploads`).
- `[docker-compose.vps.yml:services.postgres.volumes]` — Persists PostgreSQL data in `appcc_pgdata` (`/var/lib/postgresql/data`) and executes `01_schema.sql` on initial container boot.

## Verification
- Run: `npm.cmd test`
