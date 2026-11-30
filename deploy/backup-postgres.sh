#!/usr/bin/env bash
set -euo pipefail
umask 077

# Backup diario automático para cumplimiento Sanidad (retención 30 días).
# Para ejecución desatendida vía cron, configura ~/.pgpass (chmod 600) o pasa ENV_FILE=/ruta/a/.env.production / PGPASSWORD.
if [[ -n "${ENV_FILE:-}" && -f "${ENV_FILE}" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${ENV_FILE}"
  set +a
fi

if [[ -z "${PGPASSWORD:-}" && ! -f "${HOME:-/root}/.pgpass" ]]; then
  echo "Error: falta PGPASSWORD o ${HOME:-/root}/.pgpass para ejecutar pg_dump sin intervención humana." >&2
  exit 1
fi

BACKUP_DIR="${BACKUP_DIR:-/var/backups/cocina-appcc}"
DB_NAME="${POSTGRES_DB:-cocina_appcc}"
DB_USER="${POSTGRES_USER:-appcc_user}"
DB_HOST="${POSTGRES_HOST:-127.0.0.1}"
DB_PORT="${POSTGRES_PORT:-5432}"
STAMP="$(date +%F_%H-%M)"

mkdir -p "${BACKUP_DIR}"
pg_dump -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" "${DB_NAME}" | gzip > "${BACKUP_DIR}/${DB_NAME}_${STAMP}.sql.gz"
find "${BACKUP_DIR}" -type f -name "${DB_NAME}_*.sql.gz" -mtime +30 -delete

echo "Backup completado: ${BACKUP_DIR}/${DB_NAME}_${STAMP}.sql.gz"
