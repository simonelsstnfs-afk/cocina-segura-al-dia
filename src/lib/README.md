# `src/lib`

## Overview
Core domain logic, Supabase synchronization helpers, error-reporting utilities, and UI class-name helpers for `cocina-segura-al-dia`. Pure domain rules for APPCC food-safety controls (`appcc-data.ts`), chef scheduling (`kitchen-schedule.ts`), and supplier orders (`kitchen-orders.ts`) are separated from Supabase persistence (`kitchen-sync.ts`) and runtime error handling (`error-capture.ts`, `error-page.ts`, `lovable-error-reporting.ts`).

## Interface
- **`appcc-data.ts`**:
  - Types: `ShiftId`, `CameraSpec`, `ChecklistGroup`, `SavedShiftRecord`, `BuffetSeason`, `BuffetOpeningRecord`, `QualityShift`, `QualityShiftRecord`, `QualityRecord`, `FryerRecord`, `JarsRecord`, `ShowCookingCleaningRecord`, `DailyDraft`, `TempStatus`, `AdminShiftSummary`, `AdminPendingWorkSummary`, `KitchenConfig`, `CustomChecklistGroupDefinition`, `ConfigQualityServiceId`, `QualityServiceConfig`, `QualityCheckConfigItem`, `HotelOperationsConfig`
  - Constants: `BUFFET_SEASON_LABELS`, `BUFFET_OPENING_ITEMS`, `STAFF_DINING_OPENING_ITEMS`, `QUALITY_SHIFTS`, `QUALITY_CHECKS`, `SHOW_COOKING_CLEANING_DAYS`, `CAMARAS`, `CHECKLIST_GROUPS`, `SHIFT_LABELS`, `TOTAL_CHECKBOXES`, `TOTAL_ITEMS`
  - Functions: `createEmptyBuffetOpening`, `normalizeBuffetOpening`, `rollOverBuffetOpening`, `calculateBuffetOpeningProgress`, `createEmptyQuality`, `normalizeQuality`, `isQualityCheckDone`, `getQualityTemperatureSpecs`, `getQualityOutOfRange`, `calculateQualityProgress`, `createFryer`, `parsePolarPercentage`, `getFryerStatus`, `normalizeFryers`, `rollOverFryers`, `isOilChangeDay`, `getNextOilChangeDay`, `createEmptyJars`, `normalizeJars`, `parseIntervalDays`, `parseDateKey`, `addDaysToDateKey`, `daysBetweenDateKeys`, `getJarsNextChange`, `getJarsStatus`, `createEmptyShowCookingCleaning`, `normalizeShowCookingCleaning`, `getShowCookingNextCleaning`, `getShowCookingCleaningStatus`, `migrateCleaningChecks`, `checkItemKey`, `getGroupItemKey`, `sanitizeTemperatureInput`, `toggleTemperatureSign`, `evaluateTemperature`, `getOutOfRangeCameras`, `calculateProgress`, `validateSignOff`, `buildSanidadReport`, `getLocalDateKey`, `createEmptyDraft`, `createDefaultKitchenConfig`, `normalizeKitchenConfig`, `getPendingControls`, `getPendingPersonalControls`, `buildAdminPendingSummary`, `findDuplicateChecklistItems`
  - Re-exports: Barrel re-exports from `suppliers-data.ts` (`createDefaultSuppliersState`, `normalizeSuppliersState`, `SuppliersWorkspaceState`), `periodic-tasks.ts` (`PERIODIC_GROUP_META`, `PERIODIC_UPCOMING_WINDOW_DAYS`, `createEmptyPeriodicTasks`, `evaluatePeriodicTask`, `evaluatePeriodicTasks`, `formatPeriodicTasksReport`, `getDueOrUpcomingPeriodicTasks`, `getPeriodicTaskSpecsFromGroups`, `isPeriodicGroupId`, `markPeriodicTaskDone`, `normalizePeriodicTasks`, `setPeriodicTaskLastDone`, `EvaluatedPeriodicTask`, `PeriodicCadence`, `PeriodicGroupId`, `PeriodicStatusKind`, `PeriodicTaskRecord`, `PeriodicTaskSpec`, `PeriodicTasksMap`), and `kitchen-config.ts` (`hotelOps` and task-hour helpers: `createDefaultHotelOps`, `normalizeHotelOps`, `getQualityServiceForBlock`, `getActiveQualityChecks`, `formatOilChangeDaysLabel`, `getTaskScheduledTime`, `DEFAULT_QUALITY_SERVICES`, `DEFAULT_QUALITY_CHECK_ITEMS`).
