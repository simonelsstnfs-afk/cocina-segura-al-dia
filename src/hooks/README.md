# React Hooks (`src/hooks`)

## Overview
Custom React hooks providing responsive viewport detection (`use-mobile.tsx`), PWA notifications/install/Web Push alerts (`usePwaAlerts.ts`), and shared kitchen state synchronization, local fallback hydration, and member access logging (`useSharedKitchen.ts`) for the application.

## Interface
- `useIsMobile()` (`use-mobile.tsx`): Returns `boolean` indicating whether the current viewport width is below `768px`.
- `usePwaAlerts(summary: NotificationsSummary, dateKey: string)` (`usePwaAlerts.ts`): Manages browser notification permissions, PWA install prompt / iOS standalone detection, Web Audio alert chimes, vibration, deduplicated live alert dispatch, and optional VAPID Web Push subscription; exports `PwaAlertsController` and `usePwaAlerts`.
- `useSharedKitchen(userId: string, userIdentity: string)` (`useSharedKitchen.ts`): Manages shared kitchen state with serialized optimistic-locking conflict resolution & 3-way merge (`flushCloudSave`, `saveWithConflictResolution`, `readLastSyncedDraft`, `writeLastSyncedDraft`), SSE Realtime sync, persisted offline queue & `pagehide`/`visibilitychange` `keepalive` flush (`writePendingSyncFlag`, `readCachedKitchen`), automatic midnight rollover (`syncDayRollover`), timer cleanup (`cancelPendingSave`), quota-safe local backup (`stripHistoryPhotos` in cloud mode), and access logs. Returns `{ todayKey, fechaTexto, kitchen, isMainAdmin, accessLogs, loading, draft, history, schedule, syncState, isOnline, hasPendingOfflineChanges, pendingCode, hasLocalData, setDraft, setSchedule, uploadPhoto, appendShiftRecord, flushCloudSave, retryCloudSync, cancelPendingSave, handleCreateKitchen, handleJoinKitchen, recordMemberExit }`.

## Invariants
- `[use-mobile.tsx:useIsMobile]` Evaluates mobile state against `MOBILE_BREAKPOINT = 768` (`(max-width: 767px)` media query and `window.innerWidth < 768`), returning `false` prior to the mount effect.
- `[usePwaAlerts.ts:usePwaAlerts]` Ranks alerts by `PRIORITY_RANK` (`critical` < `warning` < `info`), dispatches at most one highest-priority fresh alert per cycle after the initial `initializedRef` seed pass, and attempts Web Push subscription only when `VITE_VAPID_PUBLIC_KEY` is non-empty and `permission === "granted"`.
- `[useSharedKitchen.ts:useSharedKitchen]` Bypasses remote fetches, Realtime channels, cloud saves, and access logging when `isLocalDevMode()` is `true`, falling back to `localStorage` (`appcc_draft`, `appcc`) and `LOCAL_DEV_*` fixtures.
- `[useSharedKitchen.ts:readLocalFallback]` Reads local fallback state from `localStorage` keys `appcc_draft` and `appcc`, ignoring malformed JSON; persists `appcc_pending_sync:<userId>` and `appcc_cached_kitchen:<userId>` so offline edits survive reloads.
- `[useSharedKitchen.ts:useSharedKitchen]` Ignores incoming `kitchen_state` Realtime `UPDATE` payloads when `updated_at` matches `lastSavedAtRef.current`; when `dirtyRef.current` is `true`, merges incoming remote changes with unsaved local edits (`mergeDailyDrafts` + `mergeShiftHistories`) instead of discarding either chef's edits.
- `[useSharedKitchen.ts:useSharedKitchen]` Updates `latestRef.current` synchronously inside `setDraft`, `setSchedule`, and `appendShiftRecord` so back-to-back calls inside the same event handler never lose updates; debounces `setDraft` and `setSchedule` cloud saves by `450ms` and cancels any pending save timer on unmount or `cancelPendingSave()` (called before sign-out); `appendShiftRecord` clears any pending debounce timer and persists `draft`, `history`, and `schedule` immediately using optimistic `expectedUpdatedAt` checks.
- `[useSharedKitchen.ts:useSharedKitchen]` Only non-main-admin members (`!isMainAdmin`) log `"entrada"` (deduplicated per `kitchen.id` via `loggedEntryKitchenRef`) and `"salida"` access events; only `isMainAdmin` fetches and subscribes to `kitchen_access_logs`, excluding its own `userId` and capping realtime updates at `30` entries.
- `[useSharedKitchen.ts:recordMemberExit]` No-ops when `!kitchen || isMainAdmin` and catches `logKitchenAccess` errors so sign-out is never blocked.

## Side Effects
- `[use-mobile.tsx:useIsMobile]` Subscribes to and unsubscribes from `window.matchMedia` `"change"` events.
- `[usePwaAlerts.ts:usePwaAlerts]` Registers/removes `window` `"beforeinstallprompt"` and `"appinstalled"` listeners, persists `NotificationPreferences`, invokes `subscribeToWebPush`, `playAlertSound`, `triggerDeviceVibration`, `showSystemNotification`, and emits `sonner` toasts.
- `[useSharedKitchen.ts:useSharedKitchen]` Reads/writes `window.localStorage` (`appcc_draft`, `appcc`, via `readLocalFallback` and `saveLocalDevState`) and reads/clears `window.sessionStorage` (`appcc_pending_invite`).
- `[useSharedKitchen.ts:useSharedKitchen]` Performs Supabase reads/writes via `fetchUserKitchen`, `fetchKitchenState`, `saveKitchenState`, `createSharedKitchen`, `joinSharedKitchen`, `fetchKitchenAccessLogs`, and `logKitchenAccess`.
- `[useSharedKitchen.ts:useSharedKitchen]` Opens and removes Supabase Realtime channels (`kitchen-state-*` on `public.kitchen_state` `UPDATE`, and `kitchen-access-*` on `public.kitchen_access_logs` `INSERT`).
- `[useSharedKitchen.ts:useSharedKitchen]` Registers and removes `window` `"pagehide"`, `"online"`, and `"offline"` listeners, and displays `toast.error`, `toast.warning`, and `toast.success` notifications on load, sync, or shift-save events.

## Verification
- Run: `npm test`
