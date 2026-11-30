# Reglas del Proyecto — Cocina Segura al Día (Autoalojado en VPS Hostinger)

> [!IMPORTANT]
> Este proyecto se desarrolla de forma **independiente en local** con destino de producción **autoalojado en VPS de Hostinger**. Ya **no** se sincroniza con Lovable.

## Propiedad y Límites Técnicos
- **Base de datos y migraciones (`drizzle/`):** Propiedad total del proyecto; se pueden añadir y editar esquemas y migraciones SQL en local para PostgreSQL / Supabase Self-Hosted.
- **Integraciones y build (`src/integrations/`, `vite.config.ts`):** Se pueden refactorizar o desacoplar de `@lovable.dev/*` cuando corresponda según `ROADMAP.md` (Hito 6).
- **Único archivo autogenerado que no se edita a mano:** `src/routeTree.gen.ts` (lo regenera automáticamente `@tanstack/router-plugin` al ejecutar Vite).
- **Secretos:** Nunca guardar credenciales, tokens ni claves reales en el repositorio; usar siempre `.env` / `.env.local` (ignorados por Git) y variables de entorno en el VPS.

## Project Architecture
- Keep APPCC rules in `src/lib/appcc-data.ts`, chef schedule rules in `src/lib/kitchen-schedule.ts`, and supplier order rules in `src/lib/kitchen-orders.ts` as pure unit-testable functions; gate the app under `src/routes/_authenticated/` and persist shared daily drafts, signed shifts, and schedules in `public.kitchen_state` via `src/hooks/useSharedKitchen.ts` with Supabase Realtime sync.
- Keep fryer daily readings in the hydrated daily draft and snapshot them into signed shift records; reset daily measurements and filtering at date rollover while retaining equipment and oil-change dates, so reports preserve previous observations.
- Version persisted checklist drafts and migrate index keys whenever removing or reordering tasks; never transfer a completed mark to an unrelated task.
- Store quality controls in separate morning/afternoon/night records in the daily draft and signed snapshots; reuse buffet temperature specifications without sharing readings or cleaning progress.
- Keep personnel checklists in dedicated groups on their own tab, reusing daily draft check keys and progress without introducing a new sign-off shift; this separates staff controls from cleaning while preserving existing records.
- Log member entry/exit events in `public.kitchen_access_logs` with RLS restricting `SELECT` exclusively to `kitchens.created_by = auth.uid()` and keep private admin pending-work views gated on `kitchen.createdBy === user.id`, without storing admin timestamps in shared `kitchen_state.draft`.

---

## Archivos Esenciales del Proyecto (Mapa Vivo)

Antes de diseñar o modificar cualquier funcionalidad, ubica la capa correspondiente aquí:

### Planificación y Contratos
- `ROADMAP.md` — Hoja de ruta viva con hitos, prioridades (`P0`–`P3`), criterios de cierre (DoD), backlog dinámico y changelog. **Leer siempre al iniciar sesión.**
- `README.md` y `<dir>/README.md` — Contratos EGM (interfaces, invariantes y efectos secundarios) de cada paquete.

### Lógica de Dominio Pura (Unit-Testable en `src/lib/`)
- `src/lib/appcc-data.ts` — Fuente de verdad de los 121 controles APPCC (`CAMARAS`, `CHECKLIST_GROUPS`, `QualityRecord`, `BuffetOpeningRecord`, `FryerRecord`, `JarsRecord`, `ShowCookingCleaningRecord`, `validateSignOff`, `buildSanidadReport`, `migrateCleaningChecks`, `getPendingControls`, `buildAdminPendingSummary`).
- `src/lib/timeline-blocks.ts` — Bloques horarios del asistente (`TIMELINE_BLOCKS`, `getGreetingForHour`, `getTimelineBlockForHour`, `getGroupProgress`, `getTemperaturesProgress`).
- `src/lib/kitchen-schedule.ts` — Cuadrante de jefes, libranzas habituales, intercambios y resolución de turnos por día.
- `src/lib/kitchen-orders.ts` — Reglas de pedidos semanales a proveedores y cálculo de entregas por fecha.
- `src/lib/kitchen-sync.ts` — Normalización de borrador/rollover diario (`normalizeDraftForDay`), historial y operaciones con Supabase.
- `src/lib/local-dev-mode.ts` — Modo desarrollo offline (`isLocalDevMode()`, `LOCAL_DEV_USER`, `LOCAL_DEV_KITCHEN`, persistencia en `localStorage`), activo **solo** cuando `import.meta.env.DEV && MODE !== "test" && VITE_LOCAL_DEV === "true"`.

### Estado Compartido y Rutas
- `src/hooks/useSharedKitchen.ts` — Hook principal de sincronización (debounced cloud save, Realtime sync, fallback local y logs de acceso).
- `src/routes/_authenticated/index.tsx` — Layout principal autenticado (cabecera compacta, conmutador de vistas, `IncidentModal` global y `BottomNavigationBar`).
- `src/routes/_authenticated/route.tsx`, `src/routes/__root.tsx`, `src/routes/auth.tsx` — Guardias de sesión y shell TanStack Start.