- **`kitchen-config.ts`**:
  - Types: `ConfigShiftId`, `ConfigGroupShift`, `ConfigTimelineBlockId`, `TaskCadenceKind`, `CustomReminderAnchor`, `ConfigAlertPriority`, `ConfigAlertTarget`, `CustomChecklistGroupDefinition`, `CustomTaskDefinition`, `BuiltInTaskOverride`, `GroupOverride`, `BlockScheduleOverride`, `ServiceTimeConfig`, `CustomAlertRule`, `CameraOverride`, `CustomCameraDefinition`, `ResolvableCameraSpec`, `ConfigQualityServiceId`, `QualityServiceConfig`, `QualityCheckConfigItem`, `HotelOperationsConfig`, `KitchenConfig`, `ResolvableChecklistGroup`, `ResolvedChecklistGroup`
  - Constants: `DEFAULT_SERVICE_TIMES`, `DEFAULT_BLOCK_SCHEDULES`, `TIMELINE_BLOCK_IDS`, `TIMELINE_BLOCK_LABELS`, `ANCHOR_LABELS`, `ALERT_TARGET_LABELS`, `CAMERA_RANGE_PRESETS`, `DEFAULT_QUALITY_SERVICES`, `DEFAULT_QUALITY_CHECK_ITEMS`
  - Functions: `createDefaultHotelOps`, `normalizeHotelOps`, `getQualityServiceForBlock`, `getActiveQualityChecks`, `formatOilChangeDaysLabel`, `getTaskScheduledTime`, `createDefaultKitchenConfig`, `parseHHMMToMinutes`, `formatMinutesAsHHMM`, `formatBlockTimeWindow`, `cadenceToPeriodicGroupId`, `normalizeKitchenConfig`, `resolveChecklistGroups`, `resolveCameras`, `getEffectiveBlockSchedule`, `resolveAlertRuleTriggerMinutes`, `isMinutesInsideWindow`, `isMinutesInBlockRange`
- **`kitchen-schedule.ts`**:
  - Types: `ChefRole`, `DayStatus`, `DayScheduleOverride`, `KitchenSchedule`, `ResolvedDaySchedule`
  - Constants: `DEFAULT_HEAD_CHEF`, `DEFAULT_SOUS_CHEF`, `WEEKDAY_OPTIONS`
  - Functions: `createDefaultSchedule`, `normalizeSchedule`, `getChefDisplayName`, `getWeekdayFromDateKey`, `resolveDaySchedule`, `formatOnDutySummary`, `toggleWeekdayOff`, `setDayChefStatus`, `swapDayBetweenChefs`, `setDayShiftChef`, `setDayNote`, `clearDayOverride`, `getNextDaysRange`, `formatShortDateLabel`
- **`kitchen-orders.ts`**:
  - Types: `KitchenOrderId`, `KitchenOrderRule`, `ActiveKitchenOrder`
  - Constants: `KITCHEN_ORDERS`
  - Functions: `normalizeOrdersDone`, `getOrdersForDate`, `getOrdersSummaryForDate`
- **`suppliers-data.ts`**:
  - Types: `SupplierCategory`, `SupplierProduct`, `SupplierProfile`, `OrderLineItem`, `PurchaseRecord`, `SuppliersWorkspaceState`, `SupplierSpendRow`, `EconomicSummary`
  - Constants: `SUPPLIER_CATEGORY_LABELS`, `PRODUCT_UNIT_OPTIONS`
  - Functions: `formatWeekdaysSummary`, `createDefaultSuppliersState`, `normalizeSuppliersState`, `supplierProfilesToOrderRules`, `sanitizeWhatsAppPhone`, `calculateOrderEstimatedTotal`, `buildWhatsAppOrderMessage`, `buildWhatsAppUrl`, `computeEconomicSummary`, `buildPurchasesCsv`
