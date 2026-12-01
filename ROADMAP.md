# Hoja de Ruta — Cocina Segura al Día (Control APPCC)

> **Visión:** Evolucionar la aplicación de un checklist por pestañas a un **Asistente Personal Proactivo APPCC** para Jefe y Segundo de Cocina (tareas diarias, semanales, quincenales y mensuales, histórico auditable para Sanidad y recordatorios automáticos + sugeridos), listo para operar **100% autoalojado en VPS** sin dependencia de Lovable.

## Convenciones
- **Estado:** `[x]` Completado · `[~]` En progreso · `[ ]` Pendiente
- **Prioridad:** `P0` Crítico (siguiente foco) · `P1` Alto · `P2` Medio · `P3` Futuro / Opcional
- **Regla de oro:** Cada vez que se complete un hito, se finalice un área o surja una nueva funcionalidad/fix, este archivo debe actualizarse antes de dar la tarea por cerrada (ver [AGENTS.md](./AGENTS.md)).

---

## Hitos del Proyecto

### Hito 0 — Base Documental EGM y Entorno Local (`Completado · 2026-11-28`)
- [x] Bootstrapping EGM de contratos `README.md` en todos los módulos del repositorio (13 archivos) y reporte de drift inicial.
- [x] Instalación de dependencias en local (`npm.cmd install`) y verificación de suite Vitest + TypeScript.
- [x] Modo desarrollo local aislado (`VITE_LOCAL_DEV=true` en `.env.local` y `src/lib/local-dev-mode.ts`) con persistencia en `localStorage` sin requerir Supabase remoto.

### Hito 1 — Arquitectura Visual de Doble Vía y Bottom Bar (`Completado · 2026-11-28`)
- [x] Eliminación de las 6 pestañas superiores y creación de `BottomNavigationBar` fijo (5 ranuras: `Mi Turno`, `Zonas`, FAB central `Incidencia`, `Equipo`, `Control`).
- [x] Extracción del formulario de foto + acción correctiva a un modal global (`IncidentModal.tsx`) accesible desde cualquier pantalla.
- [x] Implementación del Modo Asistente (`TimelineAssistant.tsx` + `src/lib/timeline-blocks.ts`) con filtrado automático por hora y acordeones con efecto *Inbox Zero* (`AppccChecklistAccordion.tsx`).
- [x] Implementación del Modo Explorador (`ZonesExplorer.tsx`) con tarjetas por área sin restricción horaria.
- [x] Unificación de `Equipo` (`TeamHubTab.tsx` + `AppccTeamSchedule.tsx` + EPIs) y renovación ejecutiva de `Control` (`AppccControlTab.tsx`).
- [x] Tests unitarios de `timeline-blocks.test.ts` (70/70 tests en verde y build de producción limpio).

---

### Hito 2 — Motor de Cadencias Reales: Semanal, Quincenal y Mensual (`Completado · 2026-11-28`)
**Objetivo:** Que ninguna tarea periódica se pierda al cambiar de día ni bloquee falsamente el cierre diario cuando no toca.
- [x] Diseñar modelo puro y testeable de tareas periódicas (`src/lib/periodic-tasks.ts`) con `{ lastDoneDate, intervalDays, nextDueDate, lastDoneBy }` persistente tras el cambio de fecha (como `jars` y `showCookingCleaning`).
- [x] Separar en `getPendingControls("tarde")` las tareas estrictamente diarias de las periódicas (las tareas 7/15/30d no bloquean el cierre/firma diaria; se muestran de forma persistente y discreta —colapsadas por defecto— en `Mi Turno`, en los avisos automáticos y en el panel de admin).
- [x] Integrar las tareas periódicas vencidas o próximas (≤ 2 días) en `TimelineAssistant.tsx` con indicador de días de retraso y registro de quién la completó.
- [x] Mostrar estado y próxima fecha de todas las cadencias en `ZonesExplorer.tsx` y en el informe de Sanidad (`buildSanidadReport`).
- [x] Añadir tests unitarios en `src/test/` cubriendo rollover de fecha, retrasos y firma de turno.
- **Criterio de cierre (DoD):** Cambiar de día nunca borra el historial de cuándo se hizo una limpieza semanal/quincenal/mensual; `npm.cmd test`, `npx.cmd tsc --noEmit` y `npm.cmd run build` en verde.

