# `src/lib`

## Overview
Core domain logic, standalone REST/SSE synchronization helpers, cookie session client, error-capture utilities, and UI class-name helpers for `cocina-segura-al-dia`. Pure domain rules for APPCC food-safety controls (`appcc-data.ts`), chef scheduling (`kitchen-schedule.ts`), and supplier orders (`kitchen-orders.ts`) are separated from API persistence (`kitchen-sync.ts`, `auth-client.ts`, `offline-cache.ts`) and runtime error handling (`error-capture.ts`, `error-page.ts`).

## Interface
- **`appcc-data.ts`**:
  - Types: `ShiftId`, `CameraSpec`, `ChecklistGroup`, `SavedShiftRecord`, `BuffetSeason`, `BuffetOpeningRecord`, `ResolvedBuffetOpeningItem`, `ResolvedStaffDiningItem`, `QualityShift`, `QualityShiftRecord`, `QualityRecord`, `FryerRecord`, `JarsRecord`, `ShowCookingCleaningRecord`, `DailyDraft`, `TempStatus`, `AdminShiftSummary`, `AdminPendingWorkSummary`, `KitchenConfig`, `CustomChecklistGroupDefinition`, `ConfigQualityServiceId`, `QualityServiceConfig`, `QualityCheckConfigItem`, `HotelOperationsConfig`, `ServiceScheduleId`
  - Constants: `BUFFET_SEASON_LABELS`, `BUFFET_OPENING_ITEMS`, `STAFF_DINING_OPENING_ITEMS`, `QUALITY_SHIFTS`, `QUALITY_CHECKS`, `SHOW_COOKING_CLEANING_DAYS`, `CAMARAS`, `CHECKLIST_GROUPS`, `SHIFT_LABELS`, `TOTAL_CHECKBOXES`, `TOTAL_ITEMS`
  - Functions: `createEmptyBuffetOpening`, `normalizeBuffetOpening`, `rollOverBuffetOpening`, `calculateBuffetOpeningProgress`, `resolveBuffetOpeningItems`, `resolveStaffDiningItems`, `formatBuffetOpeningReport`, `createEmptyQuality`, `normalizeQuality`, `isQualityCheckDone`, `getQualityTemperatureSpecs`, `getQualityOutOfRange`, `calculateQualityProgress`, `formatQualityReport`, `createFryer`, `parsePolarPercentage`, `getFryerStatus`, `normalizeFryers`, `rollOverFryers`, `formatFryerReport`, `isOilChangeDay`, `getNextOilChangeDay`, `createEmptyJars`, `normalizeJars`, `formatJarsReport`, `parseIntervalDays`, `parseDateKey`, `addDaysToDateKey`, `daysBetweenDateKeys`, `getJarsNextChange`, `getJarsStatus`, `createEmptyShowCookingCleaning`, `normalizeShowCookingCleaning`, `formatShowCookingReport`, `getShowCookingNextCleaning`, `getShowCookingCleaningStatus`, `migrateCleaningChecks`, `checkItemKey`, `getGroupItemKey`, `sanitizeTemperatureInput`, `toggleTemperatureSign`, `evaluateTemperature`, `getOutOfRangeCameras`, `calculateProgress`, `validateSignOff`, `buildSanidadReport`, `getLocalDateKey`, `createEmptyDraft`, `createDefaultKitchenConfig`, `normalizeKitchenConfig`, `getPendingControls`, `getPendingPersonalControls`, `buildAdminPendingSummary`, `findDuplicateChecklistItems`
  - Re-exports: Barrel re-exports from `suppliers-data.ts` (`createDefaultSuppliersState`, `normalizeSuppliersState`, `SuppliersWorkspaceState`), `periodic-tasks.ts` (`PERIODIC_GROUP_META`, `PERIODIC_UPCOMING_WINDOW_DAYS`, `createEmptyPeriodicTasks`, `evaluatePeriodicTask`, `evaluatePeriodicTasks`, `formatPeriodicTasksReport`, `getDueOrUpcomingPeriodicTasks`, `getPeriodicTaskSpecsFromGroups`, `isPeriodicGroupId`, `markPeriodicTaskDone`, `normalizePeriodicTasks`, `setPeriodicTaskLastDone`, `EvaluatedPeriodicTask`, `PeriodicCadence`, `PeriodicGroupId`, `PeriodicStatusKind`, `PeriodicTaskRecord`, `PeriodicTaskSpec`, `PeriodicTasksMap`), and `kitchen-config.ts` (`hotelOps`, service/block schedule, and task-hour helpers: `createDefaultHotelOps`, `normalizeHotelOps`, `getQualityServiceForBlock`, `getActiveQualityChecks`, `getActiveServiceSchedule`, `getEffectiveBlockSchedule`, `getEnabledBlockIds`, `formatOilChangeDaysLabel`, `getTaskScheduledTime`, `DEFAULT_QUALITY_SERVICES`, `DEFAULT_QUALITY_CHECK_ITEMS`).