- **`date-keys.ts`**:
  - Functions: `parseDateKeyStrict`, `isValidDateKey`, `formatDateKeyLocal`, `addDaysToDateKeyStrict`, `daysBetweenDateKeysStrict`, `getWeekdayFromDateKeyStrict`
- **`kitchen-sync.ts`**:
  - Types & Errors: `KitchenInfo`, `AccessEventType`, `KitchenAccessLog`, `KitchenRemoteState`, `KitchenSyncConflictError`
  - Functions: `formatUserIdentity`, `normalizeDraftForDay`, `normalizeHistoryList`, `applyPeriodicTaskLastDoneToDraft`, `applyJarsUpdateToDraft`, `applyShowCookingUpdateToDraft`, `mergeShiftHistories`, `mergeDailyDrafts`, `fetchUserKitchen`, `fetchKitchenById`, `isKitchenMainAdmin`, `logKitchenAccess`, `fetchKitchenAccessLogs`, `createSharedKitchen`, `joinSharedKitchen`, `fetchKitchenState`, `saveKitchenState`, `signOutCleanly`
- **`error-capture.ts`**:
  - Functions: `describeError`, `consumeLastCapturedError`
- **`error-page.ts`**:
  - Functions: `renderErrorPage`
- **`lovable-error-reporting.ts`**:
  - Functions: `reportLovableError`
- **`periodic-tasks.ts`**:
  - Types: `PeriodicGroupId`, `PeriodicCadence`, `PeriodicStatusKind`, `PeriodicTaskRecord`, `PeriodicTasksMap`, `PeriodicTaskSpec`, `PeriodicGroupInput`, `EvaluatedPeriodicTask`
  - Constants: `PERIODIC_UPCOMING_WINDOW_DAYS`, `PERIODIC_GROUP_META`
  - Functions: `isPeriodicGroupId`, `createEmptyPeriodicTasks`, `normalizePeriodicTasks`, `getPeriodicTaskSpecsFromGroups`, `evaluatePeriodicTask`, `evaluatePeriodicTasks`, `getDueOrUpcomingPeriodicTasks`, `markPeriodicTaskDone`, `setPeriodicTaskLastDone`, `formatPeriodicTasksReport`
- **`pwa-notifications.ts`**:
  - Types: `NotificationPreferences`, `DispatchableAlert`, `NotificationPermissionState`
  - Constants: `NOTIFICATION_PREFS_STORAGE_KEY`
  - Functions: `createDefaultNotificationPreferences`, `normalizeNotificationPreferences`, `readNotificationPreferences`, `saveNotificationPreferences`, `extractDispatchableAlerts`, `getNewlyTriggeredAlerts`, `playAlertSound`, `triggerDeviceVibration`, `getNotificationPermissionState`, `requestSystemNotificationPermission`, `showSystemNotification`, `urlBase64ToUint8Array`, `subscribeToWebPush`, `isStandalonePwa`, `isIosDevice`
- **`reminders-engine.ts`**:
  - Types: `ReminderPriority`, `ReminderTargetShift`, `ReminderActionTarget`, `ManualReminder`, `AutoReminder`, `SuggestedReminder`, `NotificationsTabId`, `NotificationsSummary`
  - Functions: `normalizeManualReminders`, `rollOverManualReminders`, `normalizeDismissedSuggestions`, `getNextShiftAndDate`, `createManualReminder`, `toggleManualReminder`, `deleteManualReminder`, `getVisibleManualReminders`, `buildAutomaticReminders`, `buildSuggestedReminders`, `buildNotificationsSummary`, `getDefaultNotificationsTab`
