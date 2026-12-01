import { type DailyDraft, type SavedShiftRecord } from "@/lib/appcc-data";
import {
  buildDailyArchiveSnapshot,
  hasDailyArchiveActivity,
  normalizeDailyArchiveRecord,
  type DailyArchiveRecord,
} from "@/lib/daily-archive";
import { describeError } from "@/lib/error-capture";
import { isValidDateKey } from "@/lib/date-keys";
import {
  formatUserIdentity,
  normalizeDraftForDay,
  normalizeHistoryList,
  reconcileNonAdminDraftUpdate,
  sanitizeDraftForNonAdminRead,
} from "@/lib/kitchen-sync";
import { normalizeSchedule } from "@/lib/kitchen-schedule";
import { extractRecordDateKey } from "@/lib/audit-history";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  TEMP_PASSWORD_TTL_HOURS,
  buildClearSessionCookie,
  buildSessionCookie,
  clearRateLimitScope,
  createUserSession,
  deleteUserSession,
  generateRecoveryCodes,
  generateTemporaryPassword,
  getClientIp,
  hashPassword,
  hashRecoveryCode,
  isRateLimited,
  logSecurityEvent,
  recordRateLimitFailure,
  requireAuthUser,
  revokeAllUserSessions,
  validateMutationRequest,
  validateNewPassword,
  verifyPassword,
  verifyPasswordConstantTime,
  type AuthContext,
} from "./auth";
import { ensureSchema, getSql, isDatabaseConfigured, toJsonbParam, unwrapJsonValue, type DbSql } from "./db";
import { getVapidPublicKey, isAllowedPushEndpoint, sendTestPushForUser } from "./push";
import {
  broadcastAccessLog,
  broadcastKitchenState,
  subscribeKitchenEvents,
  type KitchenRealtimeEvent,
} from "./realtime";
import {
  isTelemetryIngestRateLimited,
  normalizeClientTelemetryPayload,
  queryDevTelemetryReport,
  recordServerTelemetryEvent,
  recordTelemetryEvent,
  verifyDevTelemetryToken,
  type TelemetryLevel,
  type TelemetrySource,
} from "./telemetry";
import { getCanaryNow } from "./timezone";
import { readIncidentImage, saveIncidentImage } from "./uploads";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_JSON_MAX_BYTES = 64 * 1024;
const STATE_JSON_MAX_BYTES = 2 * 1024 * 1024;
const UPLOAD_JSON_MAX_BYTES = 8 * 1024 * 1024;

class PayloadTooLargeError extends Error {
  constructor() {
    super("La petición supera el tamaño máximo permitido.");
    this.name = "PayloadTooLargeError";
  }
}

function isPublicSignupFlagEnabled(): boolean {
  return process.env["ALLOW_PUBLIC_SIGNUP"]?.trim().toLowerCase() === "true";
}

function jsonResponse(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });
}

function errorResponse(message: string, status = 400): Response {
  return jsonResponse({ error: message }, status);
}

async function readJsonBody<T = Record<string, unknown>>(
  request: Request,
  maxBytes = DEFAULT_JSON_MAX_BYTES,
): Promise<T | null> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const parsedLength = Number(contentLengthHeader);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      throw new PayloadTooLargeError();
    }
  }
  try {
    const text = await request.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      throw new PayloadTooLargeError();
    }
    if (!text.trim()) return null;
    const raw = JSON.parse(text);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    return raw as T;
  } catch (err) {
    if (err instanceof PayloadTooLargeError) throw err;
    return null;
  }
}

interface KitchenMembershipRow {
  id: string;
  name: string;
  invite_code: string;
  created_by: string;
  member_role: "admin" | "segundo";
}

async function getMemberKitchen(
  sql: DbSql,
  userId: string,
  kitchenId: string,
): Promise<KitchenMembershipRow | null> {
  if (!UUID_RE.test(kitchenId)) return null;
  const rows = await sql<KitchenMembershipRow[]>`
    SELECT k.id, k.name, k.invite_code, k.created_by, km.role AS member_role
    FROM public.kitchens k
    JOIN public.kitchen_members km ON km.kitchen_id = k.id
    WHERE k.id = ${kitchenId} AND km.user_id = ${userId}
    LIMIT 1
  `;
  return rows[0] ?? null;
}

function isKitchenAdmin(
  row: { created_by: string; member_role?: string | null | undefined },
  userId: string,
): boolean {
  if (row.member_role === "admin") return true;
  if (row.member_role === "segundo") return row.created_by === userId;
  return row.created_by === userId;
}

function toKitchenDto(
  row: {
    id: string;
    name: string;
    invite_code: string;
    created_by: string;
    member_role?: "admin" | "segundo" | undefined;
  },
  options: { isAdmin: boolean },
) {
  return {
    id: row.id,
    name: row.name,
    inviteCode: options.isAdmin ? row.invite_code : "",
    createdBy: row.created_by,
    memberRole: options.isAdmin ? ("admin" as const) : ("segundo" as const),
  };
}

async function upsertShiftRecords(
  sql: DbSql,
  kitchenId: string,
  records: ReadonlyArray<SavedShiftRecord>,
): Promise<void> {
  for (const record of records) {
    const dateKey = extractRecordDateKey(record) || getCanaryNow().dateKey;
    const photoPath =
      typeof record.fotoDataUrl === "string" && record.fotoDataUrl.startsWith("/api/uploads/")
        ? record.fotoDataUrl
        : null;
    await sql`
      INSERT INTO public.shift_records (
        id, kitchen_id, date_key, turno, signer_name, account_label,
        progress_label, corrective_action, out_of_range, photo_path, photo_name, payload
      ) VALUES (
        ${record.id},
        ${kitchenId},
        ${dateKey}::date,
        ${record.turno},
        ${record.quien},
        ${record.cuenta ?? null},
        ${record.progreso},
        ${record.accion ?? ""},
        ${toJsonbParam(sql, record.fueraDeRango ?? [])},
        ${photoPath},
        ${record.fotoNombre || null},
        ${toJsonbParam(sql, record)}
      )
      ON CONFLICT (id) DO NOTHING
    `;
  }
}

async function upsertDailyRecord(
  q: DbSql,
  rootSql: DbSql,
  kitchenId: string,
  draft: DailyDraft,
  updatedBy: string | null,
  onlyIfMissing = false,
): Promise<void> {
  if (!isValidDateKey(draft.dateKey)) return;
  const snapshot = buildDailyArchiveSnapshot(draft, {
    updatedBy: updatedBy ?? undefined,
    updatedAt: new Date().toISOString(),
  });
  const activity = hasDailyArchiveActivity(snapshot);

  if (onlyIfMissing) {
    if (!activity) return;
    await q`
      INSERT INTO public.daily_records (
        kitchen_id, date_key, has_activity, progress_percent, out_of_range, payload, updated_by, updated_at
      ) VALUES (
        ${kitchenId},
        ${draft.dateKey}::date,
        ${activity},
        ${snapshot.progress.percent},
        ${toJsonbParam(rootSql, snapshot.outOfRange)},
        ${toJsonbParam(rootSql, snapshot)},
        ${updatedBy},
        now()
      )
      ON CONFLICT (kitchen_id, date_key) DO NOTHING
    `;
    return;
  }

  if (activity) {
    await q`
      INSERT INTO public.daily_records (
        kitchen_id, date_key, has_activity, progress_percent, out_of_range, payload, updated_by, updated_at
      ) VALUES (
        ${kitchenId},
        ${draft.dateKey}::date,
        true,
        ${snapshot.progress.percent},
        ${toJsonbParam(rootSql, snapshot.outOfRange)},
        ${toJsonbParam(rootSql, snapshot)},
        ${updatedBy},
        now()
      )
      ON CONFLICT (kitchen_id, date_key) DO UPDATE SET
        has_activity = true,
        progress_percent = EXCLUDED.progress_percent,
        out_of_range = EXCLUDED.out_of_range,
        payload = EXCLUDED.payload,
        updated_by = EXCLUDED.updated_by,
        updated_at = now()
    `;
  } else {
    await q`
      UPDATE public.daily_records
      SET has_activity = false,
          progress_percent = ${snapshot.progress.percent},
          out_of_range = ${toJsonbParam(rootSql, snapshot.outOfRange)},
          payload = ${toJsonbParam(rootSql, snapshot)},
          updated_by = ${updatedBy},
          updated_at = now()
      WHERE kitchen_id = ${kitchenId}
        AND date_key = ${draft.dateKey}::date
    `;
  }
}