### Componentes Principales (`src/components/`)
- `BottomNavigationBar.tsx` — Navegación fija inferior (5 ranuras: `Mi Turno`, `Zonas`, FAB `Incidencia`, `Equipo`, `Control`).
- `TimelineAssistant.tsx` — Vía A: Asistente por bloque horario con acordeones *Inbox Zero*.
- `ZonesExplorer.tsx` — Vía B: Explorador libre por zonas (`Mañana`, `Tarde`, `Cierre`, `Calidad`, `Freidoras`, `Personal`).
- `IncidentModal.tsx` — Modal global de incidencias con compresión de foto (`maxSide = 720`, JPEG `0.72`).
- `AppccTemperaturesSection.tsx` y `AppccChecklistAccordion.tsx` — Bloques reutilizables entre `TimelineAssistant` y `ZonesExplorer`.
- `TeamHubTab.tsx` y `AppccTeamSchedule.tsx` — Briefing del día, cuadrante de jefes y controles de personal/EPIs.
- `AppccControlTab.tsx` y `AppccAdminPanel.tsx` — Estado de sincronización, firmas compartidas, informe de Sanidad y panel privado de administrador.
- `AppccQuality.tsx`, `AppccFryers.tsx`, `AppccJars.tsx`, `AppccKitchenOrders.tsx`, `AppccShowCookingSchedule.tsx` — Módulos operativos específicos.

### Base de Datos y Tests
- `drizzle/migrations/0000_shared_kitchen.sql` y `0001_create_kitchen_access_logs.sql` — Esquema PostgreSQL, RLS, RPCs y Realtime.
- `src/test/` — Suite Vitest (`appcc.test.ts`, `controls-complete.test.ts`, `orders.test.ts`, `quality.test.ts`, `schedule.test.ts`, `timeline-blocks.test.ts`, `app-routing.test.tsx`).

---

## Entorno Local y Verificación (Windows / PowerShell)

- En este entorno Windows 11, `npm.ps1` está bloqueado por ExecutionPolicy y `bun` no está instalado: **usar siempre `npm.cmd` y `npx.cmd`**.
- En PowerShell 5.1, encadenar comandos con `; if ($LASTEXITCODE -eq 0) { ... }` en lugar de `&&`.
- El modo local sin Supabase se controla desde `.env.local` (`VITE_LOCAL_DEV=true`, ignorado por Git vía `*.local`).
- **Puerta de verificación obligatoria antes de cerrar cualquier cambio de código:**
  ```powershell
  npm.cmd test; if ($LASTEXITCODE -eq 0) { npx.cmd tsc --noEmit }; if ($LASTEXITCODE -eq 0) { npm.cmd run build }
  ```

---

## Protocolo Operativo del Agente (Cómo Actuar)

### 1. Al iniciar una sesión o tarea
1. Leer `ROADMAP.md` para confirmar el hito activo (`P0`) y las prioridades vigentes.
2. Leer el `README.md` del módulo que se va a tocar para respetar invariantes y efectos secundarios.
3. No editar a mano `src/routeTree.gen.ts` (se regenera automáticamente con Vite). `drizzle/`, `src/integrations/` y `vite.config.ts` sí pueden modificarse libremente para evolucionar hacia el VPS propio.

### 2. Al completar un hito, terminar un área o finalizar una mejora
1. **Verificar completamente:** ejecutar `npm.cmd test`, `npx.cmd tsc --noEmit` y `npm.cmd run build` tras la última edición. No marcar nada como terminado si hay errores o tests rotos.
2. **Actualizar `ROADMAP.md`:**
   - Marcar los ítems completados con `[x]` (y el título del hito como `Completado · YYYY-MM-DD` cuando se cumpla su *Criterio de cierre / DoD*).
   - Añadir una fila en la tabla **Registro de Hitos y Cambios (Changelog)** con fecha, tipo, resumen y resultado de verificación.
3. **Sincronizar documentación de módulo:** si cambiaron exports públicos, invariantes o efectos secundarios en un directorio, actualizar su `README.md` correspondiente para evitar drift.
4. **Persistir contexto:** guardar el acuerdo arquitectónico o lección aprendida en AgentMemory (`memory_save` / `memory_lesson_save` con `project: "cocina-segura-al-dia"`).

### 3. Al agregar una nueva funcionalidad, mejora o fix sobre la marcha
1. **Registrar y priorizar primero en `ROADMAP.md`:**
   - Si pertenece a un hito existente, añadir el ítem como `[ ]` dentro de ese hito.
   - Si es una idea o necesidad nueva, añadirla en **Backlog Dinámico** con etiqueta de prioridad (`P0`–`P3`) y tipo (`Feature`, `Mejora`, `Fix`), acordando con el usuario si desplaza el foco actual.
2. **Diseño limpio y cero regresiones:**
   - Extraer toda nueva lógica de negocio (cálculos, cadencias, recordatorios, validaciones) como **funciones puras** en `src/lib/` antes de conectarla a componentes React.
   - Si se modifican, reordenan o eliminan tareas de `CHECKLIST_GROUPS`, incrementar `checksVersion` y añadir migración explícita en `migrateCleaningChecks` (nunca transferir un check a otra tarea distinta).
   - Mantener intactas las características críticas existentes: 121 controles APPCC, firmas compartidas, informe de Sanidad, modal de incidencias con foto, panel privado de admin, sincronización en `useSharedKitchen.ts` y compatibilidad con `VITE_LOCAL_DEV=true`.
3. **Cubrir con tests:**
   - Para una **nueva funcionalidad o mejora**: añadir tests unitarios en `src/test/`.
   - Para un **fix (bug)**: escribir primero (o junto al fix) un test que reproduzca el fallo y demuestre que queda resuelto.
4. **Cerrar el ciclo:** ejecutar la puerta de verificación (`test` + `tsc` + `build`) y actualizar `ROADMAP.md` (checkbox + Changelog) al terminar.