- **`timeline-blocks.ts`**:
  - Types: `NavTabId`, `TimelineBlockId`, `TimelineBlock`, `TimelineStepState`
  - Constants: `TIMELINE_BLOCKS`
  - Functions: `getGreetingForHour`, `getTimelineBlockForHour`, `getTimelineBlockForMinutes`, `resolveTimelineBlocks`, `getGroupProgress`, `getTemperaturesProgress`, `getFirstIncompleteStepId`, `getNextIncompleteStepId`, `advanceOpenStepsOnCompletion`
- **`audit-history.ts`**:
  - Types: `AuditHistoryFilter`, `EquipmentReincidence`, `AuditHistorySummary`
  - Functions: `createDefaultAuditFilter`, `extractRecordDateKey`, `extractEquipmentNameFromOutOfRange`, `extractReadingFromOutOfRange`, `recordHasIncident`, `filterAuditHistory`, `computeEquipmentReincidence`, `summarizeAuditHistory`, `buildAuditRangeReport`
- **`local-dev-mode.ts`**:
  - Types: `LocalDevRole`, `LocalSaveResult`
  - Constants: `SCHEDULE_STORAGE_KEY`, `LOCAL_DEV_ROLE_STORAGE_KEY`, `PENDING_SYNC_STORAGE_KEY`, `CACHED_KITCHEN_STORAGE_KEY`, `LOCAL_DEV_USER`, `LOCAL_DEV_SOUS_CHEF_USER`, `LOCAL_DEV_KITCHEN`, `LOCAL_DEV_ACCESS_LOGS`
  - Functions: `isLocalDevMode`, `getLocalDevRole`, `setLocalDevRole`, `getLocalDevUser`, `readLocalSchedule`, `stripHistoryPhotosForLocalCache`, `saveLocalDevState`, `readPendingSyncFlag`, `writePendingSyncFlag`, `readCachedKitchen`, `writeCachedKitchen`
- **`utils.ts`**:
  - Functions: `cn`

## Invariants
- **Checklist draft versioning (`appcc-data.ts:migrateCleaningChecks`, `appcc-data.ts:createEmptyDraft`, `kitchen-sync.ts:normalizeDraftForDay`)**: Drafts are normalized to `checksVersion: 3`. Older versions (`< 2` and `< 3`) remap or clear changed checklist keys without transferring a completed tick to an unrelated task.
- **Date rollover preservation (`kitchen-sync.ts:normalizeDraftForDay`, `appcc-data.ts:rollOverFryers`, `appcc-data.ts:rollOverBuffetOpening`)**: When `parsed.dateKey !== todayKey`, daily temperatures, checks, quality readings, and `ordersDone` reset to an empty draft for `todayKey`, while `fryerLimit`, `jars`, `showCookingCleaning`, fryer equipment/oil-change dates (`lastChange`, `nextChange`), and `buffetOpening.season` are preserved.
- **Sign-off temperature validation (`appcc-data.ts:validateSignOff`)**: If any camera (`getOutOfRangeCameras`) or quality buffet reading (`getQualityOutOfRange`) is `"fuera"`, sign-off fails unless `tieneFoto` is `true` and `accion.trim().length > 0`.
- **Quality temperature spec reuse (`appcc-data.ts:getQualityTemperatureSpecs`)**: Quality cold/hot readings reuse the `t13` (`Buffet Frío`) and `t14` (`Buffet Caliente`) ranges from `CAMARAS` while storing readings independently per `QualityShift` (`"manana"`, `"tarde"`, `"noche"`).
- **Fryer oil-change cadence (`appcc-data.ts:isOilChangeDay`, `appcc-data.ts:getFryerStatus`)**: Scheduled oil-change days are Thursday (`4`) and Sunday (`0`), and polar percentage thresholds flag warning from `14%` and mandatory change at `limit` (default `"20"`).
- **Show cooking cleaning cadence (`appcc-data.ts:SHOW_COOKING_CLEANING_DAYS`)**: Default cleaning interval is `15` days when `nextCleaning` is not explicitly set.
- **Schedule date keys and overrides (`kitchen-schedule.ts:normalizeSchedule`, `kitchen-schedule.ts:resolveDaySchedule`)**: Override keys must match `YYYY-MM-DD`, weekdays are deduplicated integers `0..6`, and `resolveDaySchedule` defaults shifts to `"segundo"` only when `"segundo"` is the sole working chef.
- **Admin access check (`kitchen-sync.ts:isKitchenMainAdmin`)**: Main admin status holds only when `kitchen.createdBy === userId`.
- **Stable checklist keys and camera bounds (`kitchen-config.ts:resolveChecklistGroups`, `kitchen-config.ts:normalizeKitchenConfig`)**: Built-in tasks preserve stable `itemKeys` (`${group.id}:${idx}`), custom tasks prefix `"custom:"`, and custom cameras prefix `"custom_cam:"` with `min < max` in `[-60, 150]`.
- **Periodic cadence & reminder rules (`periodic-tasks.ts:PERIODIC_UPCOMING_WINDOW_DAYS`, `reminders-engine.ts:buildAutomaticReminders`, `timeline-blocks.ts:resolveTimelineBlocks`)**: Upcoming periodic window is `2` days; periodic groups are always forced into `"tarde_revision"` in `resolveTimelineBlocks`; `buildAutomaticReminders` suppresses `"auto-show-cooking"` when `"checkQuincenal:4"` is emitted.
- **Suppliers log cap (`suppliers-data.ts:normalizeSuppliersState`)**: Caps `purchaseLog` at `MAX_PURCHASE_LOG_ENTRIES` (`300`) and validates amounts in `[0, 1_000_000]`.
- **Local dev mode gate (`local-dev-mode.ts:isLocalDevMode`)**: Active only when `import.meta.env.DEV && import.meta.env.MODE !== "test" && import.meta.env["VITE_LOCAL_DEV"] === "true"`.
- **Error capture TTL and bounds (`error-capture.ts:consumeLastCapturedError`, `error-capture.ts:describeError`)**: `lastCapturedError` expires after `TTL_MS` (`5_000` ms) and is cleared on read; `describeError` traverses at most `CAUSE_DEPTH_LIMIT` (`5`) causes and truncates output to `DESCRIPTION_LENGTH_LIMIT` (`8_000`) characters.