- **`kitchen-config.ts`**:
  - Types: `ConfigShiftId`, `ConfigGroupShift`, `ConfigTimelineBlockId`, `TaskCadenceKind`, `CustomReminderAnchor`, `ConfigAlertPriority`, `ConfigAlertTarget`, `CustomChecklistGroupDefinition`, `CustomTaskDefinition`, `BuiltInTaskOverride`, `GroupOverride`, `BlockScheduleOverride`, `EffectiveBlockSchedule`, `ServiceTimeConfig`, `ServiceScheduleId`, `ServiceScheduleEntry`, `ServiceSchedulesConfig`, `AlertSettingsConfig`, `CustomAlertServiceId`, `CustomAlertRule`, `CameraOverride`, `CustomCameraDefinition`, `ResolvableCameraSpec`, `ConfigQualityServiceId`, `QualityServiceConfig`, `QualityCheckConfigItem`, `HotelOperationsConfig`, `KitchenConfig`, `ResolvedServiceHours`, `ResolvableChecklistGroup`, `ResolvedChecklistGroup`
  - Constants: `DEFAULT_SERVICE_TIMES`, `DEFAULT_SERVICE_SCHEDULES`, `DEFAULT_ALERT_SETTINGS`, `DEFAULT_BLOCK_SCHEDULES`, `HOTEL_3_SHIFTS_PRESET_SCHEDULES`, `TIMELINE_BLOCK_IDS`, `TIMELINE_BLOCK_SHORT_LABELS`, `TIMELINE_BLOCK_LABELS`, `ANCHOR_LABELS`, `ALERT_TARGET_LABELS`, `CAMERA_RANGE_PRESETS`, `DEFAULT_QUALITY_SERVICES`, `DEFAULT_QUALITY_CHECK_ITEMS`
  - Functions: `createDefaultHotelOps`, `normalizeHotelOps`, `getQualityServiceForBlock`, `getActiveQualityChecks`, `formatOilChangeDaysLabel`, `getTaskScheduledTime`, `deriveGroupShiftFromBlockIds`, `createDefaultServiceSchedules`, `createDefaultAlertSettings`, `createDefaultKitchenConfig`, `parseHHMMToMinutes`, `formatMinutesAsHHMM`, `formatBlockTimeWindow`, `cadenceToPeriodicGroupId`, `normalizeKitchenConfig`, `resolveChecklistGroups`, `resolveCameras`, `getEffectiveBlockSchedule`, `getEnabledBlockIds`, `updateServiceSchedule`, `getActiveServiceSchedule`, `getGroupScheduledTime`, `validateServiceWithinBlock`, `resolveAlertRuleTriggerMinutes`, `isMinutesInsideWindow`, `isMinutesInBlockRange`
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
  - Functions: `formatWeekdaysSummary`, `createDefaultSuppliersState`, `normalizeSuppliersState`, `redactSuppliersStateForNonAdmin`, `mergeSuppliersStateForNonAdmin`, `supplierProfilesToOrderRules`, `sanitizeWhatsAppPhone`, `calculateOrderEstimatedTotal`, `buildWhatsAppOrderMessage`, `buildWhatsAppUrl`, `computeEconomicSummary`, `buildPurchasesCsv`
- **`date-keys.ts`**:
  - Functions: `parseDateKeyStrict`, `isValidDateKey`, `formatDateKeyLocal`, `addDaysToDateKeyStrict`, `daysBetweenDateKeysStrict`, `getWeekdayFromDateKeyStrict`
- **`kitchen-sync.ts`**:
  - Types & Errors: `KitchenInfo`, `KitchenMember`, `AccessEventType`, `KitchenAccessLog`, `KitchenRemoteState`, `KitchenSyncConflictError`
  - Functions: `formatUserIdentity`, `normalizeDraftForDay`, `normalizeHistoryList`, `applyPeriodicTaskLastDoneToDraft`, `applyJarsUpdateToDraft`, `applyShowCookingUpdateToDraft`, `mergeShiftHistories`, `mergeDailyDrafts`, `sanitizeDraftForNonAdminRead`, `reconcileNonAdminDraftUpdate`, `fetchUserKitchen`, `fetchKitchenById`, `isKitchenMainAdmin`, `logKitchenAccess`, `fetchKitchenAccessLogs`, `createSharedKitchen`, `joinSharedKitchen`, `fetchKitchenState`, `fetchKitchenDailyRecords`, `uploadIncidentPhoto`, `saveKitchenState`, `fetchKitchenMembers`, `adminCreateKitchenMember`, `adminResetMemberPassword`, `adminUpdateKitchenMember`, `adminRemoveKitchenMember`, `adminRotateInviteCode`, `signOutCleanly`