### Hito 3 — Motor de Recordatorios Automáticos, Sugerencias Inteligentes y Relevo (`Completado · 2026-11-28`)
**Objetivo:** Convertir `Mi Turno` en un asistente proactivo que avisa antes de que algo venza y sugiere recordatorios manuales en 1 toque.
- [x] Crear motor puro `src/lib/reminders-engine.ts` que genere recordatorios automáticos priorizados por urgencia:
  - Ventanas críticas del día (ej. máquinas de desayuno antes de las 11:30, pedidos antes de su hora límite, aperturas de bufet según temporada).
  - Cadencias vencidas o que tocan hoy (aceite jueves/domingo, polares ≥ 14%, botes, Show Cooking cada 15 días, semanales/mensuales).
- [x] Implementar **Recordatorios Manuales Sugeridos automáticamente** (1 toque para aceptar/descartar):
  - Temperatura fuera de rango → sugerir re-medición en 2 h o seguimiento en el siguiente turno.
  - Polares entre 14% y 19% → sugerir preparar cambio de aceite.
  - Incidencia con palabras clave de mantenimiento/óxido/rotura → sugerir seguimiento al próximo turno.
- [x] Implementar **Notas / Recordatorios de Relevo (Jefe ↔ Segundo)** asignables a turno (`Mañana`, `Tarde`, `Cierre`) o fecha concreta, fijados arriba de `TimelineAssistant.tsx` hasta marcarse como completados.
- [x] Añadir tests unitarios de reglas de recordatorios y sugerencias.
- **Criterio de cierre (DoD):** El jefe entrante ve en los primeros 3 segundos qué urge ahora, qué dejó anotado el relevo anterior y puede aceptar recordatorios sugeridos sin escribir desde cero.

### Hito 3.5 — Personalización Flexible de Cocina (`Completado · 2026-11-28`)
**Objetivo:** Permitir que el Jefe de Cocina (Admin) adapte tareas, cámaras, turnos, horarios y avisos a la operativa real de su cocina sin tocar código, sincronizado automáticamente con el Segundo.
- [x] **Fase 1 (Tareas, Turnos, Horarios y Avisos):** Pantalla **Personalizar Cocina** (acceso vía engranaje `⚙️` en cabecera y tarjeta en `Control`, solo Admin) con motor puro [`kitchen-config.ts`](./src/lib/kitchen-config.ts) persistido en `draft.kitchenConfig` tras el cambio de día:
  - [x] Crear, editar, ocultar/restaurar y mover tareas diarias, semanales (7d), quincenales (15d), mensuales (30d) o cada *N* días manteniendo claves estables sin desplazar checks.
  - [x] Reasignar acordeones entre `Mañana`, `Tarde`, `Cierre` y `Personal`, y elegir en qué franjas de `Mi Turno` aparecen.
  - [x] Editar horarios de las 4 franjas de `Mi Turno` y horas de apertura de servicios (Desayuno, límite máquinas, Bar Piscina, Almuerzo, Cena Verano/Invierno).
  - [x] Crear reglas de avisos programados a hora fija o `±N` minutos antes/después de un servicio o bloque (ej. 20 min antes de Desayuno → Calidad Mañana).
- [x] **Fase 2 (Cámaras y Rangos de °C):** Añadir cámaras/equipos propios, renombrar existentes, editar límites mín/máx °C (con presets rápidos de nevera, congelador, cuarto frío y caliente) y ocultar/restaurar equipos base propagados a `Mi Turno`, `Zonas`, alertas, firmas, Calidad e informe de Sanidad.
- **Nota de alcance:** Freidoras (días de cambio/polares/franjas), módulos de hotel (`Bar Piscina`, `Comedor Personal`, `Show Cooking`) y servicios/ítems de Calidad pre-servicio se ampliaron en la pestaña **Bufet y Hotel** dentro de `Personalizar Cocina` (`2026-11-29`); Proveedores y Pedidos pasan a un espacio independiente (Hito 3.6).

### Hito 3.6 — Espacio 360° de Proveedores, Listas de Pedidos y Gestión Económica en `Zonas` (`Completado · 2026-11-28`)
**Objetivo:** Separar la gestión de proveedores y compras del ámbito estricto de Sanidad, creando un espacio propio dentro de `Zonas` que convierta la app en un asistente 360° para el jefe de cocina, manteniendo los avisos diarios de pedidos en `Mi Turno` y la campana 🔔.
- [x] Nuevo apartado independiente **Proveedores y Pedidos** dentro de `Zonas` (`SuppliersWorkspace.tsx` + `src/lib/suppliers-data.ts`, completamente excluido de `buildSanidadReport`).
- [x] Personalización completa de proveedores: alta/edición/pausa/borrado, días habituales de pedido, hora límite, notas y **número de WhatsApp / contacto** con enlace directo (`wa.me`) y copia al portapapeles.
- [x] **Listas de pedidos** reutilizables por proveedor (catálogo de artículos habituales, unidades, cantidades rápidas `-/+` y precios orientativos).
- [x] Conexión automática con las alertas diarias de `Mi Turno` y la campana 🔔 según los días y horas límite configuradas por cada proveedor.
- [x] Base de **gestión económica de compras**: gasto del mes y últimos 7 días, presupuesto mensual configurable, desglose por proveedor, registro/edición de albaranes y facturas reales y exportación a Excel (`.csv`).