export async function handleApiRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();
  const startedAt = Date.now();
  const userAgent = request.headers.get("user-agent") ?? "";
  const skipAutoObserve =
    pathname === "/api/telemetry" ||
    pathname.startsWith("/api/dev/telemetry") ||
    pathname === "/api/health" ||
    /\/events$/.test(pathname);

  try {
    const response = await dispatchApiRequest(request, url, pathname, method, userAgent);
    if (!skipAutoObserve && !process.env["VITEST"]) {
      const durationMs = Date.now() - startedAt;
      if (response.status >= 500) {
        void recordServerTelemetryEvent({
          level: "error",
          category: "api_5xx",
          message: `${method} ${pathname} -> ${response.status}`,
          route: pathname,
          method,
          statusCode: response.status,
          durationMs,
          userAgent,
        });
      } else if (response.status === 403) {
        void recordServerTelemetryEvent({
          level: "warn",
          category: "api_403",
          message: `${method} ${pathname} -> 403`,
          route: pathname,
          method,
          statusCode: 403,
          durationMs,
          userAgent,
        });
      } else if (durationMs >= 1500) {
        void recordServerTelemetryEvent({
          level: "warn",
          category: "api_slow",
          message: `Slow API ${method} ${pathname} (${durationMs}ms)`,
          route: pathname,
          method,
          statusCode: response.status,
          durationMs,
          userAgent,
        });
      }
    }
    return response;
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return errorResponse(err.message, 413);
    }
    console.error("[api] Error procesando petición:", pathname, err);
    if (!skipAutoObserve && !process.env["VITEST"]) {
      void recordServerTelemetryEvent({
        level: "error",
        category: "api_exception",
        message: err instanceof Error ? err.message : String(err),
        stack: describeError(err),
        route: pathname,
        method,
        statusCode: 500,
        durationMs: Date.now() - startedAt,
        userAgent,
      });
    }
    return errorResponse("Error interno del servidor.", 500);
  }
}

