# Arquitectura de Alojamiento en VPS Hostinger (Cocina Segura al Día)

> **Estado actual:** Estructura **100% preparada en local** y lista para desplegar. No se ha subido ni modificado nada todavía en el servidor VPS.

*(Nota sobre auditoría MCP: durante el análisis técnico del VPS con el servidor MCP `hostinger-vps`, las operaciones de consulta `vps_virtual-machines_list` y `vps_firewall_list` excedieron el tiempo límite de respuesta (`3m0s` timeout). Por ello, esta arquitectura local cubre de forma limpia la topología estándar de VPS Hostinger con PostgreSQL ya instalado y queda lista para conectar en cuanto indiques o confirmemos el dominio, el proxy y el método de acceso a tu PostgreSQL.)*

---

## 1. Arquitectura Recomendada (Opción A — Autónoma y Ligera)

La app se empaqueta en un **único contenedor Docker Node.js (Nitro `node-server`)** publicado internamente en `127.0.0.1:3010`, detrás de tu proxy HTTPS (**Nginx**, **Caddy** o **Traefik**), conectando por red interna o `host.docker.internal` con tu **PostgreSQL de Hostinger**.

```mermaid
flowchart LR
  User["Móviles Cocina (Jefe / Segundo)"] -->|HTTPS 443| Proxy["Reverse Proxy VPS (Nginx / Caddy / Traefik)"]
  Proxy -->|HTTP 127.0.0.1:3010| App["Contenedor cocina-appcc (Node 22 + Nitro node-server)"]
  App -->|SQL / Drizzle :5432| PG["PostgreSQL en VPS (BD: cocina_appcc)"]
  App -->|Volumen Persistente| Uploads["/app/uploads (Fotos de incidencias)"]
  Cron["Cron diario VPS"] -->|pg_dump + gzip| Backups["/var/backups/cocina-appcc (30 días)"]
```

### Comparativa de Opciones para tu VPS

| Criterio | **Opción A: Node.js + PostgreSQL directo en VPS (Recomendada)** | **Opción B: Node.js + Supabase Self-Hosted en VPS** |
| :--- | :--- | :--- |
| **Consumo RAM/CPU** | Muy bajo (~120–180 MB la app + tu PostgreSQL existente) | Alto (requiere stack completo Kong, GoTrue, PostgREST, Realtime, Studio) |
| **Dependencias externas** | Cero (100% independiente de Lovable y de Supabase Cloud) | Depende de mantener contenedores extra de Supabase |
| **Encaje con el proyecto** | Reutiliza tu PostgreSQL ya existente con esquema limpio en [`01_standalone_schema_draft.sql`](./postgres/01_standalone_schema_draft.sql) | Compatible hoy con `src/integrations/supabase/` usando las variables `SUPABASE_*` |
| **Cuándo usarla** | **Producción definitiva (Hito 6)** | Solo si ya tienes Supabase Self-Hosted corriendo en la misma VPS |

---

## 2. Inventario de Archivos Preparados en Local

| Archivo | Propósito |
| :--- | :--- |
| [`../Dockerfile`](../Dockerfile) | Imagen multi-stage `node:22-alpine` que compila con `npm run build:vps` y arranca `.output/server/index.mjs` como usuario sin privilegios (`node`), con volumen `/app/uploads` y `HEALTHCHECK`. |
| [`../.dockerignore`](../.dockerignore) | Excluye `node_modules`, `.env*`, `.output`, `.wrangler` y artefactos locales al construir la imagen. |
| [`../scripts/build-vps.mjs`](../scripts/build-vps.mjs) | Compilador multiplataforma (Windows/Linux) que fija `NITRO_PRESET=node-server` para generar el servidor Node de producción en lugar del worker de Cloudflare. |
| [`./docker-compose.vps.yml`](./docker-compose.vps.yml) | Orquestación lista para la VPS (`cocina-appcc` en `127.0.0.1:3010`, volumen `appcc_uploads`, `host.docker.internal` y perfil opcional `--profile bundled-db`). |
| [`./.env.vps.example`](./.env.vps.example) | Plantilla de variables de entorno sin secretos (`DATABASE_URL`, `SESSION_SECRET`, `UPLOADS_DIR`, `VAPID_*`, y soporte puente `SUPABASE_*`). |
| [`./postgres/00_init_vps_db.sql`](./postgres/00_init_vps_db.sql) | Script SQL para crear rol `appcc_user` y base de datos aislada `cocina_appcc` en tu PostgreSQL actual. |
| [`./postgres/01_standalone_schema_draft.sql`](./postgres/01_standalone_schema_draft.sql) | Esquema relacional autónomo (usuarios, cocinas, miembros, borrador/estado, `shift_records` indexado para Sanidad y logs de acceso). |
| [`./nginx-site.conf.example`](./nginx-site.conf.example) / [`./Caddyfile.example`](./Caddyfile.example) | Plantillas de reverse proxy HTTPS listas para Nginx o Caddy (con `15M` de subida para fotos). |
| [`./backup-postgres.sh`](./backup-postgres.sh) | Script de copia diaria automática de la BD (`pg_dump` comprimido + retención de 30 días). |

---

## 3. Los 3 Datos de tu VPS que Confirmaremos Antes de Subir (Hito 6)

1. **Cómo corre PostgreSQL en la VPS:** servicio nativo en Linux (`127.0.0.1:5432`) o contenedor Docker en una red compartida (y si escucha en `host.docker.internal`).
2. **Proxy / Panel web instalado:** Nginx + Certbot, Caddy, Traefik, Coolify o Easypanel (para usar el archivo de proxy o etiquetas Docker exactas).
3. **Subdominio HTTPS elegido:** por ejemplo `appcc.tudominio.com`.

---

## 4. Checklist Futuro de Subida (Cuando Decidas Desplegar)

1. Crear rol y base de datos `cocina_appcc` en tu PostgreSQL con [`00_init_vps_db.sql`](./postgres/00_init_vps_db.sql).
2. Copiar [`./.env.vps.example`](./.env.vps.example) en la VPS como `deploy/.env.production` rellenando `DATABASE_URL` y `SESSION_SECRET`.
3. Arrancar la app en la VPS:
   ```bash
   docker compose -f deploy/docker-compose.vps.yml --env-file deploy/.env.production up -d --build
   ```
4. Activar VirtualHost HTTPS (Nginx o Caddy) apuntando a `127.0.0.1:3010`.
5. Programar cron diario con [`./backup-postgres.sh`](./backup-postgres.sh) para conservar copias de Sanidad.