## Side Effects
- **Supabase RPC, database queries, and auth (`kitchen-sync.ts`)**:
  - Reads `kitchens` (`fetchUserKitchen`), `kitchen_access_logs` (`fetchKitchenAccessLogs`), and `kitchen_state` (`fetchKitchenState`).
  - Inserts into `kitchen_access_logs` (`logKitchenAccess`), updates `kitchen_state` (`saveKitchenState`), and invokes RPCs `create_kitchen` (`createSharedKitchen`) and `join_kitchen` (`joinSharedKitchen`).
  - Cancels/clears React Query cache and calls `supabase.auth.signOut()` (`signOutCleanly`).
- **PWA notifications, audio, vibration, and push (`pwa-notifications.ts`)**:
  - Reads/writes `window.localStorage` (`"appcc_notification_prefs"`), plays synthesized Web Audio tones (`AudioContext`), triggers `navigator.vibrate`, requests `Notification.requestPermission()`, displays notifications, and subscribes via `navigator.serviceWorker.ready` / `PushManager`.
- **Local dev persistence (`local-dev-mode.ts`)**:
  - Reads/writes `window.localStorage` keys `"appcc_draft"`, `"appcc"`, `SCHEDULE_STORAGE_KEY`, and `LOCAL_DEV_ROLE_STORAGE_KEY`.
- **Global error hooks and `console.error` monkey-patch (`error-capture.ts`)**:
  - On module load, wraps `console.error` to record `Error` instances in module-level `lastCapturedError` and expand `Error` arguments with `describeError`.
  - When `globalThis.addEventListener` is a function, registers global `"error"` and `"unhandledrejection"` listeners that record thrown values.
- **Editor telemetry forwarding (`lovable-error-reporting.ts:reportLovableError`)**:
  - When `window` is defined, invokes optional `window.__lovableEvents?.captureException` and `window.__lovableReportRuntimeError` hooks.

## Verification
- Run: `npm test`
