# Authenticated Routes (`src/routes/_authenticated`)

## Overview
Protected TanStack Start route group that gates the main shared APPCC kitchen workspace behind Supabase authentication.

## Interface
- `Route` (`route.tsx:Route`): Pathless layout route for `"/_authenticated"` (`ssr: false`) that checks authentication in `beforeLoad` and renders `<Outlet />`.
- `Route` (`index.tsx:Route`): Index route for `"/_authenticated/"` rendering `SharedAppccHome` with APPCC document head metadata.

## Invariants
- `[route.tsx:Route.beforeLoad]` Returns `{ user: getLocalDevUser() }` when `isLocalDevMode()` is `true`; otherwise requires a non-null `supabase.auth.getUser()` user and throws `redirect({ to: "/auth" })` when unauthenticated.
- `[route.tsx:Route]` SSR is disabled (`ssr: false`) on `/_authenticated` so session verification executes client-side.
- `[index.tsx:SharedAppccHome]` Gates `settings` navigation (`KitchenCustomizationView`) and `handleKitchenConfigChange` on `isMainAdmin`, and caps `suppliersState.purchaseLog` at `300` entries in `handleRecordPurchase`.
- `[index.tsx:SharedAppccHome]` Shift sign-off (`handleSave`) requires valid fryer polar percentages (`0–100%` for fryers, `> 0%` for `fryerLimit`), zero pending items from `getPendingControls(selectedShift, draft.temps, draft.checks, draft.periodicTasks ?? {}, todayKey, resolvedGroups, resolvedCameras)`, and `validateSignOff` passing (requiring corrective action and photo when readings are out of range).
- `[index.tsx:SharedAppccHome]` Switching to a shift tab (`manana`, `tarde`, `cierre`) synchronizes `selectedShift` and clears `manualSigner` so the scheduled chef for that shift is used by default.
- `[index.tsx:handleMarkPeriodicDone]` / `[index.tsx:handleSetPeriodicLastDone]` Synchronizes periodic task updates across `draft.checks`, `draft.periodicTasks`, `draft.showCookingCleaning` (for `"checkQuincenal:4"`), and `draft.jars.lastChange` (for `"checkSemanal:5"`).
- `[index.tsx:SharedAppccHome]` Computes `notificationsSummary` via `buildNotificationsSummary`, wires `usePwaAlerts(notificationsSummary, todayKey)` and `NotificationsDrawerModal` (`handleOpenNotifications`, `handleAddManualReminder`, `handleToggleManualReminder`, `handleDeleteManualReminder`, `handleAcceptSuggestion`, `handleDismissSuggestion`, `handleReminderAction`).

## Side Effects
- `[route.tsx:Route.beforeLoad]` Queries `supabase.auth.getUser()`.
- `[index.tsx:SharedAppccHome]` Subscribes to shared kitchen state and Realtime sync via `useSharedKitchen(user.id, userIdentity)` and mutates `draft`, `schedule`, and `history` (`appendShiftRecord`).
- `[index.tsx:handleExport]` / `[index.tsx:handleExportAuditRange]` Generates a `Blob` and triggers browser file downloads (`informe-appcc-<todayKey>.txt` or `informe-appcc-<fileSuffix>.txt` via `buildAuditRangeReport`).
- `[index.tsx:handleCopyInvite]` Writes the invite URL and `kitchen.inviteCode` to `navigator.clipboard`.
- `[index.tsx:handleSignOut]` Calls `recordMemberExit()`, `signOutCleanly(queryClient)`, and navigates to `/auth` (skipping `recordMemberExit()` and `signOutCleanly` when `isLocalDevMode()` is `true`).
- `[index.tsx:handleSwitchLocalRole]` Updates local dev role via `setLocalDevRole(nextRole)`, switches `activeNav` from `"settings"` to `"control"` when leaving `"admin"`, invalidates the router, and emits a `sonner` toast.
- `[index.tsx:SharedAppccHome]` Emits `sonner` toast notifications on validation failures, shift saves, periodic completions, report exports, and clipboard operations.

## Verification
- Run: `npm test`
