# `src/server`

## Overview
Standalone Node/Nitro server layer (`importProtection`-guarded against client bundling) powering authentication, PostgreSQL 16 persistence, SSE real-time sync, authenticated disk photo storage, admin user/password management, and schedule-aware VAPID Web Push in `Atlantic/Canary`.

## Interface
- **`db.ts`**: `getSql`, `isDatabaseConfigured`, `ensureSchema`, `toJsonbParam`, `unwrapJsonValue` (idempotently creates `app_users`, `app_sessions`, `auth_rate_limits`, `kitchens`, `kitchen_members`, `kitchen_join_attempts`, `kitchen_state`, `shift_records`, `daily_records`, `kitchen_access_logs`, `push_subscriptions`, `push_delivery_log`, and recovers any JSONB string scalars via `jsonb_typeof(...) = 'string'`).
- **`auth.ts`**: `MIN_PASSWORD_LENGTH`, `MAX_PASSWORD_LENGTH`, `validateNewPassword`, `hashPassword`, `verifyPassword`, `verifyPasswordConstantTime` (async `scrypt` + `timingSafeEqual`), `generateTemporaryPassword`, `getClientIp`, `isRateLimited`, `recordRateLimitFailure`, `clearRateLimitScope`, `validateMutationRequest`, `isHttpsRequest`, `applySecurityHeaders`, `logSecurityEvent`, `createUserSession`, `deleteUserSession`, `revokeAllUserSessions`, `requireAuthUser`, `buildSessionCookie`, `buildClearSessionCookie`.
- **`timezone.ts`**: `getCanaryNow` returning `{ dateKey, hours, minutes, totalMinutes }` formatted in `Atlantic/Canary`.
- **`uploads.ts`**: `getUploadsDir`, `validateUploadPathSegments`, `hasValidImageSignature`, `parseDataUrlImage`, `saveIncidentImage`, `readIncidentImage` storing JPEG/PNG/WebP evidence (validated via binary magic bytes) under `<UPLOADS_DIR>/<kitchenId>/<YYYY-MM>/<uuid>.<ext>`.
- **`realtime.ts`**: `subscribeKitchenEvents`, `broadcastKitchenState`, `broadcastAccessLog` for SSE (`EventSource`) sync.
- **`push.ts`**: `isAllowedPushEndpoint`, `getVapidPublicKey`, `sendPushToSubscriptions`, `sendTestPushForUser`, `runPushTick`, `startPushScheduler` (runs every 60 seconds with non-overlapping tick guard, evaluates `buildNotificationsSummary` in `Atlantic/Canary` across all overlapping active shifts, builds `buildPushDispatchPlan` covering `urgentAlerts` + due `manualReminders` + daily overdue periodic summary, and dispatches deduplicated Web Push honoring per-device `enabled` and `critical_only` preferences).
- **`api-router.ts`**: `handleApiRequest` dispatching `/api/health`, `/api/auth/*` (`/config`, `/register`, `/login`, `/logout`, `/me`, `/change-password`), `/api/kitchen/*`, `/api/uploads/*`, and `/api/push/*` (`/public-key`, `/subscribe`, `/unsubscribe`, `/preferences`, `/test`) with CSRF origin/content-type validation, persistent rate limits, body size caps, and `mustChangePassword` enforcement.

## Invariants
- Never imported from browser/client modules (enforced by TanStack Start `importProtection` for `**/server/**`).
- `SESSION_SECRET` is fail-closed in `NODE_ENV=production` (minimum 32 chars).
- Public sign-up is closed once the first user exists unless `ALLOW_PUBLIC_SIGNUP=true` or a valid kitchen `inviteCode` is provided.
- Users with `mustChangePassword === true` are blocked (`403 MUST_CHANGE_PASSWORD`) from every authenticated API route except `/api/auth/me`, `/api/auth/change-password`, and `/api/auth/logout`.
- Path traversal is strictly rejected in `validateUploadPathSegments` (`UUID` kitchen ID + `YYYY-MM` + `<uuid>.<ext>`) and uploaded images must match real JPEG/PNG/WebP magic bytes.
- Non-admin members cannot alter `kitchenConfig`, `suppliersState`, or rewrite past `shift_records` / `history`.
- Only `kitchen.createdBy` (`isAdmin`) can inspect `access-logs`, list members, create member accounts, or reset member passwords.

## Verification
- Run: `npm.cmd test` (`src/test/server-standalone.test.ts`, `src/test/security-hardening.test.ts`)