- **`daily-archive.ts`**:
  - Types: `DailyRecordGroupSnapshot`, `DailyArchiveRecord`
  - Functions: `buildDailyArchiveSnapshot`, `hasDailyArchiveActivity`, `normalizeDailyArchiveRecord`, `buildOnDemandSanidadReport`, `buildOnDemandSanidadCsv`
- **`auth-client.ts`**:
  - Types & Constants: `AppUser`, `AuthConfig`, `UserSessionInfo`, `AUTH_CHANGE_EVENT`
  - Functions: `fetchAuthConfig`, `fetchCurrentUser`, `signInWithPassword`, `signUpWithPassword`, `changeOwnPassword`, `fetchActiveSessions`, `revokeOtherSessions`, `fetchRecoveryCodesStatus`, `regenerateRecoveryCodes`, `recoverAccountWithCode`, `signOutAccount`
- **`error-capture.ts`**:
  - Functions: `describeError`, `consumeLastCapturedError`
- **`dev-telemetry.ts`**:
  - Types: `ClientTelemetryLevel`, `ClientTelemetryInput`
  - Functions: `reportClientTelemetry`, `installGlobalTelemetryListeners`, `resetClientTelemetryForTests` (fire-and-forget `POST /api/telemetry` collector with browser noise filter, 30s deduplication, 10/min cap, and offline queue flush on `online`, 100% invisible in UI)
- **`error-page.ts`**:
  - Functions: `renderErrorPage`
- **`periodic-tasks.ts`**:
  - Types: `PeriodicGroupId`, `PeriodicCadence`, `PeriodicStatusKind`, `PeriodicTaskRecord`, `PeriodicTasksMap`, `PeriodicTaskSpec`, `PeriodicGroupInput`, `EvaluatedPeriodicTask`
  - Constants: `PERIODIC_UPCOMING_WINDOW_DAYS`, `PERIODIC_GROUP_META`
  - Functions: `isPeriodicGroupId`, `createEmptyPeriodicTasks`, `normalizePeriodicTasks`, `getPeriodicTaskSpecsFromGroups`, `evaluatePeriodicTask`, `evaluatePeriodicTasks`, `getDueOrUpcomingPeriodicTasks`, `markPeriodicTaskDone`, `setPeriodicTaskLastDone`, `formatPeriodicTasksReport`
- **`pwa-notifications.ts`**:
  - Types: `NotificationPreferences`, `DispatchableAlert`, `NotificationPermissionState`, `NotificationLaunchTarget`, `PushDispatchSubscription`, `PlannedPushMessage`
  - Constants: `NOTIFICATION_PREFS_STORAGE_KEY`
  - Functions: `createDefaultNotificationPreferences`, `normalizeNotificationPreferences`, `readNotificationPreferences`, `saveNotificationPreferences`, `extractDispatchableAlerts`, `getNewlyTriggeredAlerts`, `playAlertSound`, `triggerDeviceVibration`, `getNotificationPermissionState`, `requestSystemNotificationPermission`, `showSystemNotification`, `urlBase64ToUint8Array`, `subscribeToWebPush`, `unsubscribeFromWebPush`, `isStandalonePwa`, `isIosDevice`, `buildNotificationTargetUrl`, `parseNotificationLaunchUrl`, `buildPushDispatchPlan`
- **`reminders-engine.ts`**:
  - Types: `ReminderPriority`, `ReminderTargetShift`, `ReminderActionTarget`, `ManualReminder`, `AutoReminder`, `SuggestedReminder`, `NotificationsTabId`, `NotificationsSummary`
  - Functions: `normalizeManualReminders`, `rollOverManualReminders`, `normalizeDismissedSuggestions`, `getNextShiftAndDate`, `createManualReminder`, `toggleManualReminder`, `deleteManualReminder`, `getVisibleManualReminders`, `buildAutomaticReminders`, `buildSuggestedReminders`, `buildNotificationsSummary`, `getDefaultNotificationsTab`
- **`timeline-blocks.ts`**:
  - Types: `NavTabId`, `TimelineBlockId`, `ShiftZoneId`, `TimelineBlock`, `TimelineStepState`
  - Constants: `TIMELINE_BLOCKS`
  - Functions: `getGreetingForHour`, `getTimelineBlockForHour`, `getEnabledTimelineBlocks`, `getBlockIdForZoneId`, `getZoneIdForBlockId`, `getGroupsForTimelineBlock`, `getUnassignedDailyGroups`, `getMatchingTimelineBlocks`, `getTimelineBlockForMinutes`, `resolveTimelineBlocks`, `sortGroupsChronologicallyForBlock`, `getBlockOverlapPairs`, `getGroupProgress`, `getTemperaturesProgress`, `getFirstIncompleteStepId`, `getNextIncompleteStepId`, `advanceOpenStepsOnCompletion`
