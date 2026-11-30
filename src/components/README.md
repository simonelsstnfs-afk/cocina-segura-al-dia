# Application Components (`src/components`)

## Overview
Domain-specific React UI components for the APPCC kitchen safety, quality control, fryer/jar tracking, show-cooking cleaning schedule, team shift roster, supplier orders, shared kitchen onboarding, and administrator monitoring views. Components receive state and callbacks via props and delegate domain calculations to `@/lib/appcc-data`, `@/lib/kitchen-schedule`, and `@/lib/kitchen-orders`.

## Interface
- `AppccAdminPanel.tsx`: `AppccAdminPanel` — Renders administrator-only access logs (`KitchenAccessLog[]`) and private pending-work summaries (`AdminPendingWorkSummary`) for shifts, quality/openings, personnel/EPIs, and kitchen orders.
- `AppccAuditHistoryView.tsx`: `AppccAuditHistoryView` — Full Sanidad audit view accessible from `Control`: 7/30-day equipment reincidence detection, date-range/shift/incident/camera filters, enlarged photo evidence modal (with `Escape` key dismissal), and range `.txt` report export.
- `AppccChecklistAccordion.tsx`: `AppccChecklistAccordion` — Renders rounded emerald-on-complete / white-on-pending Inbox-Zero checklist cards with optional `timeBadge`, tactile rounded row toggles, and controlled `isOpen`/`onToggleOpen` or auto-collapse modes.
- `AppccControlTab.tsx`: `AppccControlTab` — Renders sync status and offline pending-sync retry banner, incident photo summary (linked to `IncidentModal`), shift signer selection, **Histórico y Auditoría para Sanidad** trigger (`AppccAuditHistoryView`), shared shift sign-offs and recent history, conditional **Personalizar Cocina** trigger & `AppccAdminPanel` (when `isMainAdmin` is true), Sanidad report export, shift sign-off trigger, shared kitchen invite/sign-out controls, **App en móvil y notificaciones (PWA)** card (install prompt/iOS guide, sound/vibration/critical toggles, test button), and local role simulator card when `localDevRole` is provided.
- `AppccFryers.tsx`: `AppccFryers` — Renders editable `fryerLimit` percentage input, configurable oil-change weekdays (`oilChangeDays`), daily fryer oil filtering checkboxes, polar component percentage inputs (`warningPolars`), oil-change date inputs, status badges via `getFryerStatus`, and an add-fryer button via `createFryer`.
- `AppccJars.tsx`: `AppccJars` — Renders spice/salt/sugar jar periodic change tracking (`lastChange`, `intervalDays`), a mark-done-today button, and status output via `getJarsStatus`.
- `AppccKitchenOrders.tsx`: `AppccKitchenOrders` — Renders today's scheduled supplier orders (`getOrdersForDate` with optional custom `rules`), direct `Abrir Proveedores` jump, and a collapsible weekly schedule.
- `SuppliersWorkspace.tsx`: `SuppliersWorkspace` — Dedicated 360° internal workspace in `Zonas -> proveeedores` (excluded from Sanidad) with 3 tabs: `Hacer Pedido` (catalog builder + WhatsApp/clipboard dispatch), `Proveedores` (admin supplier directory, WhatsApp phones, days/deadlines, reusable product catalogs), and `Economía` (monthly/7d spend, budget tracking, invoice/albarán reconciliation, CSV export).
- `AppccPeriodicTasksPanel.tsx`: `AppccPeriodicTasksPanel` — Renders urgent/upcoming weekly, fortnightly, and monthly tasks in `timeline` mode and full 14-task cadence management (`lastDoneDate`, `nextDueDate`, `lastDoneBy`, 1-tap done) in `zones` mode.
- `NotificationsDrawerModal.tsx`: `NotificationsDrawerModal` — Global Centro de Avisos y Relevo modal (opened from header bell or Mi Turno summary bar) with quick sound/notification permission/test bar and 3 tabs: `Urgente`, `Relevo` (Jefe↔Segundo handover form + 1-tap smart suggestions), and `Cadencias` (grouped 7/15/30d tasks).
- `AppccQuality.tsx`: `AppccQuality` — Renders dynamic service schedules resolved from `kitchenConfig.serviceSchedules` (optional Verano/Invierno toggle gated by `seasonalEnabled`), staff dining opening checks (respecting `kitchenConfig.hotelOps`), out-of-range temperature alert banner, and per-shift (`manana`, `tarde`, `noche` with customizable labels, active service schedule badge, temperature toggles, and custom checks) quality checks and temperature inputs.
- `AppccShowCookingSchedule.tsx`: `AppccShowCookingSchedule` — Renders the 15-day show-cooking cleaning schedule (`lastCleaning`, `nextCleaning`), auto-calculating next due date via `addDaysToDateKey` and status via `getShowCookingCleaningStatus`.
- `AppccTeamSchedule.tsx`: `AppccTeamSchedule` — Renders weekly default days-off toggles (`toggleWeekdayOff`), editable chef names, a 14-day (plus custom date) roster view (`resolveDaySchedule`), day swap (`swapDayBetweenChefs`), per-shift chef overrides (`setDayShiftChef`), and day notes (`setDayNote`, `clearDayOverride`).
- `AppccTemperaturesSection.tsx`: `AppccTemperaturesSection` — Renders the 18-camera (`CAMARAS`) temperature inputs, minus-sign toggle, range badges, and out-of-range alert banner opening `IncidentModal`.
- `BottomNavigationBar.tsx`: `BottomNavigationBar` — Fixed 5-slot thumb-zone navigation bar (`Mi Turno`, `Zonas`, central `Incidencia` camera FAB, `Equipo`, `Control`).
- `IncidentModal.tsx`: `IncidentModal` — Global incident evidence modal with camera/gallery image compression (`maxSide` 720, JPEG 0.72), input value reset & `FileReader.onerror` handling for reliable same-file re-selection, preview/clear, and corrective action note.
- `KitchenCustomizationView.tsx`: `KitchenCustomizationView` — Admin-only zero-noise customization shell (`⚙️` in header or from `Control`) with 4 tabs delegated to `./customization/`: `Tareas` (`TasksAndBlocksTab`: create/configure/delete custom blocks, inline task CRUD with optional `scheduledTime`, 1-tap `🔔` task alerts), `Avisos` (`AlertsConfigTab`: configurable system auto-alerts + chronologically sorted task/block/service-linked auto-silencing or general reminders), `Horarios` (`SchedulesConfigTab`: toggleable/overlapping 24h timeline shift windows + 1-tap hotel 3-shift preset + unified service schedules & optional seasonal mode), and `Hotel` (`HotelAndCamerasTab`: collapsed accordions for buffet quality, cameras, fryers, and hotel modules).
- Subdirectories:
  - `customization/` (`TasksAndBlocksTab.tsx`, `AlertsConfigTab.tsx`, `SchedulesConfigTab.tsx`, `HotelAndCamerasTab.tsx`, `shared.ts`) — Modular customization tabs for `KitchenCustomizationView`.
