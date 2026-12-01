# scripts

## Overview
Standalone Node.js build, operational reporting, and asset-generation CLI scripts for the repository. This package contains self-hosted VPS build orchestration (`build-vps.mjs`), developer telemetry reporting (`ops-report.mjs`), and dependency-free PNG icon generation for the PWA manifest (`generate-pwa-icons.mjs`).

## Interface
- `[build-vps.mjs:NITRO_PRESET]`: Standalone CLI script (no module exports); reads `process.env["NITRO_PRESET"]` (default `"node-server"`) and invokes the local Vite CLI (`node_modules/vite/bin/vite.js build`) via `spawnSync`.
- `[ops-report.mjs]`: Developer CLI script (`npm.cmd run ops:report`); loads `.env.local` if present and queries `GET /api/dev/telemetry` authenticated with `Authorization: Bearer <DEV_TELEMETRY_TOKEN>` supporting `--hours=N`, `--days=N`, `--source=client|server`, `--level=error|warn|info`, `--category=X`, `--limit=N`, and `--raw`.
- `[generate-pwa-icons.mjs:renderIcon]`: Standalone CLI script (no module exports); renders and encodes RGBA PNG icons using internal helpers `buildCrcTable()`, `crc32(bytes)`, `pngChunk(type, data)`, `encodePng(width, height, rgba)`, `distToSegment(px, py, ax, ay, bx, by)`, `blendPixel(buf, idx, r, g, b, alpha)`, and `renderIcon(size, { maskable, squareCorners })`.

## Invariants
- `[build-vps.mjs:NITRO_PRESET]`: `NITRO_PRESET` falls back to `"node-server"` whenever unset or whitespace-only (`process.env["NITRO_PRESET"]?.trim() || "node-server"`).
- `[build-vps.mjs:viteBin]`: Resolves the Vite CLI entry point strictly relative to `process.cwd()` at `node_modules/vite/bin/vite.js`.
- `[build-vps.mjs:result]`: Exits with status code `1` when `spawnSync` returns `result.error`, and otherwise exits with `result.status ?? 0`.
- `[generate-pwa-icons.mjs:encodePng]`: Emits 8-bit RGBA PNG files (`ihdr[8] = 8`, `ihdr[9] = 6`) with per-row filter type `0` and `deflateSync` compression level `9`.
- `[generate-pwa-icons.mjs:renderIcon]`: Applies `14%` (`size * 0.14`) padding when `maskable = true`, and a `22%` (`size * 0.22`) corner radius unless `squareCorners = true` or `maskable = true`.

## Side Effects
- `[build-vps.mjs:spawnSync]`: Spawns a child Node process executing `node_modules/vite/bin/vite.js build` with `stdio: "inherit"` and terminates the parent process via `process.exit`.
- `[build-vps.mjs:console.error]`: Writes an error message to `stderr` if `spawnSync` reports `result.error`.
- `[generate-pwa-icons.mjs:mkdirSync]`: Recursively creates `<cwd>/public/icons` (`{ recursive: true }`).
- `[generate-pwa-icons.mjs:writeFileSync]`: Writes four PNG files into `<cwd>/public/icons`: `icon-192.png` (192x192), `icon-512.png` (512x512), `icon-maskable-512.png` (512x512, `maskable: true`), and `apple-touch-icon.png` (180x180, `squareCorners: true`).
- `[generate-pwa-icons.mjs:console.log]`: Logs `[generate-pwa-icons] Iconos PWA generados en public/icons/` to `stdout`.

## Verification
- Run: `npm.cmd test`