- **`audit-history.ts`**:
  - Types: `AuditHistoryFilter`, `EquipmentReincidence`, `AuditHistorySummary`
  - Functions: `createDefaultAuditFilter`, `extractRecordDateKey`, `extractEquipmentNameFromOutOfRange`, `extractReadingFromOutOfRange`, `recordHasIncident`, `filterAuditHistory`, `computeEquipmentReincidence`, `summarizeAuditHistory`, `buildAuditRangeReport`
- **`offline-cache.ts`**:
  - Types: `CachedUser`, `LocalSaveResult`
  - Constants: `SCHEDULE_STORAGE_KEY`, `PENDING_SYNC_STORAGE_KEY`, `LAST_SYNCED_DRAFT_STORAGE_KEY`, `CACHED_KITCHEN_STORAGE_KEY`, `CACHED_USER_STORAGE_KEY`
  - Functions: `readLocalSchedule`, `stripHistoryPhotosForLocalCache`, `saveLocalCacheState`, `readPendingSyncFlag`, `writePendingSyncFlag`, `readCachedKitchen`, `writeCachedKitchen`, `readCachedUser`, `writeCachedUser`, `readLastSyncedDraft`, `writeLastSyncedDraft`, `clearAllLocalSessionCaches`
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
- **Admin access check (`kitchen-sync.ts:isKitchenMainAdmin`)**: Main admin status holds when `kitchen.memberRole === "admin"`, falling back to `kitchen.createdBy === userId` when `memberRole` is absent. Non-admin reads and updates redact pricing/budgets and reconcile customization locks via `sanitizeDraftForNonAdminRead`, `reconcileNonAdminDraftUpdate`, `redactSuppliersStateForNonAdmin`, and `mergeSuppliersStateForNonAdmin`.
- **Stable checklist keys and camera bounds (`kitchen-config.ts:resolveChecklistGroups`, `kitchen-config.ts:normalizeKitchenConfig`)**: Built-in tasks preserve stable `itemKeys` (`${group.id}:${idx}`), custom tasks prefix `"custom:"`, and custom cameras prefix `"custom_cam:"` with `min < max` in `[-60, 150]`.
- **Periodic cadence & reminder rules (`periodic-tasks.ts:PERIODIC_UPCOMING_WINDOW_DAYS`, `reminders-engine.ts:buildAutomaticReminders`, `timeline-blocks.ts:resolveTimelineBlocks`)**: Upcoming periodic window is `2` days; periodic groups are always forced into `"tarde_revision"` in `resolveTimelineBlocks`; `buildAutomaticReminders` suppresses `"auto-show-cooking"` when `"checkQuincenal:4"` is emitted.
- **Suppliers log cap (`suppliers-data.ts:normalizeSuppliersState`)**: Caps `purchaseLog` at `MAX_PURCHASE_LOG_ENTRIES` (`300`) and validates amounts in `[0, 1_000_000]`.
- **API queries, auth, uploads, and user management (`kitchen-sync.ts`, `auth-client.ts`)**:
  - Talks via `fetch(..., { credentials: "include" })` to `/api/auth/*`, `/api/kitchen/*`, and `/api/uploads`.
  - Automatically promotes offline Base64 incident images (`data:image/...`) to `/api/uploads/...` during `saveKitchenState`.
  - Clears React Query cache and invokes `/api/auth/logout` (`signOutCleanly`).
- **PWA notifications, audio, vibration, and push (`pwa-notifications.ts`)**:
  - Reads/writes `window.localStorage` (`"appcc_notification_prefs"`), plays synthesized Web Audio tones (`AudioContext`), triggers `navigator.vibrate`, requests `Notification.requestPermission()`, displays notifications, and subscribes via `navigator.serviceWorker.ready` / `PushManager`.
- **Offline cache persistence (`offline-cache.ts`)**:
  - Reads/writes `window.localStorage` keys `"appcc_draft"`, `"appcc"`, `SCHEDULE_STORAGE_KEY`, `PENDING_SYNC_STORAGE_KEY`, `CACHED_KITCHEN_STORAGE_KEY`, and `CACHED_USER_STORAGE_KEY`.
- **Global error hooks and `console.error` monkey-patch (`error-capture.ts`)**:
  - On module load, wraps `console.error` to record `Error` instances in module-level `lastCapturedError` and expand `Error` arguments with `describeError`.
  - When `globalThis.addEventListener` is a function, registers global `"error"` and `"unhandledrejection"` listeners that record thrown values.

## Verification
- Run: `npm test`