- `KitchenSetupCard.tsx`: `KitchenSetupCard` — Renders onboarding cards to join an existing shared kitchen by invite code (`onJoinKitchen`) or create a new shared kitchen (`onCreateKitchen`), plus sign-out (`onSignOut`).
- `TeamHubTab.tsx`: `TeamHubTab` — Unifies daily chef briefing, `AppccTeamSchedule`, and personnel/EPI checklists.
- `TimelineAssistant.tsx`: `TimelineAssistant` — Proactive time-window assistant supporting enabled/overlapping shift tabs (`● En curso` on all active overlapping shifts), chronologically sorted accordions without fallback hour noise, at most 1 compact contextual notice line, sequential "step-by-step" guided accordions (first incomplete open, auto-advance on completion, manual toggle preserved), inline shift quality (`qualityHintShift` with resolved service hours), and persistent collapsed periodic tasks.
- `ZonesExplorer.tsx`: `ZoneId`, `ZonesExplorer` — Unrestricted area card dashboard driven by active timeline shifts (`manana`, `mediodia`, `tarde`, `cierre` mapped via `getZoneIdForBlockId`/`getBlockIdForZoneId`, plus `periodicas`, `calidad`, `freidoras`, `proveedores`, `personal`) and full zone views.
- Subdirectories:
  - [UI Primitives](./ui/README.md) — Reusable shadcn/ui and Radix UI primitives.