### Hito 4 — Multi-Rol Local y Vista de Histórico / Auditoría para Sanidad (`Completado · 2026-11-29`)
**Objetivo:** Poder probar ambos roles en local y consultar el histórico pasado sin depender de descargar un `.txt` cada vez.
- [x] Añadir credenciales demo locales y selector rápido de rol (`Jefe/Admin` vs `Segundo`) en `src/lib/local-dev-mode.ts` y `src/routes/auth.tsx` (solo en `DEV` + `VITE_LOCAL_DEV=true`), más conmutador rápido en cabecera y `Control`.
- [x] Crear vista de **Histórico y Auditoría** (`AppccAuditHistoryView.tsx` + `src/lib/audit-history.ts`, accesible desde `Control`): filtro por rango de fechas, turno, cámara con incidencias, vista previa ampliable de fotos adjuntas y exportación de informe de un rango concreto.
- [x] Añadir indicadores de reincidencia (equipos fuera de rango en los últimos 7–30 días con severidad y filtro directo).
- **Criterio de cierre (DoD):** Se pueden auditar registros pasados desde la UI y alternar entre Jefe y Segundo en local sin errores.

### Hito 5 — Pulido PWA Operativo y Resiliencia Offline (`Completado · 2026-11-29`)
**Objetivo:** Experiencia rápida, instalable en móvil y fiable en cocinas con mala cobertura Wi-Fi.
- [x] Configurar `manifest.webmanifest`, iconos PWA (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`), `public/sw.js` y metadatos iOS/Android instalables en `__root.tsx`, con asistente de instalación, sonido Web Audio, vibración y notificaciones del sistema (`pwa-notifications.ts`, `usePwaAlerts.ts`, `AppccControlTab.tsx`, `NotificationsDrawerModal.tsx`).
- [x] Añadir cola de sincronización offline resiliente (`isOnline`, `hasPendingOfflineChanges`, `retryCloudSync` en `useSharedKitchen.ts`) y aviso claro de cambios pendientes de subir en `Control`.
- [x] Revisar accesibilidad táctil (*thumb zone*, contrastes, teclados numéricos para temperaturas/polares) y corregir los 3 detalles menores del drift report en `src/routes/README.md`.
- **Criterio de cierre (DoD):** Instalable como PWA en móvil, usable sin cobertura temporal sin perder datos y 0 warnings críticos en build.

### Hito 6 — Desacoplamiento de Lovable y Despliegue Autoalojado en VPS de Hostinger (`Completado · 2026-11-30`)
**Objetivo:** Independencia total de Lovable con base de datos histórica normalizada y notificaciones Push reales.
- [x] Desacoplar build de Lovable: reemplazar `@lovable.dev/vite-tanstack-config` por configuración estándar de TanStack Start + Tailwind + React + Nitro (`node-server` / Docker).
- [x] Desacoplar auth/telemetría de Lovable: retirar `@lovable.dev/cloud-auth-js`, `src/integrations/` y `lovable-error-reporting.ts` en favor de auth propio (`scrypt` + sesiones en PostgreSQL + creación/restablecimiento de claves por Admin) y cero elementos demo.
- [x] Migrar persistencia a PostgreSQL 16 autónomo en VPS (`src/server/db.ts` + `src/server/api-router.ts`) con tabla normalizada `shift_records`, sincronización en tiempo real SSE (`src/server/realtime.ts`) y fotos guardadas en disco (`/app/uploads`).
- [x] Activar **Web Push (Service Worker + scheduler en `src/server/push.ts`)** conectado a `kitchen-schedule.ts` y zona horaria `Atlantic/Canary` para notificar **solo al chef que trabaja ese día/turno**, respetando días libres.
- [x] Empaquetar `Dockerfile`, CI/CD GHCR (`.github/workflows/docker-publish.yml`), stack Docker aislado (`cocina-appcc`: DB + Web + Backup diario) y desplegar con HTTPS automático Let's Encrypt vía Traefik en `https://cocina.srv1711200.hstgr.cloud`.
- **Criterio de cierre (DoD):** Aplicación desplegada en VPS propio con HTTPS, backups de BD/fotos, fotos fuera de JSON y notificaciones Push operativas.

### Hito 7 — Compilación y Exportación Automática de las 37 Plantillas PDF Oficiales de Sanidad (`En progreso · En espera de lote mensual rellenado`)
**Objetivo:** Generar automáticamente el paquete mensual oficial de Sanidad (37 plantillas PDF de ALS Biolab — Hotel La Siesta) rellenado estrictamente con datos reales de la app (**100% verificado y cero alucinaciones**), calibrado contra un lote mensual real rellenado por el Jefe de Cocina. Ver detalle técnico completo en [`STATUS_PLANILLAS_SANIDAD_PDF.md`](./STATUS_PLANILLAS_SANIDAD_PDF.md) y [`auditoria_datos_faltantes.md`](./auditoria_datos_faltantes.md).
- [x] Auditoría exhaustiva de las 37 páginas especificadas (excluyendo las 12 fuera de alcance) frente al esquema PostgreSQL y dominio APPCC (`auditoria_datos_faltantes.md`).
- [x] Motor puro de compilación PDF (`pdf-lib`, `src/lib/sanidad-pdf/*`), plantilla base en `public/templates/sanidad-hotel-la-siesta.pdf`, endpoints aditivos (`GET /api/kitchen/:id/sanidad-pdf` y `/summary`) y 8 tests de integridad y cero alucinaciones en rama aislada `backend-pdf-feat` (`dba0807`, verificado por auditoría adversarial).
- [x] Interfaz móvil de selección mensual, cobertura transparente y descarga PDF (`SanidadPdfExportPanel.tsx`, `sanidad-pdf-client.ts`, integración aditiva en `Control` e `Histórico`) y 9 tests UI en rama aislada `frontend-pdf-feat` (`1fbfec9`, verificado por auditoría adversarial).
- [ ] **En espera (insumo del hotel):** Recibir lote mensual de planillas oficiales ya rellenadas correctamente por el Jefe de Cocina del Hotel La Siesta para distinguir casillas reales activas vs. equipos/filas genéricas que no aplican en el hotel.
- [ ] Calibrar el mapeo exacto (`src/lib/sanidad-pdf/mapper.ts` y `catalog.ts`) y añadir en la app únicamente los campos/equipos/módulos faltantes que el hotel sí rellena cada mes, manteniendo la política estricta de cero datos inventados.
- [ ] Fusionar `backend-pdf-feat` + `frontend-pdf-feat` calibrados en `main`, verificar puerta completa (`lint` + `test` + `tsc` + `build` + `build:vps` + inspección visual del PDF final) y desplegar en VPS Hostinger.
- **Criterio de cierre (DoD):** El PDF mensual generado replica con exactitud el lote real del hotel usando solo datos verificados de BD (0 datos alucinados), supera 100% de tests/lint/build y queda operativo en producción.

### Hito 8 — Blindaje de Ciberseguridad y Gestión de Usuarios (`En progreso · Fase 1 completada 2026-12-01`)
**Objetivo:** Cerrar la superficie de ataque en autenticación, sesiones, CSRF, cabeceras HTTP, subidas de archivos, Web Push y dispositivos compartidos, manteniendo compatibilidad con cuentas existentes en producción.
- [x] **Fase 1 (P0 · Ciberseguridad — `Completada · 2026-12-01`):**
  - [x] Desactivar auto-registro abierto por defecto (`ALLOW_PUBLIC_SIGNUP=false`, bootstrap inicial + registro solo con código de invitación válido o alta por Admin) y añadir `GET /api/auth/config`.
  - [x] Migrar a `scrypt` asíncrono (`crypto.scrypt` promisificado), verificación en tiempo constante sin enumeración por timing, fail-closed de `SESSION_SECRET` en producción y límites de tamaño de payload JSON.
  - [x] Rate-limit persistente en PostgreSQL (`public.auth_rate_limits`) con extracción segura de IP (`x-real-ip` / último salto confiable de `x-forwarded-for`), límites por IP/email/usuario.
  - [x] Endurecer `/api/auth/change-password` (mínimo 10 caracteres no triviales, requerir `currentPassword`, revocar sesiones y rotar cookie) y bloquear en backend toda ruta API si `mustChangePassword === true`.
  - [x] Protección CSRF en mutaciones (`Sec-Fetch-Site`, `Origin`/`Referer`, `Content-Type: application/json`), cabeceras de seguridad HTTP en `server.ts` + Traefik (`HSTS`, `CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`), validación de *magic bytes* en `/api/uploads`, allowlist HTTPS en `/api/push/subscribe`, `POST /api/push/unsubscribe` y logs estructurados de seguridad.
  - [x] Limpieza total de `localStorage`/`sessionStorage`, caché SW de `/reset-password` y desuscripción Web Push del dispositivo al cerrar sesión.
  - [x] Suite de tests de seguridad (`src/test/security-hardening.test.ts`), sincronización de `README.md` y verificación completa (`test` + `tsc` + `build` + `build:vps`).
- [ ] **Fase 2 (P1 · Gestión de usuarios y roles):** baja/expulsión de miembros, rotación de `invite_code`, sesiones activas, recuperación de Admin y ajuste de permisos `segundo` en `suppliersState` / `schedule`.
- [ ] **Fase 3 (P1–P2 · Infraestructura VPS y tests de integración):** firewall Hostinger VPS, revisión de claves SSH y tests end-to-end de auth/RBAC.

---

## Backlog Dinámico (Nuevas Funcionalidades, Mejoras y Fixes sobre la Marcha)
> Añade aquí cualquier idea, mejora o bug que surja durante el desarrollo con su prioridad (`P0`–`P3`) antes de implementarlo.

- [~] *(P0 — Feature · Promovido a Hito 7)* **Informe Mensual para Sanidad en plantilla PDF oficial (37 páginas):** Base backend/frontend/auditoría completada en ramas aisladas (`backend-pdf-feat` / `frontend-pdf-feat`); en espera de lote mensual rellenado por el Jefe de Cocina para calibración final e integración en `main` (ver [`STATUS_PLANILLAS_SANIDAD_PDF.md`](./STATUS_PLANILLAS_SANIDAD_PDF.md)).
- [x] *(P2 — Doc)* Corregir las 3 discrepancias menores de efectos secundarios detectadas en `2026-11-28_DRIFT_REPORT.md` para `src/routes/README.md`.

---

## Registro de Hitos y Cambios (Changelog)

| Fecha | Hito / Tipo | Resumen | Verificación |
| :--- | :--- | :--- | :--- |
| 2026-11-28 | Hito 0 (`Setup`) | Bootstrapping EGM de 13 `README.md`, instalación local y modo `VITE_LOCAL_DEV=true`. | `65` tests OK · `tsc` OK |
| 2026-11-28 | Hito 1 (`UX/UI`) | Refactor a Doble Vía: `BottomNavigationBar`, `TimelineAssistant` (*Inbox Zero*), `ZonesExplorer`, `IncidentModal` FAB, `TeamHubTab` y `AppccControlTab`. | `70` tests OK · `tsc` OK · `vite build` OK |
| 2026-11-28 | Gobernanza (`Docs`) | Creación de `ROADMAP.md` y actualización de `AGENTS.md` con mapa de archivos y protocolo operativo por hitos/mejoras/fixes. | Documentación alineada |
| 2026-11-28 | Hito 2 (`P0 · Core`) | Motor de cadencias reales (`periodic-tasks.ts`), preservación tras rollover diario, `AppccPeriodicTasksPanel`, zona `Periódicas (7/15/30d)` e informe Sanidad. | `75` tests OK · `tsc` OK · `vite build` OK |
| 2026-11-28 | Hito 3 (`P0 · Asistente`) | Motor de recordatorios automáticos, sugerencias inteligentes 1-toque y relevo Jefe↔Segundo (`reminders-engine.ts` + `AppccRemindersHub.tsx`) con persistencia en rollover. | `78` tests OK · `tsc` OK · `vite build` OK |
| 2026-11-28 | Saneamiento (`Post-P0`) | Input editable de `fryerLimit` en `AppccFryers`, Calidad inline por `qualityHintShift` en `TimelineAssistant`, `calculateProgress` consciente de cadencias, selector de fecha en `AppccPeriodicTasksPanel` y limpieza de props muertos en `AppccChecklistAccordion`. | `79` tests OK · `tsc` OK · `vite build` OK |
| 2026-11-28 | Mejora (`UX · P0`) | Desacopladas las tareas periódicas (7/15/30d) del bloqueo de firmas diarias de turno y fijado su apartado persistente (colapsado por defecto) en todas las franjas de `Mi Turno`. | `79` tests OK · `tsc` OK · `vite build` OK |
| 2026-11-28 | Mejora (`UX · P0`) | Centro de Avisos y Relevo unificado en campana global (`NotificationsDrawerModal.tsx`), cabecera contextual de máximo 1 línea en `Mi Turno` y acordeones secuenciales "paso a paso" (solo el primero abierto, auto-plegado y avance automático al siguiente). | `81` tests OK · `tsc` OK · `vite build` OK |
| 2026-11-28 | Hito 3.5 (`Fase 1`) | Pantalla **Personalizar Cocina** (`KitchenCustomizationView.tsx`, solo Admin via `⚙️` y `Control`) con motor puro `kitchen-config.ts`: CRUD y movimiento de tareas con claves estables, reasignación de bloques, horarios de franjas/servicios y avisos programados con antelación (`±N` min). | `86` tests OK · `tsc` OK · `vite build` OK |
| 2026-11-28 | Hito 3.5 (`Fase 2`) | Personalización de **Cámaras y rangos de °C** (`resolveCameras`, `CAMERA_RANGE_PRESETS`, pestaña `Cámaras` en `KitchenCustomizationView.tsx`, propagación a alertas/firmas/Calidad/informe Sanidad) y planificación de **Hito 3.6** (Espacio 360° Proveedores, WhatsApp, listas de pedidos y gestión económica en `Zonas`). | `87` tests OK · `tsc` OK · `vite build` OK |
| 2026-11-28 | Hito 3.6 (`360° Compras`) | Espacio independiente **Proveedores y Pedidos** en `Zonas` (`SuppliersWorkspace.tsx` + `suppliers-data.ts`): directorio con WhatsApp y días/horas límite conectados a `Mi Turno` y campana 🔔, constructor de pedidos reutilizable, albaranes reales, presupuesto mensual y export `.csv` (excluido de Sanidad). | `91` tests OK · `tsc` OK · `vite build` OK |
| 2026-11-29 | Hito 4 (`Auditoría + Prep VPS`) | Multi-rol local (`Admin` vs `Segundo` en `/auth`, cabecera y `Control`), motor puro `audit-history.ts` + vista `AppccAuditHistoryView.tsx` (reincidencias 7/30d, filtros, fotos, export por rango) y estructura local lista para Hostinger VPS (`Dockerfile`, `scripts/build-vps.mjs`, `deploy/` con esquema PostgreSQL, Nginx/Caddy, backups). | `96` tests OK · `tsc` OK · `build` & `build:vps` OK |
| 2026-11-29 | Hito 5 (`PWA + Sonido + Offline`) | App instalable (`manifest.webmanifest`, iconos PNG/SVG, `sw.js`, metadatos iOS/Android), avisos con sonido/vibración y notificaciones del sistema (`pwa-notifications.ts`, `usePwaAlerts.ts`, controles en `Control` y 🔔), resiliencia offline (`useSharedKitchen.ts`), tabla `push_subscriptions` en `deploy/postgres/` y drift de `src/routes/README.md` corregido. | `101` tests OK · `tsc` OK · `vite build` OK |
| 2026-11-29 | Rediseño UI (`Visual`) | Renovación visual completa inspirada en las referencias móviles: tokens esmeralda (`#10B981`) + blanco + slate en `styles.css`, tarjetas completadas en esmeralda con check circular blanco, ítems táctiles redondeados, `Explorador` en rejilla 2×2 pastel + tarjetas horizontales, barra inferior flotante con FAB oscuro central y cabeceras unificadas en `Mi Turno`, `Zonas`, `Equipo`, `Control` y `/auth`. | `101` tests OK · `tsc` OK · `vite build` OK |
| 2026-11-29 | Personalización Hotel + Calidad Turno (`Mejora`) | Corregido mapeo por defecto de calidad pre-servicio por turno (`Mañana → Desayuno`, `Mediodía → Almuerzo`, `Tarde → Cena`, `Cierre → sin bufet`), integrado control de calidad pre-servicio como paso secuencial en `Mi Turno` (`TimelineAssistant.tsx`) y añadida pestaña `Bufet y Hotel` en `KitchenCustomizationView.tsx` (`hotelOps` en `kitchen-config.ts`: servicios, checks, módulos de hotel, freidoras y Show Cooking). | `102` tests OK · `tsc` OK · `vite build` OK |
| 2026-11-29 | Personalización Simplificada + Bloques y Avisos por Tarea (`Mejora`) | Soporte de bloques de checklist propios (`customGroups`), hora opcional por bloque/tarea (`scheduledTime` mostrado en `AppccChecklistAccordion`), ancla `taskTime` y avisos vinculados a tareas (`taskKey`) con auto-silencio al completarse u ocultarse (`reminders-engine.ts`), y rediseño modular cero-ruido de `KitchenCustomizationView.tsx` en 4 pestañas limpias (`src/components/customization/`). | `104` tests OK · `tsc` OK · `vite build` OK |
| 2026-11-29 | Auditoría Ronda 1 (`Estabilidad · Offline · Seguridad`) | Corregidos 10 hallazgos críticos: bloqueo optimista + fusión 3-way en `kitchen-sync.ts`, fallback offline con `getSession()` en `_authenticated/route.tsx`, flag `pendingSync` + caché de cocina + recorte seguro de fotos en `local-dev-mode.ts`, rollover automático de medianoche + limpieza de timers en `useSharedKitchen.ts`, fix `/auth` vs `/` en `public/sw.js`, búsqueda directa por ID al crear/unirse a cocina, y migración `0002_harden_kitchen_security.sql` (códigos 10-char, rate-limit en `join_kitchen`, RLS `updated_by` y trigger de integridad en `kitchen_state`) reflejada en `deploy/postgres/`. | `109` tests OK · `tsc` OK · `vite build` OK |
| 2026-11-29 | Auditoría Ronda 2 (`Saneamiento · Fechas · Tests`) | Eliminados 44 componentes UI sin uso y 35 paquetes npm huérfanos (`npm audit`/lock actualizado), unificados los 4 helpers de fecha en `src/lib/date-keys.ts` con rechazo estricto de fechas inválidas o sin cero inicial (`getWeekdayFromDateKey` devuelve `null`), sincronizado `latestRef.current` de forma síncrona en `useSharedKitchen.ts`, sincronización bidireccional de periódicas/legacy (`applyPeriodicTaskLastDoneToDraft`, `applyJarsUpdateToDraft`, `applyShowCookingUpdateToDraft`) y nueva suite `src/test/audit-round2.test.ts` (`date-keys`, `normalizeHistoryList`, `QuotaExceededError`, `error-capture.ts`, ventanas nocturnas). | `115` tests OK · `tsc` OK · `vite build` OK |
| 2026-11-29 | Auditoría Ronda 3 (`UX · Push · Limpieza · VPS`) | Re-selección de la misma foto + `reader.onerror` en `IncidentModal.tsx`, cierre con `Escape` en vista ampliada de `AppccAuditHistoryView.tsx`, receptor de clic en notificaciones push (`__root.tsx` + `index.tsx`), escalado a `"critical"` para pedidos de tarde en `reminders-engine.ts`, fecha local en `local-dev-mode.ts`, eliminación de 4 exports muertos (`TabId`, `BuiltInKitchenOrderId`, `getChefShortName`, `formatShortTime`) y hardening de `deploy/docker-compose.vps.yml` + `deploy/backup-postgres.sh`. | `116` tests OK · `tsc` OK · `vite build` OK |
| 2026-11-30 | Hito 6 (`Despliegue VPS · Ruta A`) | Desacoplamiento total de Lovable/Supabase (`src/server/*` sobre PostgreSQL 16 + auth `scrypt`/cookies + gestión de cuentas/claves por Admin + fotos en disco `/app/uploads` + SSE tiempo real + Web Push VAPID en `Atlantic/Canary`), eliminación completa de elementos demo (`offline-cache.ts`), pipeline CI/CD GitHub→GHCR y despliegue aislado en producción (`https://cocina.srv1711200.hstgr.cloud`) detrás de Traefik HTTPS sin afectar los otros 6 servicios de la VPS. | `119` tests OK · `tsc` OK · `build:vps` OK · VPS live HTTP 200 |
| 2026-11-30 | Mejora (`Motor Horarios y Avisos`) | Saneamiento integral de horarios, franjas de turno, servicios y avisos: soporte de franjas activables/ocultables, renombrables y solapadas reales de hotel (`03-11 / 08-16 / 14-22`, con múltiples pestañas «En curso» y vista 24 h), fuente única `serviceSchedules` + `seasonalEnabled` sincronizada entre `Personalizar → Horarios`, `Zonas → Calidad`, `Mi Turno` e Informe de Sanidad, ordenación cronológica sin horas falsas de relleno, y control de avisos automáticos + auto-silencio por tarea/bloque/servicio (`schedules-engine.test.ts`). | `123` tests OK · `tsc` OK · `build:vps` OK |
| 2026-11-30 | Fix crítico (`Persistencia JSONB y Sync`) | Corrección de raíz en `src/server/api-router.ts` + `src/server/db.ts` (`toJsonbParam` con `sql.json()` en lugar de `${JSON.stringify(...)}::jsonb` que `postgres@4.1.1` serializaba doblemente como escalar `string`, más `unwrapJsonValue` y migración automática SQL de recuperación de datos ya guardados); blindaje de `mergeDailyDrafts` (sin `base`), `readLastSyncedDraft`, serialización de `flushCloudSave` con `keepalive` en `pagehide`/`visibilitychange` e indicador + botón **«Guardar y volver»** en `Personalizar cocina` (`persistence-audit.test.ts`). | `126` tests OK · `tsc` OK · `build:vps` OK |
| 2026-11-30 | Mejora (`Turnos Mediodía + Personalización + Zonas`) | Unificación de **Personalización → Tareas**, **Zonas (`Explorador`)** y **Avisos** sobre las franjas horarias activas reales (`apertura`, **`servicio_mediodia` / Mediodía**, `tarde_revision`, `cierre_noche`): filtros dinámicos y creación/edición de bloques sin selector duplicado (`deriveGroupShiftFromBlockIds`, `getGroupsForTimelineBlock`, `getUnassignedDailyGroups`), tarjetas de turno dinámicas en `ZonesExplorer.tsx` (incluida **Mediodía**) y `targetArea: "mediodia"` en alertas (`schedules-engine.test.ts`). | `127` tests OK · `tsc` OK · `build` & `build:vps` OK |
| 2026-11-30 | Mejora (`Web Push + Notificaciones Móvil`) | Scheduler Push cada **1 min** (`runPushTick` con guarda anti-solape), `buildPushDispatchPlan` para alertas (`critical`/`warning`/`info` personalizadas), notas de **Relevo** al chef del turno y resumen diario de periódicas vencidas; soporte de franjas solapadas activas, sincronización de preferencias por dispositivo (`enabled`/`critical_only` vía `PATCH /api/push/preferences`), botón **Pausar/Reanudar**, deep-link en frío/caliente (`?notif=urgente\|relevo\|cadencias`) y caché SW `appcc-cocina-v4` (`pwa-notifications.test.ts`). | `129` tests OK · `tsc` OK · `build` & `build:vps` OK |
| 2026-11-30 | Mejora (`Archivo Diario + Informes bajo Demanda`) | Archivo automático diario en PostgreSQL (`public.daily_records` en `db.ts` + `upsertDailyRecord` en `GET`/`PUT /state` y antes del rollover), enriquecimiento de `SavedShiftRecord` con `temps`/`checks`, nuevo endpoint `GET /api/kitchen/:id/daily-records?from&to`, motor `daily-archive.ts` (`buildDailyArchiveSnapshot`, `buildOnDemandSanidadReport`, `buildOnDemandSanidadCsv` con BOM UTF-8) y renovación de `AppccAuditHistoryView.tsx` con preset `Este mes`, días archivados sin pérdida por olvido de firma y descarga `.txt`/`.csv` sin mezclar datos de hoy (`daily-archive.test.ts`). | `131` tests OK · `tsc` OK · `build` & `build:vps` OK |
| 2026-12-01 | Hito 7 (`En progreso · PDF Sanidad 37 págs.`) | Auditoría exhaustiva (`auditoria_datos_faltantes.md`), estado de seguimiento (`STATUS_PLANILLAS_SANIDAD_PDF.md`), motor `pdf-lib` + endpoints aditivos en rama aislada `backend-pdf-feat` (`dba0807`) y UI móvil en `frontend-pdf-feat` (`1fbfec9`), sin tocar `main` ni producción. **En espera** de lote mensual rellenado por el Jefe de Cocina para calibración final cero-alucinaciones antes de fusionar. | `139` (BE) / `140` (FE) tests OK · `eslint` (nuevos) OK · `tsc` OK · `build` & `build:vps` OK · Sonda PDF real OK |
| 2026-12-01 | Hito 8 (`Fase 1 · P0 Ciberseguridad`) | Blindaje de autenticación y servidor: `ALLOW_PUBLIC_SIGNUP=false` con `GET /api/auth/config` y registro por código de invitación, `scrypt` asíncrono + verificación en tiempo constante, `SESSION_SECRET` fail-closed en producción, rate-limit persistente en `public.auth_rate_limits` con IP confiable (`x-real-ip` / último salto `x-forwarded-for`), bloqueo backend `mustChangePassword` (`403`), `/api/auth/change-password` con clave actual y rotación de sesión, guardia CSRF (`Sec-Fetch-Site` + `Origin`/`Referer` + `application/json`), cabeceras HTTP en `server.ts` y Traefik, magic bytes en `/api/uploads`, allowlist HTTPS + `/api/push/unsubscribe` y purga total de cachés locales al cerrar sesión (`security-hardening.test.ts`). | `139` tests OK (`20` files) · `tsc` OK · `build` & `build:vps` OK |