async function dispatchApiRequest(
  request: Request,
  url: URL,
  pathname: string,
  method: string,
  userAgent: string,
): Promise<Response> {
  if (pathname === "/api/health" && method === "GET") {
    if (!isDatabaseConfigured()) {
      return jsonResponse({ ok: false, db: "unconfigured" }, 503);
    }
    await ensureSchema();
    const sql = getSql();
    await sql`SELECT 1`;
    return jsonResponse({
      ok: true,
      db: "ok",
      timezone: process.env["TZ"]?.trim() || "Atlantic/Canary",
      canary: getCanaryNow(),
    });
  }

  if (pathname === "/api/push/public-key" && method === "GET") {
    return jsonResponse({ publicKey: getVapidPublicKey() });
  }

  if (!isDatabaseConfigured()) {
    return errorResponse("Base de datos no configurada en el servidor.", 503);
  }

  await ensureSchema();
  const sql = getSql();
  const ip = getClientIp(request);

  if (pathname === "/api/dev/telemetry" && method === "GET") {
    const tokenCheck = verifyDevTelemetryToken(request);
    if (!tokenCheck.ok) {
      return errorResponse(
        tokenCheck.status === 404
          ? "Ruta API no encontrada."
          : "Token de desarrollador no válido.",
        tokenCheck.status,
      );
    }
    const rawHours = Number(url.searchParams.get("hours") ?? "24");
    const rawLimit = Number(url.searchParams.get("limit") ?? "50");
    const sourceParam = url.searchParams.get("source");
    const levelParam = url.searchParams.get("level");
    const categoryParam = url.searchParams.get("category")?.trim() || undefined;
    const source: TelemetrySource | undefined =
      sourceParam === "client" || sourceParam === "server" ? sourceParam : undefined;
    const level: TelemetryLevel | undefined =
      levelParam === "error" || levelParam === "warn" || levelParam === "info"
        ? levelParam
        : undefined;
    const hours = Number.isFinite(rawHours) ? rawHours : 24;
    const limit = Number.isFinite(rawLimit) ? rawLimit : 50;

    return jsonResponse(
      await queryDevTelemetryReport(sql, {
        hours,
        limit,
        source,
        level,
        category: categoryParam,
      }),
    );
  }

  if (method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE") {
    const allowEmptyBody =
      pathname === "/api/auth/logout" ||
      pathname === "/api/push/unsubscribe" ||
      pathname === "/api/auth/sessions/revoke-others" ||
      /^\/api\/kitchen\/[^/]+\/invite-code\/rotate$/.test(pathname) ||
      (method === "DELETE" && /^\/api\/kitchen\/[^/]+\/members\/[^/]+$/.test(pathname));
    const csrfCheck = validateMutationRequest(request, { allowEmptyBody });
    if (!csrfCheck.ok) {
      logSecurityEvent(
        "csrf_rejected",
        {
          ip,
          path: pathname,
          method,
          reason: csrfCheck.reason,
        },
        "warn",
      );
      return errorResponse(csrfCheck.error, csrfCheck.status);
    }
  }

  if (pathname === "/api/telemetry" && method === "POST") {
    if (isTelemetryIngestRateLimited(ip)) {
      return jsonResponse({ ok: false, error: "rate_limited" }, 429);
    }
    const body = await readJsonBody(request, 8 * 1024);
    const normalized = normalizeClientTelemetryPayload(body);
    if (!normalized) {
      return errorResponse("Payload de telemetría no válido.", 400);
    }
    let userId: string | null = null;
    try {
      const ctx = await requireAuthUser(sql, request);
      userId = ctx?.user.id ?? null;
    } catch {
      userId = null;
    }
    await recordTelemetryEvent(sql, {
      ...normalized,
      source: "client",
      userId,
      userAgent: userAgent.slice(0, 240),
    });
    return jsonResponse({ ok: true }, 202);
  }

    // --- AUTH ROUTES ---
    if (pathname === "/api/auth/config" && method === "GET") {
      const countRows = await sql<Array<{ cnt: number }>>`
        SELECT count(*)::int AS cnt FROM public.app_users
      `;
      const userCount = Number(countRows[0]?.cnt ?? 0);
      const allowPublic = isPublicSignupFlagEnabled();
      const isBootstrap = userCount === 0;
      return jsonResponse({
        publicSignupEnabled: allowPublic || isBootstrap,
        requiresInviteCode: !allowPublic && !isBootstrap,
        minPasswordLength: MIN_PASSWORD_LENGTH,
      });
    }

    if (pathname === "/api/auth/register" && method === "POST") {
      if (await isRateLimited(sql, "register", [`ip:${ip}`], 5, 15)) {
        logSecurityEvent("register_rate_limited", { ip }, "warn");
        return errorResponse(
          "Demasiados intentos de registro. Espera 15 minutos antes de volver a intentarlo.",
          429,
        );
      }

      const body = await readJsonBody<{
        email?: unknown;
        password?: unknown;
        fullName?: unknown;
        inviteCode?: unknown;
        code?: unknown;
      }>(request);
      const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
      const password = typeof body?.password === "string" ? body.password : "";
      const fullName = typeof body?.fullName === "string" ? body.fullName.trim() : "";
      const rawInvite =
        typeof body?.inviteCode === "string"
          ? body.inviteCode
          : typeof body?.code === "string"
            ? body.code
            : "";
      const normalizedInvite = rawInvite.trim().toUpperCase().replace(/-/g, "");

      if (!EMAIL_RE.test(email)) return errorResponse("Introduce un correo electrónico válido.", 400);
      const passwordError = validateNewPassword(password);
      if (passwordError) return errorResponse(passwordError, 400);

      const countRows = await sql<Array<{ cnt: number }>>`
        SELECT count(*)::int AS cnt FROM public.app_users
      `;
      const userCount = Number(countRows[0]?.cnt ?? 0);
      const allowPublic = isPublicSignupFlagEnabled();

      let invitedKitchen: { id: string } | null = null;
      if (normalizedInvite.length > 0) {
        if (normalizedInvite.length >= 6) {
          const kitchenRows = await sql<Array<{ id: string }>>`
            SELECT id
            FROM public.kitchens
            WHERE replace(upper(trim(invite_code)), '-', '') = ${normalizedInvite}
            LIMIT 1
          `;
          invitedKitchen = kitchenRows[0] ?? null;
        }
      }

      if (!allowPublic && userCount > 0 && !invitedKitchen) {
        await recordRateLimitFailure(sql, "register", [`ip:${ip}`]);
        logSecurityEvent("register_blocked", { ip, email }, "warn");
        return errorResponse(
          "El registro abierto está desactivado. Necesitas un código de invitación válido o una cuenta creada por el Jefe de Cocina.",
          403,
        );
      }

      const displayName = fullName || email.split("@")[0] || "Chef";

      const existing = await sql<Array<{ id: string }>>`
        SELECT id FROM public.app_users WHERE email = ${email} LIMIT 1
      `;
      if (existing.length > 0) {
        return errorResponse(
          "No se pudo completar el registro con ese correo. Si ya tienes cuenta, inicia sesión.",
          409,
        );
      }

      const passwordHash = await hashPassword(password);
      const user = await sql.begin(async (tx) => {
        const q = tx as unknown as DbSql;
        const inserted = await q<
          Array<{ id: string; email: string; full_name: string; must_change_password: boolean }>
        >`
          INSERT INTO public.app_users (email, full_name, password_hash, must_change_password)
          VALUES (${email}, ${displayName}, ${passwordHash}, false)
          RETURNING id, email, full_name, must_change_password
        `;
        const created = inserted[0];
        if (!created) return null;
        if (invitedKitchen) {
          await q`
            INSERT INTO public.kitchen_members (kitchen_id, user_id, role)
            VALUES (${invitedKitchen.id}, ${created.id}, 'segundo')
            ON CONFLICT DO NOTHING
          `;
        }
        return created;
      });
      if (!user) return errorResponse("No se pudo crear la cuenta.", 500);

      await clearRateLimitScope(sql, "register", `ip:${ip}`);
      const token = await createUserSession(sql, user.id, { userAgent, ipAddress: ip });
      logSecurityEvent("register_success", {
        userId: user.id,
        email: user.email,
        ip,
        viaInvite: Boolean(invitedKitchen),
      });
      return jsonResponse(
        {
          user: {
            id: user.id,
            email: user.email,
            fullName: user.full_name,
            mustChangePassword: Boolean(user.must_change_password),
          },
        },
        201,
        { "set-cookie": buildSessionCookie(request, token) },
      );
    }

    if (pathname === "/api/auth/login" && method === "POST") {
      const body = await readJsonBody<{ email?: unknown; password?: unknown }>(request);
      const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
      const password = typeof body?.password === "string" ? body.password : "";

      if (!EMAIL_RE.test(email) || !password || password.length > MAX_PASSWORD_LENGTH) {
        return errorResponse("Introduce correo electrónico y contraseña.", 400);
      }

      const ipScope = `ip:${ip}`;
      const emailScope = `email:${email}`;
      const ipLimited = await isRateLimited(sql, "login", [ipScope], 25, 15);
      const emailLimited = await isRateLimited(sql, "login", [emailScope], 10, 15);
      if (ipLimited || emailLimited) {
        logSecurityEvent("login_rate_limited", { ip, email, ipLimited, emailLimited }, "warn");
        return errorResponse(
          "Demasiados intentos fallidos. Espera 15 minutos antes de volver a intentarlo.",
          429,
        );
      }

      const rows = await sql<
        Array<{
          id: string;
          email: string;
          full_name: string;
          password_hash: string;
          must_change_password: boolean;
          disabled: boolean;
          temp_password_expires_at: Date | string | null;
        }>
      >`
        SELECT id, email, full_name, password_hash, must_change_password, disabled, temp_password_expires_at
        FROM public.app_users
        WHERE email = ${email}
        LIMIT 1
      `;
      const user = rows[0];
      const verified = await verifyPasswordConstantTime(password, user?.password_hash ?? null);
      if (!user || !verified) {
        await recordRateLimitFailure(sql, "login", [ipScope, emailScope]);
        logSecurityEvent("login_failed", { ip, email }, "warn");
        return errorResponse("Correo o contraseña incorrectos.", 401);
      }

      if (user.disabled) {
        logSecurityEvent("login_disabled_account", { userId: user.id, email: user.email, ip }, "warn");
        return errorResponse("Esta cuenta ha sido desactivada por el Jefe de Cocina.", 403);
      }

      if (user.must_change_password && user.temp_password_expires_at) {
        const expMs = new Date(user.temp_password_expires_at).getTime();
        if (!Number.isNaN(expMs) && expMs < Date.now()) {
          logSecurityEvent("login_temp_password_expired", { userId: user.id, email: user.email, ip }, "warn");
          return errorResponse(
            "Tu contraseña temporal ha caducado. Pide al Jefe de Cocina que te genere una nueva.",
            401,
          );
        }
      }

      await clearRateLimitScope(sql, "login", emailScope);
      const token = await createUserSession(sql, user.id, { userAgent, ipAddress: ip });
      logSecurityEvent("login_success", { userId: user.id, email: user.email, ip });
      return jsonResponse(
        {
          user: {
            id: user.id,
            email: user.email,
            fullName: user.full_name,
            mustChangePassword: Boolean(user.must_change_password),
          },
        },
        200,
        { "set-cookie": buildSessionCookie(request, token) },
      );
    }

    if (pathname === "/api/auth/recover-with-code" && method === "POST") {
      const body = await readJsonBody<{
        email?: unknown;
        recoveryCode?: unknown;
        newPassword?: unknown;
      }>(request);
      const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
      const recoveryCode = typeof body?.recoveryCode === "string" ? body.recoveryCode : "";
      const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";

      if (!EMAIL_RE.test(email) || !recoveryCode.trim()) {
        return errorResponse("Introduce correo electrónico y código de recuperación.", 400);
      }
      const passwordError = validateNewPassword(newPassword);
      if (passwordError) return errorResponse(passwordError, 400);

      const ipScope = `ip:${ip}`;
      const emailScope = `email:${email}`;
      if (await isRateLimited(sql, "recover_code", [ipScope, emailScope], 5, 15)) {
        logSecurityEvent("admin_recovery_rate_limited", { ip, email }, "warn");
        return errorResponse(
          "Demasiados intentos de recuperación. Espera 15 minutos antes de volver a intentarlo.",
          429,
        );
      }

      const codeHash = hashRecoveryCode(recoveryCode);
      const userRows = await sql<
        Array<{
          id: string;
          email: string;
          full_name: string;
          disabled: boolean;
        }>
      >`
        SELECT DISTINCT u.id, u.email, u.full_name, u.disabled
        FROM public.app_users u
        JOIN public.kitchen_members km ON km.user_id = u.id
        WHERE u.email = ${email}
          AND u.disabled = false
          AND km.role = 'admin'
        LIMIT 1
      `;
      const targetUser = userRows[0];
      const matchedCodes = targetUser
        ? await sql<Array<{ id: string }>>`
            SELECT id
            FROM public.admin_recovery_codes
            WHERE user_id = ${targetUser.id}
              AND code_hash = ${codeHash}
              AND used_at IS NULL
            LIMIT 1
          `
        : [];
      const matchedCode = matchedCodes[0];

      if (!targetUser || !matchedCode) {
        await recordRateLimitFailure(sql, "recover_code", [ipScope, emailScope]);
        logSecurityEvent("admin_recovery_failed", { ip, email }, "warn");
        return errorResponse("Correo o código de recuperación no válido.", 401);
      }

      const nextHash = await hashPassword(newPassword);
      await sql.begin(async (tx) => {
        const q = tx as unknown as DbSql;
        await q`
          UPDATE public.admin_recovery_codes
          SET used_at = now()
          WHERE id = ${matchedCode.id}
        `;
        await q`
          UPDATE public.app_users
          SET password_hash = ${nextHash},
              must_change_password = false,
              temp_password_expires_at = NULL
          WHERE id = ${targetUser.id}
        `;
      });
      await revokeAllUserSessions(sql, targetUser.id);
      const token = await createUserSession(sql, targetUser.id, { userAgent, ipAddress: ip });
      await clearRateLimitScope(sql, "recover_code", emailScope);
      logSecurityEvent("admin_account_recovered", {
        userId: targetUser.id,
        email: targetUser.email,
        ip,
      });

      return jsonResponse(
        {
          user: {
            id: targetUser.id,
            email: targetUser.email,
            fullName: targetUser.full_name,
            mustChangePassword: false,
          },
        },
        200,
        { "set-cookie": buildSessionCookie(request, token) },
      );
    }

    if (pathname === "/api/auth/logout" && method === "POST") {
      const auth = await requireAuthUser(sql, request);
      if (auth) {
        await deleteUserSession(sql, auth.tokenHash);
        logSecurityEvent("logout", { userId: auth.user.id, ip });
      }
      return jsonResponse({ ok: true }, 200, { "set-cookie": buildClearSessionCookie(request) });
    }

    // All endpoints below require a valid authenticated session
    const auth: AuthContext | null = await requireAuthUser(sql, request);
    if (!auth) {
      return errorResponse("Sesión no iniciada o caducada.", 401);
    }
    const currentUser = auth.user;

    const isAllowedWhileMustChange =
      (pathname === "/api/auth/me" && method === "GET") ||
      (pathname === "/api/auth/change-password" && method === "POST");
    if (currentUser.mustChangePassword && !isAllowedWhileMustChange) {
      logSecurityEvent(
        "must_change_password_blocked",
        { userId: currentUser.id, path: pathname, ip },
        "warn",
      );
      return jsonResponse(
        {
          error: "Debes cambiar tu contraseña temporal antes de continuar.",
          code: "MUST_CHANGE_PASSWORD",
        },
        403,
      );
    }

    if (pathname === "/api/auth/me" && method === "GET") {
      return jsonResponse({ user: currentUser });
    }

    if (pathname === "/api/auth/change-password" && method === "POST") {
      const body = await readJsonBody<{ currentPassword?: unknown; password?: unknown }>(request);
      const currentPassword =
        typeof body?.currentPassword === "string" ? body.currentPassword : "";
      const newPassword = typeof body?.password === "string" ? body.password : "";

      const passwordError = validateNewPassword(newPassword);
      if (passwordError) return errorResponse(passwordError, 400);

      const changeScope = `user:${currentUser.id}`;
      if (!currentUser.mustChangePassword) {
        if (await isRateLimited(sql, "change_password", [changeScope], 10, 15)) {
          logSecurityEvent("password_change_rate_limited", { userId: currentUser.id, ip }, "warn");
          return errorResponse(
            "Demasiados intentos de cambio de contraseña. Espera 15 minutos.",
            429,
          );
        }
        if (!currentPassword) {
          return errorResponse("Introduce tu contraseña actual.", 400);
        }
        const userRows = await sql<Array<{ password_hash: string }>>`
          SELECT password_hash FROM public.app_users WHERE id = ${currentUser.id} LIMIT 1
        `;
        const currentHash = userRows[0]?.password_hash ?? null;
        if (!currentHash || !(await verifyPassword(currentPassword, currentHash))) {
          await recordRateLimitFailure(sql, "change_password", [changeScope]);
          logSecurityEvent("password_change_failed", { userId: currentUser.id, ip }, "warn");
          return errorResponse("La contraseña actual no es correcta.", 401);
        }
        if (newPassword === currentPassword) {
          return errorResponse("La nueva contraseña debe ser diferente a la actual.", 400);
        }
      }

      const nextHash = await hashPassword(newPassword);
      await sql`
        UPDATE public.app_users
        SET password_hash = ${nextHash},
            must_change_password = false,
            temp_password_expires_at = NULL
        WHERE id = ${currentUser.id}
      `;
      await revokeAllUserSessions(sql, currentUser.id);
      const freshToken = await createUserSession(sql, currentUser.id, {
        userAgent,
        ipAddress: ip,
      });
      await clearRateLimitScope(sql, "change_password", changeScope);
      logSecurityEvent("password_changed", { userId: currentUser.id, ip });

      return jsonResponse(
        {
          user: {
            ...currentUser,
            mustChangePassword: false,
          },
        },
        200,
        { "set-cookie": buildSessionCookie(request, freshToken) },
      );
    }

    if (pathname === "/api/auth/sessions" && method === "GET") {
      const rows = await sql<
        Array<{
          token_hash: string;
          created_at: Date | string;
          expires_at: Date | string;
          last_seen_at: Date | string;
          user_agent: string | null;
          ip_address: string | null;
        }>
      >`
        SELECT token_hash, created_at, expires_at, last_seen_at, user_agent, ip_address
        FROM public.app_sessions
        WHERE user_id = ${currentUser.id}
          AND expires_at > now()
        ORDER BY created_at DESC
      `;
      return jsonResponse({
        sessions: rows.map((r) => ({
          id: r.token_hash.slice(0, 12),
          createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
          expiresAt: r.expires_at instanceof Date ? r.expires_at.toISOString() : String(r.expires_at),
          lastSeenAt:
            r.last_seen_at instanceof Date ? r.last_seen_at.toISOString() : String(r.last_seen_at),
          userAgent: r.user_agent ?? "",
          ipAddress: r.ip_address ?? "",
          isCurrent: r.token_hash === auth.tokenHash,
        })),
      });
    }

    if (pathname === "/api/auth/sessions/revoke-others" && method === "POST") {
      const deleted = await sql<Array<{ token_hash: string }>>`
        DELETE FROM public.app_sessions
        WHERE user_id = ${currentUser.id}
          AND token_hash <> ${auth.tokenHash}
        RETURNING token_hash
      `;
      logSecurityEvent("sessions_revoked_others", {
        userId: currentUser.id,
        revoked: deleted.length,
        ip,
      });
      return jsonResponse({ ok: true, revoked: deleted.length });
    }

    if (pathname === "/api/auth/recovery-codes" && method === "GET") {
      const adminRows = await sql<Array<{ kitchen_id: string }>>`
        SELECT kitchen_id
        FROM public.kitchen_members
        WHERE user_id = ${currentUser.id}
          AND role = 'admin'
        LIMIT 1
      `;
      if (adminRows.length === 0) {
        return errorResponse("Solo los administradores disponen de códigos de recuperación.", 403);
      }
      const countRows = await sql<Array<{ cnt: number }>>`
        SELECT count(*)::int AS cnt
        FROM public.admin_recovery_codes
        WHERE user_id = ${currentUser.id}
          AND used_at IS NULL
      `;
      return jsonResponse({ remainingCount: Number(countRows[0]?.cnt ?? 0) });
    }

    if (pathname === "/api/auth/recovery-codes/regenerate" && method === "POST") {
      const adminRows = await sql<Array<{ kitchen_id: string }>>`
        SELECT kitchen_id
        FROM public.kitchen_members
        WHERE user_id = ${currentUser.id}
          AND role = 'admin'
        LIMIT 1
      `;
      if (adminRows.length === 0) {
        return errorResponse("Solo los administradores disponen de códigos de recuperación.", 403);
      }

      const changeScope = `user:${currentUser.id}`;
      if (await isRateLimited(sql, "change_password", [changeScope], 10, 15)) {
        return errorResponse("Demasiados intentos. Espera 15 minutos antes de volver a intentarlo.", 429);
      }

      const body = await readJsonBody<{ currentPassword?: unknown }>(request);
      const currentPassword =
        typeof body?.currentPassword === "string" ? body.currentPassword : "";
      if (!currentPassword) {
        return errorResponse("Introduce tu contraseña actual para generar códigos nuevos.", 400);
      }
      const userRows = await sql<Array<{ password_hash: string }>>`
        SELECT password_hash FROM public.app_users WHERE id = ${currentUser.id} LIMIT 1
      `;
      const currentHash = userRows[0]?.password_hash ?? null;
      if (!currentHash || !(await verifyPassword(currentPassword, currentHash))) {
        await recordRateLimitFailure(sql, "change_password", [changeScope]);
        logSecurityEvent("recovery_codes_auth_failed", { userId: currentUser.id, ip }, "warn");
        return errorResponse("La contraseña actual no es correcta.", 401);
      }
      await clearRateLimitScope(sql, "change_password", changeScope);

      const codes = generateRecoveryCodes(6);
      await sql.begin(async (tx) => {
        const q = tx as unknown as DbSql;
        await q`
          DELETE FROM public.admin_recovery_codes
          WHERE user_id = ${currentUser.id}
        `;
        for (const code of codes) {
          await q`
            INSERT INTO public.admin_recovery_codes (user_id, code_hash)
            VALUES (${currentUser.id}, ${hashRecoveryCode(code)})
          `;
        }
      });

      logSecurityEvent("recovery_codes_regenerated", { userId: currentUser.id, count: codes.length, ip });
      return jsonResponse({ codes, remainingCount: codes.length });
    }

    // --- KITCHEN ROUTES ---
    if (pathname === "/api/kitchen" && method === "GET") {
      const rows = await sql<
        Array<{
          id: string;
          name: string;
          invite_code: string;
          created_by: string;
          member_role: "admin" | "segundo";
        }>
      >`
        SELECT k.id, k.name, k.invite_code, k.created_by, km.role AS member_role
        FROM public.kitchens k
        JOIN public.kitchen_members km ON km.kitchen_id = k.id
        WHERE km.user_id = ${currentUser.id}
        ORDER BY k.created_at ASC
        LIMIT 1
      `;
      const kitchen = rows[0];
      return jsonResponse({
        kitchen: kitchen
          ? toKitchenDto(kitchen, { isAdmin: isKitchenAdmin(kitchen, currentUser.id) })
          : null,
      });
    }

    if (pathname === "/api/kitchen" && method === "POST") {
      if (!isPublicSignupFlagEnabled()) {
        const existingKitchens = await sql<Array<{ cnt: number }>>`
          SELECT count(*)::int AS cnt FROM public.kitchens
        `;
        const totalKitchens = Number(existingKitchens[0]?.cnt ?? 0);
        if (totalKitchens > 0) {
          const adminMembership = await sql<Array<{ kitchen_id: string }>>`
            SELECT kitchen_id
            FROM public.kitchen_members
            WHERE user_id = ${currentUser.id}
              AND role = 'admin'
            LIMIT 1
          `;
          if (adminMembership.length === 0) {
            logSecurityEvent("kitchen_create_forbidden", { userId: currentUser.id, ip }, "warn");
            return errorResponse("Solo un administrador puede crear cocinas adicionales.", 403);
          }
        }
      }

      const body = await readJsonBody<{
        name?: unknown;
        initial?: { draft?: unknown; history?: unknown; schedule?: unknown };
      }>(request, STATE_JSON_MAX_BYTES);
      const name =
        typeof body?.name === "string" && body.name.trim() ? body.name.trim() : "Cocina Principal";
      const dateKey = getCanaryNow().dateKey;
      const initialDraft = normalizeDraftForDay(body?.initial?.draft, dateKey);
      const initialHistory = normalizeHistoryList(body?.initial?.history);
      const initialSchedule = normalizeSchedule(body?.initial?.schedule);

      const created = await sql.begin(async (tx) => {
        const q = tx as unknown as DbSql;
        const rows = await q<
          Array<{ id: string; name: string; invite_code: string; created_by: string }>
        >`
          INSERT INTO public.kitchens (name, created_by)
          VALUES (${name}, ${currentUser.id})
          RETURNING id, name, invite_code, created_by
        `;
        const row = rows[0];
        if (!row) throw new Error("No se pudo crear la cocina.");

        await q`
          INSERT INTO public.kitchen_members (kitchen_id, user_id, role)
          VALUES (${row.id}, ${currentUser.id}, 'admin')
          ON CONFLICT DO NOTHING
        `;

        await q`
          INSERT INTO public.kitchen_state (kitchen_id, draft, history, schedule, updated_by, updated_at)
          VALUES (
            ${row.id},
            ${toJsonbParam(sql, initialDraft)},
            ${toJsonbParam(sql, initialHistory)},
            ${toJsonbParam(sql, initialSchedule)},
            ${currentUser.id},
            now()
          )
        `;

        if (initialHistory.length > 0) {
          await upsertShiftRecords(q, row.id, initialHistory);
        }

        return row;
      });

      return jsonResponse({ kitchen: toKitchenDto(created, { isAdmin: true }) }, 201);
    }

    if (pathname === "/api/kitchen/join" && method === "POST") {
      const body = await readJsonBody<{ code?: unknown }>(request);
      const rawCode = typeof body?.code === "string" ? body.code.trim().toUpperCase() : "";
      const normalizedCode = rawCode.replace(/-/g, "");

      const recentFailures = await sql<Array<{ cnt: string }>>`
        SELECT count(*)::text AS cnt
        FROM public.kitchen_join_attempts
        WHERE user_id = ${currentUser.id}
          AND success = false
          AND attempted_at >= now() - interval '15 minutes'
      `;
      if (Number(recentFailures[0]?.cnt ?? "0") >= 5) {
        return errorResponse(
          "Demasiados intentos fallidos. Espera 15 minutos antes de volver a intentarlo.",
          429,
        );
      }

      if (normalizedCode.length < 6) {
        await sql`
          INSERT INTO public.kitchen_join_attempts (user_id, success)
          VALUES (${currentUser.id}, false)
        `;
        return errorResponse("Código de invitación no válido.", 400);
      }

      const found = await sql<
        Array<{ id: string; name: string; invite_code: string; created_by: string }>
      >`
        SELECT id, name, invite_code, created_by
        FROM public.kitchens
        WHERE replace(upper(trim(invite_code)), '-', '') = ${normalizedCode}
        LIMIT 1
      `;
      const kitchen = found[0];
      if (!kitchen) {
        await sql`
          INSERT INTO public.kitchen_join_attempts (user_id, success)
          VALUES (${currentUser.id}, false)
        `;
        return errorResponse("No se encontró ninguna cocina con ese código.", 404);
      }

      await sql`
        INSERT INTO public.kitchen_members (kitchen_id, user_id, role)
        VALUES (${kitchen.id}, ${currentUser.id}, 'segundo')
        ON CONFLICT DO NOTHING
      `;
      await sql`
        INSERT INTO public.kitchen_join_attempts (user_id, success)
        VALUES (${currentUser.id}, true)
      `;

      const membershipRows = await sql<Array<{ role: "admin" | "segundo" }>>`
        SELECT role
        FROM public.kitchen_members
        WHERE kitchen_id = ${kitchen.id}
          AND user_id = ${currentUser.id}
        LIMIT 1
      `;
      const memberRole = membershipRows[0]?.role ?? "segundo";
      const isJoinedAdmin = isKitchenAdmin(
        { created_by: kitchen.created_by, member_role: memberRole },
        currentUser.id,
      );

      return jsonResponse({
        kitchen: toKitchenDto(
          { ...kitchen, member_role: memberRole },
          { isAdmin: isJoinedAdmin },
        ),
      });
    }

    // --- UPLOADS ---
    if (pathname === "/api/uploads" && method === "POST") {
      const body = await readJsonBody<{ kitchenId?: unknown; fileName?: unknown; dataUrl?: unknown }>(
        request,
        UPLOAD_JSON_MAX_BYTES,
      );
      const kitchenId = typeof body?.kitchenId === "string" ? body.kitchenId : "";
      const fileName = typeof body?.fileName === "string" ? body.fileName : "incidencia.jpg";
      const dataUrl = typeof body?.dataUrl === "string" ? body.dataUrl : "";

      const memberKitchen = await getMemberKitchen(sql, currentUser.id, kitchenId);
      if (!memberKitchen) return errorResponse("No tienes acceso a esta cocina.", 403);

      try {
        const saved = await saveIncidentImage(kitchenId, dataUrl, fileName);
        return jsonResponse(saved, 201);
      } catch (err) {
        return errorResponse(
          err instanceof Error ? err.message : "No se pudo guardar la imagen de incidencia.",
          400,
        );
      }
    }

    const uploadMatch = /^\/api\/uploads\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(pathname);
    if (uploadMatch && method === "GET") {
      const [, kitchenId = "", yearMonth = "", filename = ""] = uploadMatch;
      const memberKitchen = await getMemberKitchen(sql, currentUser.id, kitchenId);
      if (!memberKitchen) return errorResponse("No tienes acceso a esta foto.", 403);

      const image = await readIncidentImage(kitchenId, yearMonth, filename);
      if (!image) return errorResponse("Imagen no encontrada.", 404);

      return new Response(new Uint8Array(image.buffer), {
        status: 200,
        headers: {
          "content-type": image.contentType,
          "content-disposition": "inline",
          "x-content-type-options": "nosniff",
          "cache-control": "private, max-age=31536000, immutable",
        },
      });
    }

    // --- PUSH ROUTES ---
    if (pathname === "/api/push/subscribe" && method === "POST") {
      const body = await readJsonBody<{
        kitchenId?: unknown;
        subscription?: {
          endpoint?: unknown;
          keys?: { p256dh?: unknown; auth?: unknown };
        };
        preferences?: {
          enabled?: unknown;
          criticalOnly?: unknown;
        };
      }>(request);
      const kitchenId = typeof body?.kitchenId === "string" ? body.kitchenId : "";
      const memberKitchen = await getMemberKitchen(sql, currentUser.id, kitchenId);
      if (!memberKitchen) return errorResponse("No tienes acceso a esta cocina.", 403);

      const sub = body?.subscription;
      const endpoint = typeof sub?.endpoint === "string" ? sub.endpoint.trim() : "";
      const p256dh = typeof sub?.keys?.p256dh === "string" ? sub.keys.p256dh.trim() : "";
      const authKey = typeof sub?.keys?.auth === "string" ? sub.keys.auth.trim() : "";
      if (!endpoint || !p256dh || !authKey) {
        return errorResponse("Suscripción Web Push incompleta.", 400);
      }
      if (!isAllowedPushEndpoint(endpoint)) {
        logSecurityEvent("push_endpoint_rejected", { userId: currentUser.id, ip }, "warn");
        return errorResponse("Endpoint de notificación Web Push no permitido.", 400);
      }

      const chefRole = isKitchenAdmin(memberKitchen, currentUser.id) ? "jefe" : "segundo";
      const userAgent = request.headers.get("user-agent") ?? "";
      const enabled =
        typeof body?.preferences?.enabled === "boolean" ? body.preferences.enabled : true;
      const criticalOnly =
        typeof body?.preferences?.criticalOnly === "boolean"
          ? body.preferences.criticalOnly
          : false;

      await sql`
        INSERT INTO public.push_subscriptions (
          kitchen_id, user_id, chef_role, endpoint, p256dh, auth, user_agent, enabled, critical_only, updated_at
        ) VALUES (
          ${kitchenId}, ${currentUser.id}, ${chefRole}, ${endpoint}, ${p256dh}, ${authKey}, ${userAgent}, ${enabled}, ${criticalOnly}, now()
        )
        ON CONFLICT (endpoint) DO UPDATE SET
          kitchen_id = EXCLUDED.kitchen_id,
          user_id = EXCLUDED.user_id,
          chef_role = EXCLUDED.chef_role,
          p256dh = EXCLUDED.p256dh,
          auth = EXCLUDED.auth,
          user_agent = EXCLUDED.user_agent,
          enabled = EXCLUDED.enabled,
          critical_only = EXCLUDED.critical_only,
          updated_at = now()
      `;

      return jsonResponse({ ok: true });
    }

    if (pathname === "/api/push/preferences" && method === "PATCH") {
      const body = await readJsonBody<{
        kitchenId?: unknown;
        enabled?: unknown;
        criticalOnly?: unknown;
        endpoint?: unknown;
      }>(request);
      const kitchenId = typeof body?.kitchenId === "string" ? body.kitchenId : "";
      const memberKitchen = await getMemberKitchen(sql, currentUser.id, kitchenId);
      if (!memberKitchen) return errorResponse("No tienes acceso a esta cocina.", 403);

      const enabled = typeof body?.enabled === "boolean" ? body.enabled : true;
      const criticalOnly = typeof body?.criticalOnly === "boolean" ? body.criticalOnly : false;
      const endpoint = typeof body?.endpoint === "string" ? body.endpoint.trim() : "";

      const updatedRows = endpoint
        ? await sql<Array<{ id: string }>>`
            UPDATE public.push_subscriptions
            SET enabled = ${enabled},
                critical_only = ${criticalOnly},
                updated_at = now()
            WHERE kitchen_id = ${kitchenId}
              AND user_id = ${currentUser.id}
              AND endpoint = ${endpoint}
            RETURNING id
          `
        : await sql<Array<{ id: string }>>`
            UPDATE public.push_subscriptions
            SET enabled = ${enabled},
                critical_only = ${criticalOnly},
                updated_at = now()
            WHERE kitchen_id = ${kitchenId}
              AND user_id = ${currentUser.id}
            RETURNING id
          `;

      return jsonResponse({ ok: true, updated: updatedRows.length });
    }

    if (pathname === "/api/push/test" && method === "POST") {
      const body = await readJsonBody<{ kitchenId?: unknown }>(request);
      const kitchenId = typeof body?.kitchenId === "string" ? body.kitchenId : "";
      const memberKitchen = await getMemberKitchen(sql, currentUser.id, kitchenId);
      if (!memberKitchen) return errorResponse("No tienes acceso a esta cocina.", 403);

      const res = await sendTestPushForUser(sql, kitchenId, currentUser.id);
      return jsonResponse(res, res.ok ? 200 : 400);
    }

    if (pathname === "/api/push/unsubscribe" && method === "POST") {
      const body = await readJsonBody<{ endpoint?: unknown }>(request);
      const endpoint = typeof body?.endpoint === "string" ? body.endpoint.trim() : "";
      if (!endpoint) {
        return jsonResponse({ ok: true, removed: 0 });
      }
      const removedRows = await sql<Array<{ id: string }>>`
        DELETE FROM public.push_subscriptions
        WHERE user_id = ${currentUser.id}
          AND endpoint = ${endpoint}
        RETURNING id
      `;
      return jsonResponse({ ok: true, removed: removedRows.length });
    }

    // --- KITCHEN SCOPED ROUTES ---
    const kitchenMatch = /^\/api\/kitchen\/([^/]+)(?:\/(.+))?$/.exec(pathname);
    if (kitchenMatch) {
      const kitchenId = kitchenMatch[1] ?? "";
      const subPath = kitchenMatch[2] ?? "";

      const memberKitchen = await getMemberKitchen(sql, currentUser.id, kitchenId);
      if (!memberKitchen) return errorResponse("No tienes acceso a esta cocina.", 403);
      const isAdmin = isKitchenAdmin(memberKitchen, currentUser.id);

      if (!subPath && method === "GET") {
        return jsonResponse({ kitchen: toKitchenDto(memberKitchen, { isAdmin }) });
      }

      if (subPath === "state" && method === "GET") {
        const activeDay = url.searchParams.get("day")?.trim() || getCanaryNow().dateKey;
        const rows = await sql<
          Array<{
            draft: unknown;
            history: unknown;
            schedule: unknown;
            updated_by: string | null;
            updated_at: Date | string;
          }>
        >`
          SELECT draft, history, schedule, updated_by, updated_at
          FROM public.kitchen_state
          WHERE kitchen_id = ${kitchenId}
          LIMIT 1
        `;
        const row = rows[0];
        if (!row) return jsonResponse({ state: null });
        const rawDraft = unwrapJsonValue(row.draft);
        if (rawDraft && typeof rawDraft === "object" && !Array.isArray(rawDraft)) {
          const rawDateKey =
            typeof (rawDraft as Record<string, unknown>)["dateKey"] === "string"
              ? String((rawDraft as Record<string, unknown>)["dateKey"]).trim()
              : "";
          if (isValidDateKey(rawDateKey) && rawDateKey < activeDay) {
            try {
              const previousDayDraft = normalizeDraftForDay(rawDraft, rawDateKey);
              await upsertDailyRecord(sql, sql, kitchenId, previousDayDraft, row.updated_by, true);
            } catch (err) {
              console.warn("[archive] Error archivando día previo en GET /state:", err);
            }
          }
        }
        const updatedAtIso =
          row.updated_at instanceof Date
            ? row.updated_at.toISOString()
            : new Date(row.updated_at).toISOString();
        const normalizedDraft = normalizeDraftForDay(rawDraft, activeDay);
        return jsonResponse({
          state: {
            draft: isAdmin ? normalizedDraft : sanitizeDraftForNonAdminRead(normalizedDraft),
            history: normalizeHistoryList(unwrapJsonValue(row.history)),
            schedule: normalizeSchedule(unwrapJsonValue(row.schedule)),
            updatedBy: row.updated_by,
            updatedAt: updatedAtIso,
          },
        });
      }

      if (subPath === "daily-records" && method === "GET") {
        const rawFrom = url.searchParams.get("from")?.trim() ?? "";
        const rawTo = url.searchParams.get("to")?.trim() ?? "";
        const fromDate = rawFrom && isValidDateKey(rawFrom) ? rawFrom : null;
        const toDate = rawTo && isValidDateKey(rawTo) ? rawTo : null;

        const dailyRows = await sql<Array<{ payload: unknown }>>`
          SELECT payload
          FROM public.daily_records
          WHERE kitchen_id = ${kitchenId}
            AND has_activity = true
            AND (${fromDate}::date IS NULL OR date_key >= ${fromDate}::date)
            AND (${toDate}::date IS NULL OR date_key <= ${toDate}::date)
          ORDER BY date_key DESC
          LIMIT 400
        `;

        const shiftRows = await sql<Array<{ payload: unknown }>>`
          SELECT payload
          FROM public.shift_records
          WHERE kitchen_id = ${kitchenId}
            AND (${fromDate}::date IS NULL OR date_key >= ${fromDate}::date)
            AND (${toDate}::date IS NULL OR date_key <= ${toDate}::date)
          ORDER BY date_key DESC, signed_at DESC
          LIMIT 1200
        `;

        const dailyRecords: DailyArchiveRecord[] = dailyRows
          .map((r) => normalizeDailyArchiveRecord(unwrapJsonValue(r.payload)))
          .filter((item): item is DailyArchiveRecord => Boolean(item));

        const shiftRecords: SavedShiftRecord[] = normalizeHistoryList(
          shiftRows.map((r) => unwrapJsonValue(r.payload)),
        );

        return jsonResponse({ dailyRecords, shiftRecords });
      }

      if (subPath === "state" && method === "PUT") {
        const body = await readJsonBody<{
          draft?: DailyDraft;
          history?: SavedShiftRecord[];
          schedule?: unknown;
          expectedUpdatedAt?: string;
        }>(request, STATE_JSON_MAX_BYTES);
        if (!body) return errorResponse("Cuerpo JSON inválido.", 400);

        const activeDay = getCanaryNow().dateKey;

        const outcome = await sql.begin(async (tx) => {
          const q = tx as unknown as DbSql;
          const rows = await q<
            Array<{
              draft: unknown;
              history: unknown;
              schedule: unknown;
              updated_at: Date | string;
            }>
          >`
            SELECT draft, history, schedule, updated_at
            FROM public.kitchen_state
            WHERE kitchen_id = ${kitchenId}
            FOR UPDATE
          `;
          const existing = rows[0];
          if (!existing) {
            return { conflict: true as const };
          }

          const currentUpdatedAt =
            existing.updated_at instanceof Date
              ? existing.updated_at.toISOString()
              : new Date(existing.updated_at).toISOString();

          if (body.expectedUpdatedAt) {
            const expectedMs = Date.parse(body.expectedUpdatedAt);
            const currentMs = Date.parse(currentUpdatedAt);
            if (!Number.isNaN(expectedMs) && !Number.isNaN(currentMs) && expectedMs !== currentMs) {
              return { conflict: true as const };
            }
          }

          const rawExistingDraft = unwrapJsonValue(existing.draft);
          if (rawExistingDraft && typeof rawExistingDraft === "object" && !Array.isArray(rawExistingDraft)) {
            const prevDateKey =
              typeof (rawExistingDraft as Record<string, unknown>)["dateKey"] === "string"
                ? String((rawExistingDraft as Record<string, unknown>)["dateKey"]).trim()
                : "";
            if (isValidDateKey(prevDateKey) && prevDateKey !== activeDay) {
              await upsertDailyRecord(
                q,
                sql,
                kitchenId,
                normalizeDraftForDay(rawExistingDraft, prevDateKey),
                currentUser.id,
                false,
              );
            }
          }

          const existingDraft = normalizeDraftForDay(rawExistingDraft, activeDay);
          const existingHistory = normalizeHistoryList(unwrapJsonValue(existing.history));
          const existingSchedule = normalizeSchedule(unwrapJsonValue(existing.schedule));

          let nextDraft =
            body.draft !== undefined ? normalizeDraftForDay(body.draft, activeDay) : existingDraft;

          if (!isAdmin) {
            nextDraft = reconcileNonAdminDraftUpdate(existingDraft, nextDraft);
          }

          let nextHistory = existingHistory;
          const newlyAddedRecords: SavedShiftRecord[] = [];
          if (body.history !== undefined) {
            const incoming = normalizeHistoryList(body.history);
            const existingIds = new Set(existingHistory.map((item) => item.id));
            const merged = [...existingHistory];
            for (const item of incoming) {
              if (!existingIds.has(item.id)) {
                existingIds.add(item.id);
                merged.push(item);
                newlyAddedRecords.push(item);
              }
            }
            nextHistory = merged;
          }

          const nextSchedule =
            isAdmin && body.schedule !== undefined
              ? normalizeSchedule(body.schedule)
              : existingSchedule;

          const updatedRows = await q<Array<{ updated_at: Date | string }>>`
            UPDATE public.kitchen_state
            SET draft = ${toJsonbParam(sql, nextDraft)},
                history = ${toJsonbParam(sql, nextHistory)},
                schedule = ${toJsonbParam(sql, nextSchedule)},
                updated_by = ${currentUser.id},
                updated_at = now()
            WHERE kitchen_id = ${kitchenId}
            RETURNING updated_at
          `;

          if (newlyAddedRecords.length > 0) {
            await upsertShiftRecords(q, kitchenId, newlyAddedRecords);
          }
          await upsertDailyRecord(q, sql, kitchenId, nextDraft, currentUser.id, false);

          const nextIso = updatedRows[0]?.updated_at
            ? new Date(updatedRows[0].updated_at).toISOString()
            : new Date().toISOString();

          return {
            conflict: false as const,
            updatedAt: nextIso,
            draft: nextDraft,
            history: nextHistory,
            schedule: nextSchedule,
          };
        });

        if (outcome.conflict) {
          return errorResponse("Conflicto de sincronización: la cocina cambió en el servidor.", 409);
        }

        broadcastKitchenState(kitchenId, {
          updatedAt: outcome.updatedAt,
          updatedBy: currentUser.id,
          draft: outcome.draft,
          nonAdminDraft: sanitizeDraftForNonAdminRead(outcome.draft),
          history: outcome.history,
          schedule: outcome.schedule,
        });

        return jsonResponse({ updatedAt: outcome.updatedAt });
      }

      if (subPath === "events" && method === "GET") {
        const encoder = new TextEncoder();
        let cleanup: (() => void) | null = null;
        let pingInterval: ReturnType<typeof setInterval> | null = null;

        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            const writeChunk = (text: string) => {
              try {
                controller.enqueue(encoder.encode(text));
              } catch {
                // Stream already closed
              }
            };

            writeChunk(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

            cleanup = subscribeKitchenEvents(kitchenId, isAdmin, (evt: KitchenRealtimeEvent) => {
              writeChunk(`event: ${evt.type}\ndata: ${JSON.stringify(evt)}\n\n`);
            });

            pingInterval = setInterval(() => {
              writeChunk(`: ping ${Date.now()}\n\n`);
            }, 25_000);
          },
          cancel() {
            if (pingInterval) clearInterval(pingInterval);
            if (cleanup) cleanup();
          },
        });

        return new Response(stream, {
          status: 200,
          headers: {
            "content-type": "text/event-stream; charset=utf-8",
            "cache-control": "no-cache, no-transform",
            connection: "keep-alive",
            "x-accel-buffering": "no",
          },
        });
      }

      if (subPath === "access-logs" && method === "GET") {
        if (!isAdmin) return errorResponse("Solo el administrador puede consultar accesos.", 403);
        const rows = await sql<
          Array<{
            id: string;
            user_id: string;
            user_label: string;
            event_type: string;
            created_at: Date | string;
          }>
        >`
          SELECT id, user_id, user_label, event_type, created_at
          FROM public.kitchen_access_logs
          WHERE kitchen_id = ${kitchenId}
          ORDER BY created_at DESC
          LIMIT 30
        `;
        return jsonResponse({
          logs: rows.map((r) => ({
            id: r.id,
            userId: r.user_id,
            userLabel: r.user_label,
            eventType: r.event_type === "salida" ? "salida" : "entrada",
            createdAt:
              r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
          })),
        });
      }

      if (subPath === "access-logs" && method === "POST") {
        const body = await readJsonBody<{ eventType?: unknown }>(request);
        const userLabel = formatUserIdentity({
          fullName: currentUser.fullName,
          email: currentUser.email,
        });
        const eventType = body?.eventType === "salida" ? "salida" : "entrada";

        const inserted = await sql<
          Array<{
            id: string;
            user_id: string;
            user_label: string;
            event_type: string;
            created_at: Date | string;
          }>
        >`
          INSERT INTO public.kitchen_access_logs (kitchen_id, user_id, user_label, event_type)
          VALUES (${kitchenId}, ${currentUser.id}, ${userLabel}, ${eventType})
          RETURNING id, user_id, user_label, event_type, created_at
        `;
        const row = inserted[0];
        if (row) {
          broadcastAccessLog(kitchenId, {
            id: row.id,
            userId: row.user_id,
            userLabel: row.user_label,
            eventType: row.event_type === "salida" ? "salida" : "entrada",
            createdAt:
              row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
          });
        }
        return jsonResponse({ ok: true }, 201);
      }

      if (subPath === "invite-code/rotate" && method === "POST") {
        if (!isAdmin) {
          return errorResponse("Solo el administrador puede rotar el código de invitación.", 403);
        }
        const rotated = await sql<Array<{ invite_code: string }>>`
          UPDATE public.kitchens
          SET invite_code = public.generate_kitchen_invite_code()
          WHERE id = ${kitchenId}
          RETURNING invite_code
        `;
        const nextCode = rotated[0]?.invite_code;
        if (!nextCode) return errorResponse("No se pudo regenerar el código.", 500);
        logSecurityEvent("admin_rotate_invite_code", {
          adminUserId: currentUser.id,
          kitchenId,
          ip,
        });
        return jsonResponse({ inviteCode: nextCode });
      }

      // --- ADMIN MEMBER & PASSWORD MANAGEMENT ---
      if (subPath === "members" && method === "GET") {
        if (!isAdmin) return errorResponse("Solo el administrador puede gestionar usuarios.", 403);
        const rows = await sql<
          Array<{
            id: string;
            email: string;
            full_name: string;
            role: "admin" | "segundo";
            must_change_password: boolean;
            disabled: boolean;
            temp_password_expires_at: Date | string | null;
            created_at: Date | string;
          }>
        >`
          SELECT
            u.id,
            u.email,
            u.full_name,
            km.role,
            u.must_change_password,
            u.disabled,
            u.temp_password_expires_at,
            km.created_at
          FROM public.kitchen_members km
          JOIN public.app_users u ON u.id = km.user_id
          WHERE km.kitchen_id = ${kitchenId}
          ORDER BY (km.role = 'admin') DESC, km.created_at ASC
        `;
        return jsonResponse({
          members: rows.map((r) => ({
            id: r.id,
            email: r.email,
            fullName: r.full_name,
            role: r.role,
            mustChangePassword: Boolean(r.must_change_password),
            disabled: Boolean(r.disabled),
            tempPasswordExpiresAt: r.temp_password_expires_at
              ? new Date(r.temp_password_expires_at).toISOString()
              : null,
            isOwner: r.id === memberKitchen.created_by,
            createdAt:
              r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
          })),
        });
      }

      if (subPath === "members" && method === "POST") {
        if (!isAdmin) return errorResponse("Solo el administrador puede crear cuentas.", 403);
        const body = await readJsonBody<{
          email?: unknown;
          fullName?: unknown;
          password?: unknown;
        }>(request);
        const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
        const fullName = typeof body?.fullName === "string" ? body.fullName.trim() : "";
        const customPassword = typeof body?.password === "string" ? body.password : "";

        if (!EMAIL_RE.test(email)) {
          return errorResponse("Introduce un correo electrónico válido.", 400);
        }
        if (!fullName) {
          return errorResponse("Introduce el nombre del compañero de cocina.", 400);
        }
        if (customPassword.length > 0) {
          const pwdError = validateNewPassword(customPassword);
          if (pwdError) return errorResponse(pwdError, 400);
        }

        const existingUser = await sql<Array<{ id: string }>>`
          SELECT id FROM public.app_users WHERE email = ${email} LIMIT 1
        `;
        if (existingUser.length > 0) {
          return errorResponse("Ya existe una cuenta registrada con ese correo electrónico.", 409);
        }

        const temporaryPassword = customPassword || generateTemporaryPassword();
        const passwordHash = await hashPassword(temporaryPassword);
        const tempExpiresAt = new Date(
          Date.now() + TEMP_PASSWORD_TTL_HOURS * 3600_000,
        ).toISOString();

        const createdMember = await sql.begin(async (tx) => {
          const q = tx as unknown as DbSql;
          const userRows = await q<
            Array<{
              id: string;
              email: string;
              full_name: string;
              must_change_password: boolean;
              disabled: boolean;
              temp_password_expires_at: Date | string | null;
              created_at: Date | string;
            }>
          >`
            INSERT INTO public.app_users (
              email, full_name, password_hash, must_change_password, temp_password_expires_at
            )
            VALUES (${email}, ${fullName}, ${passwordHash}, true, ${tempExpiresAt}::timestamptz)
            RETURNING id, email, full_name, must_change_password, disabled, temp_password_expires_at, created_at
          `;
          const created = userRows[0];
          if (!created) throw new Error("No se pudo crear el usuario.");
          await q`
            INSERT INTO public.kitchen_members (kitchen_id, user_id, role)
            VALUES (${kitchenId}, ${created.id}, 'segundo')
          `;
          return created;
        });

        logSecurityEvent("admin_create_member", {
          adminUserId: currentUser.id,
          targetUserId: createdMember.id,
          email: createdMember.email,
          kitchenId,
          ip,
        });

        return jsonResponse(
          {
            temporaryPassword,
            member: {
              id: createdMember.id,
              email: createdMember.email,
              fullName: createdMember.full_name,
              role: "segundo",
              mustChangePassword: Boolean(createdMember.must_change_password),
              disabled: Boolean(createdMember.disabled),
              tempPasswordExpiresAt: createdMember.temp_password_expires_at
                ? new Date(createdMember.temp_password_expires_at).toISOString()
                : null,
              isOwner: false,
              createdAt:
                createdMember.created_at instanceof Date
                  ? createdMember.created_at.toISOString()
                  : String(createdMember.created_at),
            },
          },
          201,
        );
      }

      const memberPatchDeleteMatch = /^members\/([^/]+)$/.exec(subPath);
      if (memberPatchDeleteMatch && method === "PATCH") {
        if (!isAdmin) return errorResponse("Solo el administrador puede editar usuarios.", 403);
        const targetUserId = memberPatchDeleteMatch[1] ?? "";
        if (!UUID_RE.test(targetUserId)) {
          return errorResponse("Identificador de usuario no válido.", 400);
        }
        const body = await readJsonBody<{
          fullName?: unknown;
          role?: unknown;
          disabled?: unknown;
        }>(request);
        if (!body) return errorResponse("Cuerpo JSON inválido.", 400);

        const memberRows = await sql<
          Array<{
            id: string;
            email: string;
            full_name: string;
            role: "admin" | "segundo";
            must_change_password: boolean;
            disabled: boolean;
            temp_password_expires_at: Date | string | null;
            created_at: Date | string;
          }>
        >`
          SELECT
            u.id,
            u.email,
            u.full_name,
            km.role,
            u.must_change_password,
            u.disabled,
            u.temp_password_expires_at,
            km.created_at
          FROM public.kitchen_members km
          JOIN public.app_users u ON u.id = km.user_id
          WHERE km.kitchen_id = ${kitchenId} AND km.user_id = ${targetUserId}
          LIMIT 1
        `;
        const target = memberRows[0];
        if (!target) {
          return errorResponse("Ese usuario no pertenece a esta cocina.", 404);
        }

        const isSelf = target.id === currentUser.id;
        const isOwner = target.id === memberKitchen.created_by;
        const nextFullName =
          typeof body.fullName === "string" ? body.fullName.trim() : target.full_name;
        if (!nextFullName) {
          return errorResponse("El nombre no puede quedar vacío.", 400);
        }
        const nextRole =
          body.role === "admin" || body.role === "segundo" ? body.role : target.role;
        const nextDisabled =
          typeof body.disabled === "boolean" ? body.disabled : Boolean(target.disabled);

        if ((isSelf || isOwner) && (nextRole !== "admin" || nextDisabled)) {
          return errorResponse(
            "No puedes desactivar ni retirar permisos de administración al propietario o a tu propia cuenta.",
            400,
          );
        }

        await sql.begin(async (tx) => {
          const q = tx as unknown as DbSql;
          await q`
            UPDATE public.app_users
            SET full_name = ${nextFullName},
                disabled = ${nextDisabled}
            WHERE id = ${target.id}
          `;
          await q`
            UPDATE public.kitchen_members
            SET role = ${nextRole}
            WHERE kitchen_id = ${kitchenId}
              AND user_id = ${target.id}
          `;
          if (nextDisabled) {
            await q`
              DELETE FROM public.push_subscriptions
              WHERE kitchen_id = ${kitchenId}
                AND user_id = ${target.id}
            `;
          }
        });

        if (nextDisabled) {
          await revokeAllUserSessions(sql, target.id);
        }

        logSecurityEvent("admin_update_member", {
          adminUserId: currentUser.id,
          targetUserId: target.id,
          kitchenId,
          nextRole,
          nextDisabled,
          ip,
        });

        return jsonResponse({
          member: {
            id: target.id,
            email: target.email,
            fullName: nextFullName,
            role: nextRole,
            mustChangePassword: Boolean(target.must_change_password),
            disabled: nextDisabled,
            tempPasswordExpiresAt: target.temp_password_expires_at
              ? new Date(target.temp_password_expires_at).toISOString()
              : null,
            isOwner,
            createdAt:
              target.created_at instanceof Date
                ? target.created_at.toISOString()
                : String(target.created_at),
          },
        });
      }

      if (memberPatchDeleteMatch && method === "DELETE") {
        if (!isAdmin) return errorResponse("Solo el administrador puede expulsar usuarios.", 403);
        const targetUserId = memberPatchDeleteMatch[1] ?? "";
        if (!UUID_RE.test(targetUserId)) {
          return errorResponse("Identificador de usuario no válido.", 400);
        }
        if (targetUserId === currentUser.id || targetUserId === memberKitchen.created_by) {
          return errorResponse(
            "No puedes expulsar al propietario de la cocina ni a tu propia cuenta.",
            400,
          );
        }

        const existingRows = await sql<Array<{ user_id: string }>>`
          SELECT user_id
          FROM public.kitchen_members
          WHERE kitchen_id = ${kitchenId}
            AND user_id = ${targetUserId}
          LIMIT 1
        `;
        if (existingRows.length === 0) {
          return errorResponse("Ese usuario no pertenece a esta cocina.", 404);
        }

        await sql.begin(async (tx) => {
          const q = tx as unknown as DbSql;
          await q`
            DELETE FROM public.kitchen_members
            WHERE kitchen_id = ${kitchenId}
              AND user_id = ${targetUserId}
          `;
          await q`
            DELETE FROM public.push_subscriptions
            WHERE kitchen_id = ${kitchenId}
              AND user_id = ${targetUserId}
          `;
          const remaining = await q<Array<{ kitchen_id: string }>>`
            SELECT kitchen_id
            FROM public.kitchen_members
            WHERE user_id = ${targetUserId}
            LIMIT 1
          `;
          if (remaining.length === 0) {
            await q`
              UPDATE public.app_users
              SET disabled = true
              WHERE id = ${targetUserId}
            `;
          }
        });

        await revokeAllUserSessions(sql, targetUserId);
        logSecurityEvent("admin_remove_member", {
          adminUserId: currentUser.id,
          targetUserId,
          kitchenId,
          ip,
        });

        return jsonResponse({ ok: true });
      }

      const resetMatch = /^members\/([^/]+)\/reset-password$/.exec(subPath);
      if (resetMatch && method === "POST") {
        if (!isAdmin) {
          return errorResponse("Solo el administrador puede restablecer contraseñas.", 403);
        }
        const targetUserId = resetMatch[1] ?? "";
        if (!UUID_RE.test(targetUserId)) {
          return errorResponse("Identificador de usuario no válido.", 400);
        }
        const body = await readJsonBody<{ password?: unknown }>(request);
        const customPassword = typeof body?.password === "string" ? body.password : "";
        if (customPassword.length > 0) {
          const pwdError = validateNewPassword(customPassword);
          if (pwdError) return errorResponse(pwdError, 400);
        }

        const memberRows = await sql<
          Array<{
            id: string;
            email: string;
            full_name: string;
            role: "admin" | "segundo";
            disabled: boolean;
            created_at: Date | string;
          }>
        >`
          SELECT u.id, u.email, u.full_name, km.role, u.disabled, km.created_at
          FROM public.kitchen_members km
          JOIN public.app_users u ON u.id = km.user_id
          WHERE km.kitchen_id = ${kitchenId} AND km.user_id = ${targetUserId}
          LIMIT 1
        `;
        const target = memberRows[0];
        if (!target) {
          return errorResponse("Ese usuario no pertenece a esta cocina.", 404);
        }

        const temporaryPassword = customPassword || generateTemporaryPassword();
        const passwordHash = await hashPassword(temporaryPassword);
        const tempExpiresAt = new Date(
          Date.now() + TEMP_PASSWORD_TTL_HOURS * 3600_000,
        ).toISOString();

        await sql`
          UPDATE public.app_users
          SET password_hash = ${passwordHash},
              must_change_password = true,
              temp_password_expires_at = ${tempExpiresAt}::timestamptz
          WHERE id = ${target.id}
        `;
        await revokeAllUserSessions(sql, target.id);
        logSecurityEvent("admin_reset_password", {
          adminUserId: currentUser.id,
          targetUserId: target.id,
          kitchenId,
          ip,
        });

        return jsonResponse({
          temporaryPassword,
          member: {
            id: target.id,
            email: target.email,
            fullName: target.full_name,
            role: target.role,
            mustChangePassword: true,
            disabled: Boolean(target.disabled),
            tempPasswordExpiresAt: tempExpiresAt,
            isOwner: target.id === memberKitchen.created_by,
            createdAt:
              target.created_at instanceof Date
                ? target.created_at.toISOString()
                : String(target.created_at),
          },
        });
      }
    }

  return errorResponse("Ruta API no encontrada.", 404);
}