## Invariants
- `[AppccAdminPanel.tsx:AppccAdminPanel]` / `[AppccControlTab.tsx:AppccControlTab]` `AppccAdminPanel`, `PERSONALIZAR COCINA`, `inviteCode` block, and `cuenta` visibility are gated on `isMainAdmin`; `accessLogs` are capped to the first `10` entries and per-shift pending items to `3`.
- `[AppccAuditHistoryView.tsx:AppccAuditHistoryView]` Initializes with `createDefaultAuditFilter(todayKey, 30)` and `reincidenceWindow = 30`; disables range export when `filteredRecords.length === 0`.
- `[AppccTemperaturesSection.tsx]`, `[AppccQuality.tsx]`, `[AppccFryers.tsx]` Sanitize temperature and polar inputs with `sanitizeTemperatureInput` (`@/lib/appcc-data`); `[AppccJars.tsx]` strips non-digits and caps `intervalDays` at 3 characters (`[0-9]{0,3}`).
- `[AppccFryers.tsx]`, `[AppccJars.tsx]`, `[AppccShowCookingSchedule.tsx]`, `[AppccPeriodicTasksPanel.tsx]` Constrain `max` on date inputs to `dateKey` when `dateKey` is non-empty.
- `[KitchenSetupCard.tsx:handleJoin]` Trims and uppercases invite codes before calling `onJoinKitchen` and rejects codes shorter than 4 characters.
- `[IncidentModal.tsx:compressImageFile]` Resizes uploaded images to `maxSide = 720` and JPEG quality `0.72`, falling back to raw `FileReader` data URL on canvas/image error.
- `[TimelineAssistant.tsx:NUMERIC_STEP_IDS]` Debounces auto-advance on `"temperatures"` and `"fryers"` by `1000ms`; excludes periodic groups from daily block steps (`!isPeriodicGroupId(g.id)`).
- `[SuppliersWorkspace.tsx:SuppliersWorkspace]` Gates the `economia` tab and supplier/catalog CRUD on `isMainAdmin`, and caps rendered purchase log entries at `40`.
- `[KitchenCustomizationView.tsx:KitchenCustomizationView]` Constrains camera bounds to `[-60, 150]` (`min < max`), periodic intervals to `[1, 365]`, alert offsets to `[-360, 360]`, and alert windows to `[5, 720]` minutes.

## Side Effects
- `[IncidentModal.tsx:compressImageFile]` Reads selected image files via `FileReader` and creates an offscreen `<canvas>` (`document.createElement("canvas")`) to downscale images before invoking `onFotoSelected`.
- `[SuppliersWorkspace.tsx]` Opens WhatsApp via `window.open(..., "_blank", "noopener,noreferrer")`, copies order messages via `navigator.clipboard.writeText`, and exports CSVs via `URL.createObjectURL` + programmatic `<a>` download.
- `[KitchenSetupCard.tsx]` Triggers `sonner` toast notifications (`toast.success`, `toast.error`) on kitchen creation/join outcomes and validation errors.
- `[AppccFryers.tsx]` Calls `crypto.randomUUID()` when creating a new fryer record.
- `[TimelineAssistant.tsx]` Registers and cleans up `window.setTimeout` (`1000ms`) handles for numeric step auto-advance.

## Verification
- Run: `npm test`
