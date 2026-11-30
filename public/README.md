# Public Static Assets & Service Worker (`public`)

## Overview
Provides the Progressive Web App (PWA) runtime assets served from the web root: the Service Worker (`sw.js`) for offline shell caching and Web Push notifications, the Web App Manifest (`manifest.webmanifest`), crawler directives (`robots.txt`), and static icons under `icons/`.

## Interface
- `[sw.js:CACHE_NAME]`: Cache key constant set to `"appcc-cocina-v1"`.
- `[sw.js:CORE_ASSETS]`: Precached asset list (`["/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/apple-touch-icon.png", "/favicon.ico"]`).
- `[sw.js:install]`: Service Worker `install` event listener precaching `CORE_ASSETS` and invoking `self.skipWaiting()`.
- `[sw.js:activate]`: Service Worker `activate` event listener pruning old caches and invoking `self.clients.claim()`.
- `[sw.js:fetch]`: Service Worker `fetch` event listener implementing network-first with `"/"` / `503` fallback for `request.mode === "navigate"`, and cache-first with background network refresh for `/assets/`, `/icons/`, and `/manifest.webmanifest`.
- `[sw.js:push]`: Service Worker `push` event listener parsing JSON or text payloads and displaying notifications via `self.registration.showNotification`.
- `[sw.js:notificationclick]`: Service Worker `notificationclick` event listener posting `{ type: "APPCC_NOTIFICATION_CLICK", url }` to an existing window client or opening `targetUrl`.
- `[manifest.webmanifest:name]`: PWA manifest metadata (`name`: `"Cocina Segura al Día — Control APPCC"`, `short_name`: `"APPCC Cocina"`).
- `[manifest.webmanifest:start_url]`: Entry URL `"/"` with `scope: "/"`, `display: "standalone"`, `orientation: "portrait"`, and `lang: "es-ES"`.
- `[manifest.webmanifest:icons]`: Static PNG icon declarations (`192x192` `any`, `512x512` `any`, `512x512` `maskable`) under `/icons/`.
- `[robots.txt:Allow]`: Permits `"/"` for `Googlebot`, `Bingbot`, `Twitterbot`, `facebookexternalhit`, and `*`.

## Invariants
- `[sw.js:fetch]`: Ignores non-`GET` requests (`request.method !== "GET"`) and cross-origin requests (`url.origin !== self.location.origin`).
- `[sw.js:fetch]`: Bypasses interception for path prefixes `"/@"`, `"/src/"`, `"/node_modules/"`, and `"/api/"`.
- `[sw.js:fetch]`: Writes responses into `CACHE_NAME` only when `response.ok` is `true`.
- `[sw.js:activate]`: Preserves the cache matching `CACHE_NAME` and deletes only entries where `key !== CACHE_NAME`.
- `[sw.js:push]`: Enables `renotify`, `requireInteraction`, and critical vibration pattern `[250, 120, 250, 120, 350]` only when `payload.priority === "critical"`; defaults `tag` to `"appcc-push"` and `url` to `"/"`.

## Side Effects
- `[sw.js:install]`: Opens `CacheStorage` (`CACHE_NAME`), caches `CORE_ASSETS` via `Promise.allSettled`, and calls `self.skipWaiting()`.
- `[sw.js:activate]`: Deletes stale `CacheStorage` keys and calls `self.clients.claim()`.
- `[sw.js:fetch]`: Reads from and writes to `CacheStorage` (`CACHE_NAME`) for navigation (`"/"`) and `/assets/`, `/icons/`, `/manifest.webmanifest` requests.
- `[sw.js:push]`: Displays a system notification via `self.registration.showNotification`.
- `[sw.js:notificationclick]`: Closes the clicked notification, focuses a matched window client and calls `client.postMessage`, or opens a new window via `self.clients.openWindow`.

## Verification
- Run: `npm.cmd test`
