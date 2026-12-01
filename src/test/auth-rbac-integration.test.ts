import crypto from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultKitchenConfig, createEmptyDraft } from "@/lib/appcc-data";
import { createDefaultSchedule } from "@/lib/kitchen-schedule";
import type { SuppliersWorkspaceState } from "@/lib/suppliers-data";

interface UserRow {
  id: string;
  email: string;
  full_name: string;
  password_hash: string;
  must_change_password: boolean;
  disabled: boolean;
  temp_password_expires_at: string | null;
  created_at: string;
}

interface SessionRow {
  token_hash: string;
  user_id: string;
  expires_at: string;
  user_agent: string | null;
  ip_address: string | null;
  last_seen_at: string;
  created_at: string;
}

interface RateLimitRow {
  action: string;
  scope_key: string;
  attempted_at: number;
}

interface RecoveryCodeRow {
  id: string;
  user_id: string;
  code_hash: string;
  used_at: string | null;
}

interface KitchenRow {
  id: string;
  name: string;
  invite_code: string;
  created_by: string;
  created_at: string;
}

interface KitchenMemberRow {
  kitchen_id: string;
  user_id: string;
  role: "admin" | "segundo";
  created_at: string;
}

interface KitchenStateRow {
  kitchen_id: string;
  draft: unknown;
  history: unknown;
  schedule: unknown;
  updated_by: string;
  updated_at: string;
}

interface AccessLogRow {
  id: string;
  kitchen_id: string;
  user_id: string;
  user_label: string;
  event_type: string;
  created_at: string;
}

interface InMemoryStore {
  users: UserRow[];
  sessions: SessionRow[];
  rateLimits: RateLimitRow[];
  recoveryCodes: RecoveryCodeRow[];
  kitchens: KitchenRow[];
  members: KitchenMemberRow[];
  states: KitchenStateRow[];
  accessLogs: AccessLogRow[];
  pushSubscriptions: Array<{ kitchen_id: string; user_id: string; endpoint: string }>;
  dailyRecords: Array<{ kitchen_id: string; date_key: string; payload: unknown }>;
  shiftRecords: Array<{ kitchen_id: string; id: string; payload: unknown }>;
}

const mem: InMemoryStore = {
  users: [],
  sessions: [],
  rateLimits: [],
  recoveryCodes: [],
  kitchens: [],
  members: [],
  states: [],
  accessLogs: [],
  pushSubscriptions: [],
  dailyRecords: [],
  shiftRecords: [],
};

function resetMem(): void {
  mem.users = [];
  mem.sessions = [];
  mem.rateLimits = [];
  mem.recoveryCodes = [];
  mem.kitchens = [];
  mem.members = [];
  mem.states = [];
  mem.accessLogs = [];
  mem.pushSubscriptions = [];
  mem.dailyRecords = [];
  mem.shiftRecords = [];
}

function makeInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  const bytes = crypto.randomBytes(8);
  for (let i = 0; i < 8; i += 1) {
    out += chars[(bytes[i] ?? 0) % chars.length] ?? "A";
  }
  return out;
}

const fakeSql = Object.assign(
  async (strings: TemplateStringsArray, ...values: unknown[]): Promise<unknown[]> => {
    const query = strings
      .map((part, idx) => (idx < values.length ? `${part}$${idx}` : part))
      .join("")
      .replace(/\s+/g, " ")
      .trim();

    if (query.startsWith("SELECT 1")) return [{ "?column?": 1 }];

    // auth_rate_limits
    if (query.includes("FROM public.auth_rate_limits")) {
      const [action, scopeKey, cutoff] = values as [string, string, string];
      const cutoffMs = Date.parse(cutoff);
      const cnt = mem.rateLimits.filter(
        (r) => r.action === action && r.scope_key === scopeKey && r.attempted_at >= cutoffMs,
      ).length;
      return [{ cnt: String(cnt) }];
    }
    if (query.startsWith("INSERT INTO public.auth_rate_limits")) {
      const [action, scopeKey] = values as [string, string];
      mem.rateLimits.push({ action, scope_key: scopeKey, attempted_at: Date.now() });
      return [];
    }
    if (query.startsWith("DELETE FROM public.auth_rate_limits WHERE attempted_at")) {
      return [];
    }
    if (query.startsWith("DELETE FROM public.auth_rate_limits WHERE action")) {
      const [action, scopeKey] = values as [string, string];
      mem.rateLimits = mem.rateLimits.filter(
        (r) => !(r.action === action && r.scope_key === scopeKey),
      );
      return [];
    }

    // app_sessions
    if (query.startsWith("DELETE FROM public.app_sessions WHERE expires_at < now()")) {
      const nowMs = Date.now();
      mem.sessions = mem.sessions.filter((s) => Date.parse(s.expires_at) >= nowMs);
      return [];
    }
    if (query.startsWith("INSERT INTO public.app_sessions")) {
      const [token_hash, user_id, expires_at, user_agent, ip_address] = values as [
        string,
        string,
        string,
        string | null,
        string | null,
      ];
      const now = new Date().toISOString();
      mem.sessions.push({
        token_hash,
        user_id,
        expires_at,
        user_agent,
        ip_address,
        last_seen_at: now,
        created_at: now,
      });
      return [];
    }
    if (query.startsWith("DELETE FROM public.app_sessions WHERE token_hash =")) {
      const [tokenHash] = values as [string];
      mem.sessions = mem.sessions.filter((s) => s.token_hash !== tokenHash);
      return [];
    }
    if (query.startsWith("DELETE FROM public.app_sessions WHERE user_id = $0 AND token_hash <>")) {
      const [userId, currentHash] = values as [string, string];
      const removed = mem.sessions.filter(
        (s) => s.user_id === userId && s.token_hash !== currentHash,
      );
      mem.sessions = mem.sessions.filter(
        (s) => !(s.user_id === userId && s.token_hash !== currentHash),
      );
      return removed.map((r) => ({ token_hash: r.token_hash }));
    }
    if (query.startsWith("DELETE FROM public.app_sessions WHERE user_id =")) {
      const [userId] = values as [string];
      mem.sessions = mem.sessions.filter((s) => s.user_id !== userId);
      return [];
    }
    if (query.includes("FROM public.app_sessions s JOIN public.app_users u")) {
      const [tokenHash] = values as [string];
      const nowMs = Date.now();
      const session = mem.sessions.find(
        (s) => s.token_hash === tokenHash && Date.parse(s.expires_at) > nowMs,
      );
      if (!session) return [];
      const user = mem.users.find((u) => u.id === session.user_id && !u.disabled);
      if (!user) return [];
      return [
        {
          id: user.id,
          email: user.email,
          full_name: user.full_name,
          must_change_password: user.must_change_password,
        },
      ];
    }
    if (query.startsWith("SELECT token_hash, created_at, expires_at, last_seen_at, user_agent, ip_address FROM public.app_sessions")) {
      const [userId] = values as [string];
      const nowMs = Date.now();
      return mem.sessions
        .filter((s) => s.user_id === userId && Date.parse(s.expires_at) > nowMs)
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    }

    // app_users queries
    if (query === "SELECT count(*)::int AS cnt FROM public.app_users") {
      return [{ cnt: mem.users.length }];
    }
    if (query.startsWith("SELECT id FROM public.app_users WHERE email =")) {
      const [email] = values as [string];
      return mem.users.filter((u) => u.email === email).map((u) => ({ id: u.id }));
    }
    if (query.startsWith("SELECT password_hash FROM public.app_users WHERE id =")) {
      const [id] = values as [string];
      return mem.users.filter((u) => u.id === id).map((u) => ({ password_hash: u.password_hash }));
    }
    if (query.startsWith("SELECT id, email, full_name, password_hash, must_change_password, disabled, temp_password_expires_at FROM public.app_users")) {
      const [email] = values as [string];
      return mem.users.filter((u) => u.email === email).slice(0, 1);
    }
    if (query.includes("FROM public.app_users u JOIN public.kitchen_members km ON km.user_id = u.id WHERE u.email =")) {
      const [email] = values as [string];
      const user = mem.users.find((u) => u.email === email && !u.disabled);
      if (!user) return [];
      const hasAdmin = mem.members.some((m) => m.user_id === user.id && m.role === "admin");
      if (!hasAdmin) return [];
      return [{ id: user.id, email: user.email, full_name: user.full_name, disabled: user.disabled }];
    }
    if (query.startsWith("INSERT INTO public.app_users (email, full_name, password_hash, must_change_password)")) {
      const [email, full_name, password_hash] = values as [string, string, string];
      const row: UserRow = {
        id: crypto.randomUUID(),
        email,
        full_name,
        password_hash,
        must_change_password: false,
        disabled: false,
        temp_password_expires_at: null,
        created_at: new Date().toISOString(),
      };
      mem.users.push(row);
      return [row];
    }
    if (query.startsWith("INSERT INTO public.app_users ( email, full_name, password_hash, must_change_password, temp_password_expires_at")) {
      const [email, full_name, password_hash, temp_expires_at] = values as [
        string,
        string,
        string,
        string,
      ];
      const row: UserRow = {
        id: crypto.randomUUID(),
        email,
        full_name,
        password_hash,
        must_change_password: true,
        disabled: false,
        temp_password_expires_at: temp_expires_at,
        created_at: new Date().toISOString(),
      };
      mem.users.push(row);
      return [row];
    }
    if (query.startsWith("UPDATE public.app_users SET password_hash = $0, must_change_password = false, temp_password_expires_at = NULL")) {
      const [passwordHash, userId] = values as [string, string];
      const user = mem.users.find((u) => u.id === userId);
      if (user) {
        user.password_hash = passwordHash;
        user.must_change_password = false;
        user.temp_password_expires_at = null;
      }
      return [];
    }
    if (query.startsWith("UPDATE public.app_users SET password_hash = $0, must_change_password = true, temp_password_expires_at =")) {
      const [passwordHash, tempExp, userId] = values as [string, string, string];
      const user = mem.users.find((u) => u.id === userId);
      if (user) {
        user.password_hash = passwordHash;
        user.must_change_password = true;
        user.temp_password_expires_at = tempExp;
      }
      return [];
    }
    if (query.startsWith("UPDATE public.app_users SET full_name =")) {
      const [fullName, disabled, userId] = values as [string, boolean, string];
      const user = mem.users.find((u) => u.id === userId);
      if (user) {
        user.full_name = fullName;
        user.disabled = disabled;
      }
      return [];
    }
    if (query.startsWith("UPDATE public.app_users SET disabled = true")) {
      const [userId] = values as [string];
      const user = mem.users.find((u) => u.id === userId);
      if (user) user.disabled = true;
      return [];
    }

    // admin_recovery_codes
    if (query.startsWith("SELECT id FROM public.admin_recovery_codes")) {
      const [userId, codeHash] = values as [string, string];
      return mem.recoveryCodes
        .filter((c) => c.user_id === userId && c.code_hash === codeHash && c.used_at === null)
        .slice(0, 1)
        .map((c) => ({ id: c.id }));
    }
    if (query.startsWith("SELECT count(*)::int AS cnt FROM public.admin_recovery_codes")) {
      const [userId] = values as [string];
      const cnt = mem.recoveryCodes.filter((c) => c.user_id === userId && c.used_at === null).length;
      return [{ cnt }];
    }
    if (query.startsWith("UPDATE public.admin_recovery_codes SET used_at = now()")) {
      const [id] = values as [string];
      const row = mem.recoveryCodes.find((c) => c.id === id);
      if (row) row.used_at = new Date().toISOString();
      return [];
    }
    if (query.startsWith("DELETE FROM public.admin_recovery_codes")) {
      const [userId] = values as [string];
      mem.recoveryCodes = mem.recoveryCodes.filter((c) => c.user_id !== userId);
      return [];
    }
    if (query.startsWith("INSERT INTO public.admin_recovery_codes")) {
      const [userId, codeHash] = values as [string, string];
      mem.recoveryCodes.push({
        id: crypto.randomUUID(),
        user_id: userId,
        code_hash: codeHash,
        used_at: null,
      });
      return [];
    }

    // kitchens & kitchen_members
    if (query.includes("FROM public.kitchens WHERE replace(upper(trim(invite_code))")) {
      const [code] = values as [string];
      return mem.kitchens
        .filter((k) => k.invite_code.trim().toUpperCase().replace(/-/g, "") === code)
        .slice(0, 1);
    }
    if (query === "SELECT count(*)::int AS cnt FROM public.kitchens") {
      return [{ cnt: mem.kitchens.length }];
    }
    if (query.includes("FROM public.kitchens k JOIN public.kitchen_members km ON km.kitchen_id = k.id WHERE km.user_id =")) {
      const [userId] = values as [string];
      return mem.members
        .filter((m) => m.user_id === userId)
        .map((m) => {
          const k = mem.kitchens.find((item) => item.id === m.kitchen_id);
          return k ? { ...k, member_role: m.role } : null;
        })
        .filter(Boolean)
        .slice(0, 1);
    }
    if (query.includes("FROM public.kitchens k JOIN public.kitchen_members km ON km.kitchen_id = k.id WHERE k.id =")) {
      const [kitchenId, userId] = values as [string, string];
      const m = mem.members.find((item) => item.kitchen_id === kitchenId && item.user_id === userId);
      if (!m) return [];
      const k = mem.kitchens.find((item) => item.id === kitchenId);
      return k ? [{ ...k, member_role: m.role }] : [];
    }
    if (query.startsWith("INSERT INTO public.kitchens (name, created_by)")) {
      const [name, created_by] = values as [string, string];
      const row: KitchenRow = {
        id: crypto.randomUUID(),
        name,
        invite_code: makeInviteCode(),
        created_by,
        created_at: new Date().toISOString(),
      };
      mem.kitchens.push(row);
      return [row];
    }
    if (query.startsWith("UPDATE public.kitchens SET invite_code = public.generate_kitchen_invite_code()")) {
      const [kitchenId] = values as [string];
      const k = mem.kitchens.find((item) => item.id === kitchenId);
      if (!k) return [];
      k.invite_code = makeInviteCode();
      return [{ invite_code: k.invite_code }];
    }
    if (query.startsWith("SELECT kitchen_id FROM public.kitchen_members WHERE user_id = $0 AND role = 'admin'")) {
      const [userId] = values as [string];
      return mem.members
        .filter((m) => m.user_id === userId && m.role === "admin")
        .slice(0, 1)
        .map((m) => ({ kitchen_id: m.kitchen_id }));
    }
    if (query.startsWith("INSERT INTO public.kitchen_members")) {
      const [kitchen_id, user_id] = values as [string, string];
      const role: "admin" | "segundo" = query.includes("'admin'") ? "admin" : "segundo";
      if (!mem.members.some((m) => m.kitchen_id === kitchen_id && m.user_id === user_id)) {
        mem.members.push({
          kitchen_id,
          user_id,
          role,
          created_at: new Date().toISOString(),
        });
      }
      return [];
    }
    if (query.includes("FROM public.kitchen_members km JOIN public.app_users u ON u.id = km.user_id WHERE km.kitchen_id = $0 AND km.user_id =")) {
      const [kitchenId, targetUserId] = values as [string, string];
      const m = mem.members.find((item) => item.kitchen_id === kitchenId && item.user_id === targetUserId);
      if (!m) return [];
      const u = mem.users.find((item) => item.id === m.user_id);
      if (!u) return [];
      return [
        {
          id: u.id,
          email: u.email,
          full_name: u.full_name,
          role: m.role,
          must_change_password: u.must_change_password,
          disabled: u.disabled,
          temp_password_expires_at: u.temp_password_expires_at,
          created_at: m.created_at,
        },
      ];
    }
    if (query.includes("FROM public.kitchen_members km JOIN public.app_users u ON u.id = km.user_id WHERE km.kitchen_id =")) {
      const [kitchenId] = values as [string];
      return mem.members
        .filter((m) => m.kitchen_id === kitchenId)
        .map((m) => {
          const u = mem.users.find((item) => item.id === m.user_id);
          return u
            ? {
                id: u.id,
                email: u.email,
                full_name: u.full_name,
                role: m.role,
                must_change_password: u.must_change_password,
                disabled: u.disabled,
                temp_password_expires_at: u.temp_password_expires_at,
                created_at: m.created_at,
              }
            : null;
        })
        .filter(Boolean);
    }
    if (query.startsWith("UPDATE public.kitchen_members SET role =")) {
      const [nextRole, kitchenId, userId] = values as ["admin" | "segundo", string, string];
      const m = mem.members.find((item) => item.kitchen_id === kitchenId && item.user_id === userId);
      if (m) m.role = nextRole;
      return [];
    }
    if (query.startsWith("SELECT user_id FROM public.kitchen_members")) {
      const [kitchenId, userId] = values as [string, string];
      return mem.members
        .filter((m) => m.kitchen_id === kitchenId && m.user_id === userId)
        .map((m) => ({ user_id: m.user_id }));
    }
    if (query.startsWith("DELETE FROM public.kitchen_members")) {
      const [kitchenId, userId] = values as [string, string];
      mem.members = mem.members.filter(
        (m) => !(m.kitchen_id === kitchenId && m.user_id === userId),
      );
      return [];
    }
    if (query.startsWith("SELECT kitchen_id FROM public.kitchen_members WHERE user_id =")) {
      const [userId] = values as [string];
      return mem.members.filter((m) => m.user_id === userId).map((m) => ({ kitchen_id: m.kitchen_id }));
    }

    // kitchen_state & daily_records & shift_records
    if (query.startsWith("INSERT INTO public.kitchen_state")) {
      const [kitchen_id, draft, history, schedule, updated_by] = values as [
        string,
        unknown,
        unknown,
        unknown,
        string,
      ];
      mem.states.push({
        kitchen_id,
        draft: structuredClone(draft),
        history: structuredClone(history),
        schedule: structuredClone(schedule),
        updated_by,
        updated_at: new Date().toISOString(),
      });
      return [];
    }
    if (query.startsWith("SELECT draft, history, schedule") && query.includes("FROM public.kitchen_state")) {
      const [kitchenId] = values as [string];
      return mem.states.filter((s) => s.kitchen_id === kitchenId).slice(0, 1);
    }
    if (query.startsWith("UPDATE public.kitchen_state")) {
      const [draft, history, schedule, updated_by, kitchenId] = values as [
        unknown,
        unknown,
        unknown,
        string,
        string,
      ];
      const row = mem.states.find((s) => s.kitchen_id === kitchenId);
      if (!row) return [];
      row.draft = structuredClone(draft);
      row.history = structuredClone(history);
      row.schedule = structuredClone(schedule);
      row.updated_by = updated_by;
      row.updated_at = new Date().toISOString();
      return [{ updated_at: row.updated_at }];
    }
    if (query.startsWith("INSERT INTO public.daily_records") || query.startsWith("UPDATE public.daily_records")) {
      return [];
    }
    if (query.startsWith("INSERT INTO public.shift_records")) {
      return [];
    }

    // kitchen_access_logs & push_subscriptions
    if (query.startsWith("SELECT id, user_id, user_label, event_type, created_at FROM public.kitchen_access_logs")) {
      const [kitchenId] = values as [string];
      return mem.accessLogs.filter((l) => l.kitchen_id === kitchenId).slice(-30).reverse();
    }
    if (query.startsWith("INSERT INTO public.kitchen_access_logs")) {
      const [kitchen_id, user_id, user_label, event_type] = values as [
        string,
        string,
        string,
        string,
      ];
      const row: AccessLogRow = {
        id: crypto.randomUUID(),
        kitchen_id,
        user_id,
        user_label,
        event_type,
        created_at: new Date().toISOString(),
      };
      mem.accessLogs.push(row);
      return [row];
    }
    if (query.startsWith("DELETE FROM public.push_subscriptions")) {
      const [kitchenId, userId] = values as [string, string];
      mem.pushSubscriptions = mem.pushSubscriptions.filter(
        (p) => !(p.kitchen_id === kitchenId && p.user_id === userId),
      );
      return [];
    }

    throw new Error(`Unhandled SQL in integration mock: ${query}`);
  },
  {
    json: (value: unknown) => value,
    begin: async <T>(cb: (tx: unknown) => Promise<T>): Promise<T> => cb(fakeSql),
  },
);

vi.mock("@/server/db", async () => {
  const actual = await vi.importActual<typeof import("@/server/db")>("@/server/db");
  return {
    ...actual,
    isDatabaseConfigured: () => true,
    ensureSchema: async () => {},
    getSql: () => fakeSql as never,
    toJsonbParam: (_sql: unknown, value: unknown) => value as never,
  };
});

import { handleApiRequest } from "@/server/api-router";

const BASE_ORIGIN = "https://cocina.srv1711200.hstgr.cloud";

function extractSessionCookie(res: Response): string {
  const setCookie = res.headers.get("set-cookie") ?? "";
  const part = setCookie.split(";")[0]?.trim() ?? "";
  if (!part.startsWith("appcc_session=")) {
    throw new Error(`Expected appcc_session Set-Cookie, got: ${setCookie}`);
  }
  return part;
}

async function apiCall(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    cookie?: string;
    origin?: string | null;
    contentType?: string;
  } = {},
): Promise<{ status: number; json: Record<string, unknown>; response: Response }> {
  const method = options.method ?? "GET";
  const headers = new Headers();
  if (options.cookie) headers.set("cookie", options.cookie);
  if (method !== "GET" && method !== "HEAD") {
    if (options.origin !== null) {
      headers.set("origin", options.origin ?? BASE_ORIGIN);
    }
    headers.set("sec-fetch-site", options.origin && options.origin !== BASE_ORIGIN ? "cross-site" : "same-origin");
    if (options.body !== undefined) {
      headers.set("content-type", options.contentType ?? "application/json");
    }
  }
  const res = await handleApiRequest(
    new Request(`${BASE_ORIGIN}${path}`, {
      method,
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    }),
  );
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, json, response: res };
}

describe("Phase 3 — End-to-End HTTP Auth & RBAC Integration", () => {
  beforeEach(() => {
    resetMem();
    process.env["ALLOW_PUBLIC_SIGNUP"] = "false";
    process.env["SESSION_SECRET"] = "test-secret-minimum-32-characters-long-ok";
  });

  it("enforces closed signup, CSRF origin checks, temp-password expiry (48h) & mustChangePassword lock", async () => {
    const cfgBootstrap = await apiCall("/api/auth/config");
    expect(cfgBootstrap.status).toBe(200);
    expect(cfgBootstrap.json["publicSignupEnabled"]).toBe(true);
    expect(cfgBootstrap.json["requiresInviteCode"]).toBe(false);

    // Cross-site Origin is rejected with 403
    const csrfBlocked = await apiCall("/api/auth/register", {
      method: "POST",
      origin: "https://evil.example",
      body: { email: "admin@cocina.es", fullName: "Norman", password: "AdminStrongPassword#1" },
    });
    expect(csrfBlocked.status).toBe(403);

    // Bootstrap first Admin account succeeds when no users exist yet
    const regAdmin = await apiCall("/api/auth/register", {
      method: "POST",
      body: { email: "admin@cocina.es", fullName: "Norman Chef", password: "AdminStrongPassword#1" },
    });
    expect(regAdmin.status).toBe(201);
    const adminCookie = extractSessionCookie(regAdmin.response);

    // Once first user exists, public signup closes automatically
    const cfgClosed = await apiCall("/api/auth/config");
    expect(cfgClosed.status).toBe(200);
    expect(cfgClosed.json["publicSignupEnabled"]).toBe(false);
    expect(cfgClosed.json["requiresInviteCode"]).toBe(true);

    // Subsequent open signup without invite code fails with 403
    const openSignupBlocked = await apiCall("/api/auth/register", {
      method: "POST",
      body: { email: "intruder@cocina.es", fullName: "Intruder", password: "OtherStrongPassword#1" },
    });
    expect(openSignupBlocked.status).toBe(403);

    // Admin creates a kitchen
    const createKitchen = await apiCall("/api/kitchen", {
      method: "POST",
      cookie: adminCookie,
      body: { name: "Cocina La Siesta" },
    });
    expect(createKitchen.status).toBe(201);
    const kitchen = createKitchen.json["kitchen"] as { id: string; inviteCode: string };
    expect(kitchen.inviteCode).toBeTruthy();

    // Admin creates Segundo with temporary password (expires in 48h)
    const createSegundo = await apiCall(`/api/kitchen/${kitchen.id}/members`, {
      method: "POST",
      cookie: adminCookie,
      body: { email: "segundo@cocina.es", fullName: "Juanmi Segundo" },
    });
    expect(createSegundo.status).toBe(201);
    const tempPassword = String(createSegundo.json["temporaryPassword"]);
    const createdSegundo = createSegundo.json["member"] as { id: string; tempPasswordExpiresAt: string | null };
    expect(createdSegundo.tempPasswordExpiresAt).toBeTruthy();

    // Expire temporary password manually -> login must be rejected
    const segundoRow = mem.users.find((u) => u.id === createdSegundo.id)!;
    segundoRow.temp_password_expires_at = new Date(Date.now() - 60_000).toISOString();
    const expiredLogin = await apiCall("/api/auth/login", {
      method: "POST",
      body: { email: "segundo@cocina.es", password: tempPassword },
    });
    expect(expiredLogin.status).toBe(401);

    // Restore valid expiry -> login succeeds with mustChangePassword=true
    segundoRow.temp_password_expires_at = new Date(Date.now() + 3600_000).toISOString();
    const firstLogin = await apiCall("/api/auth/login", {
      method: "POST",
      body: { email: "segundo@cocina.es", password: tempPassword },
    });
    expect(firstLogin.status).toBe(200);
    expect((firstLogin.json["user"] as { mustChangePassword: boolean }).mustChangePassword).toBe(true);
    const initialSegundoCookie = extractSessionCookie(firstLogin.response);

    // mustChangePassword=true blocks kitchen endpoints with 403 MUST_CHANGE_PASSWORD
    const blockedKitchen = await apiCall("/api/kitchen", { cookie: initialSegundoCookie });
    expect(blockedKitchen.status).toBe(403);
    expect(blockedKitchen.json["code"]).toBe("MUST_CHANGE_PASSWORD");

    // Changing password rotates session cookie and unlocks kitchen access
    const pwdChanged = await apiCall("/api/auth/change-password", {
      method: "POST",
      cookie: initialSegundoCookie,
      body: { currentPassword: tempPassword, password: "JuanmiPersonal#2026" },
    });
    expect(pwdChanged.status).toBe(200);
    const freshSegundoCookie = extractSessionCookie(pwdChanged.response);

    // Old session cookie was revoked by password change
    const oldMe = await apiCall("/api/auth/me", { cookie: initialSegundoCookie });
    expect(oldMe.status).toBe(401);

    // Fresh session unlocks kitchen and resolves role="segundo" without inviteCode leak
    const unlockedKitchen = await apiCall("/api/kitchen", { cookie: freshSegundoCookie });
    expect(unlockedKitchen.status).toBe(200);
    const kitchenForSegundo = unlockedKitchen.json["kitchen"] as {
      memberRole: string;
      inviteCode: string;
    };
    expect(kitchenForSegundo.memberRole).toBe("segundo");
    expect(kitchenForSegundo.inviteCode).toBe("");
  });

  it("redacts prices on GET for segundo, locks customization & prices on PUT, and enforces server userLabel + admin RBAC", async () => {
    // 1. Register Admin & create kitchen
    const regAdmin = await apiCall("/api/auth/register", {
      method: "POST",
      body: { email: "jefe@cocina.es", fullName: "Norman Admin", password: "AdminStrongPassword#1" },
    });
    const adminCookie = extractSessionCookie(regAdmin.response);

    const kRes = await apiCall("/api/kitchen", {
      method: "POST",
      cookie: adminCookie,
      body: { name: "Cocina Central" },
    });
    const kitchen = kRes.json["kitchen"] as { id: string; inviteCode: string };

    // 2. Register Segundo using invite code
    const regSegundo = await apiCall("/api/auth/register", {
      method: "POST",
      body: {
        email: "juanmi@cocina.es",
        fullName: "Juanmi Segundo",
        password: "SegundoStrongPassword#1",
        inviteCode: kitchen.inviteCode,
      },
    });
    expect(regSegundo.status).toBe(201);
    const segundoCookie = extractSessionCookie(regSegundo.response);

    // 3. Admin saves full state with pricing, budget, schedule & custom config
    const suppliersWithPrices: SuppliersWorkspaceState = {
      version: 1,
      monthlyBudgetEur: 1800,
      suppliers: [
        {
          id: "sup-1",
          name: "Frutas Sur",
          category: "frutas_verduras",
          active: true,
          weekdays: [1, 4],
          deadlineTime: "10:00",
          whatsappPhone: "600000111",
          email: "",
          channel: "WhatsApp",
          notes: "",
          products: [{ id: "prod-1", name: "Patata", unit: "kg", defaultQty: 15, unitPriceEur: 1.8 }],
        },
      ],
      purchaseLog: [
        {
          id: "ord-admin",
          dateKey: "2026-12-01",
          createdAt: "2026-12-01T08:00:00.000Z",
          createdBy: "Norman",
          supplierId: "sup-1",
          supplierName: "Frutas Sur",
          items: [{ productId: "prod-1", name: "Patata", qty: 15, unit: "kg", unitPriceEur: 1.8 }],
          estimatedTotalEur: 27,
          actualTotalEur: 28.5,
          invoiceRef: "F-001",
          sentVia: "whatsapp",
        },
      ],
    };
    const todayKey = new Date().toISOString().slice(0, 10);
    const adminDraft = createEmptyDraft(todayKey);
    adminDraft.kitchenConfig = { ...createDefaultKitchenConfig(), seasonalEnabled: true, hiddenTaskKeys: ["manana::0"] };
    adminDraft.fryers = [{ id: "f1", name: "Freidora Principal", filtered: false, polars: "", lastChange: todayKey, nextChange: "" }];
    adminDraft.fryerLimit = "20";
    adminDraft.jars.intervalDays = "7";
    adminDraft.buffetOpening.season = "verano";
    adminDraft.suppliersState = suppliersWithPrices;

    const adminSchedule = createDefaultSchedule();
    adminSchedule.headChefName = "Norman Admin";

    const putAdmin = await apiCall(`/api/kitchen/${kitchen.id}/state`, {
      method: "PUT",
      cookie: adminCookie,
      body: { draft: adminDraft, schedule: adminSchedule },
    });
    expect(putAdmin.status).toBe(200);

    // 4. Segundo reads GET /state -> prices, budget & invoices must be redacted
    const getSegundo = await apiCall(`/api/kitchen/${kitchen.id}/state`, { cookie: segundoCookie });
    expect(getSegundo.status).toBe(200);
    const segundoState = getSegundo.json["state"] as {
      draft: typeof adminDraft;
      schedule: typeof adminSchedule;
      updatedAt: string;
    };
    expect(segundoState.draft.suppliersState?.monthlyBudgetEur).toBeNull();
    expect(segundoState.draft.suppliersState?.suppliers[0]?.products[0]).not.toHaveProperty("unitPriceEur");
    expect(segundoState.draft.suppliersState?.purchaseLog[0]).not.toHaveProperty("actualTotalEur");
    expect(segundoState.draft.suppliersState?.purchaseLog[0]).not.toHaveProperty("invoiceRef");
    expect(segundoState.draft.suppliersState?.purchaseLog[0]?.estimatedTotalEur).toBe(0);

    // 5. Segundo submits PUT with valid operational work (checks + new supplier + new order)
    //    AND tampered customization/pricing/schedule -> server accepts tasks & orders while locking config/schedule/prices
    const tamperedDraft = structuredClone(segundoState.draft);
    tamperedDraft.checks["manana::1"] = true;
    tamperedDraft.kitchenConfig = { ...createDefaultKitchenConfig(), hiddenTaskKeys: ["cierre::0"] };
    tamperedDraft.fryerLimit = "99";
    tamperedDraft.fryers = [{ id: "f1", name: "TAMPERED", filtered: true, polars: "11", lastChange: todayKey, nextChange: "" }];
    tamperedDraft.jars.intervalDays = "45";
    tamperedDraft.buffetOpening.season = "invierno";
    tamperedDraft.suppliersState = {
      version: 1,
      monthlyBudgetEur: 99999,
      suppliers: [
        ...tamperedDraft.suppliersState!.suppliers,
        {
          id: "sup-2-segundo",
          name: "Pescados Juanmi",
          category: "pescaderia",
          active: true,
          weekdays: [2, 5],
          deadlineTime: "09:00",
          whatsappPhone: "600222333",
          email: "",
          channel: "WhatsApp",
          notes: "",
          products: [{ id: "p-salm", name: "Salmón", unit: "kg", defaultQty: 4, unitPriceEur: 77 }],
        },
      ],
      purchaseLog: [
        ...tamperedDraft.suppliersState!.purchaseLog,
        {
          id: "ord-segundo",
          dateKey: todayKey,
          createdAt: new Date().toISOString(),
          createdBy: "Juanmi",
          supplierId: "sup-1",
          supplierName: "Frutas Sur",
          items: [{ productId: "prod-1", name: "Patata", qty: 5, unit: "kg" }],
          estimatedTotalEur: 0,
          sentVia: "whatsapp",
        },
      ],
    };

    const putSegundo = await apiCall(`/api/kitchen/${kitchen.id}/state`, {
      method: "PUT",
      cookie: segundoCookie,
      body: {
        draft: tamperedDraft,
        schedule: { ...adminSchedule, headChefName: "HACKED" },
      },
    });
    expect(putSegundo.status).toBe(200);

    // Admin inspects persisted state -> daily work & new supplier/order saved; customization, schedule & prices intact
    const getAdmin = await apiCall(`/api/kitchen/${kitchen.id}/state`, { cookie: adminCookie });
    const persisted = getAdmin.json["state"] as { draft: typeof adminDraft; schedule: typeof adminSchedule };
    expect(persisted.schedule.headChefName).toBe("Norman Admin");
    expect(persisted.draft.kitchenConfig?.hiddenTaskKeys).toEqual(["manana::0"]);
    expect(persisted.draft.fryerLimit).toBe("20");
    expect(persisted.draft.fryers[0]?.name).toBe("Freidora Principal");
    expect(persisted.draft.fryers[0]?.filtered).toBe(true);
    expect(persisted.draft.fryers[0]?.polars).toBe("11");
    expect(persisted.draft.jars.intervalDays).toBe("7");
    expect(persisted.draft.buffetOpening.season).toBe("verano");
    expect(persisted.draft.checks["manana::1"]).toBe(true);
    expect(persisted.draft.suppliersState?.monthlyBudgetEur).toBe(1800);
    expect(persisted.draft.suppliersState?.suppliers).toHaveLength(2);
    expect(persisted.draft.suppliersState?.suppliers[0]?.products[0]?.unitPriceEur).toBe(1.8);
    expect(persisted.draft.suppliersState?.suppliers[1]?.products[0]).not.toHaveProperty("unitPriceEur");
    const segundoOrder = persisted.draft.suppliersState?.purchaseLog.find((r) => r.id === "ord-segundo");
    expect(segundoOrder?.estimatedTotalEur).toBe(9); // 5 * 1.8 server-computed

    // 6. Access-logs: client spoofed userLabel is overwritten by server; GET restricted to Admin
    const logPost = await apiCall(`/api/kitchen/${kitchen.id}/access-logs`, {
      method: "POST",
      cookie: segundoCookie,
      body: { userLabel: "SPOOFED ADMIN LABEL", eventType: "entrada" },
    });
    expect(logPost.status).toBe(201);
    expect((await apiCall(`/api/kitchen/${kitchen.id}/access-logs`, { cookie: segundoCookie })).status).toBe(403);

    const adminLogs = await apiCall(`/api/kitchen/${kitchen.id}/access-logs`, { cookie: adminCookie });
    expect(adminLogs.status).toBe(200);
    const logs = adminLogs.json["logs"] as Array<{ userLabel: string }>;
    expect(logs[0]?.userLabel).toBe("Juanmi Segundo (juanmi@cocina.es)");
    expect(logs[0]?.userLabel).not.toContain("SPOOFED");

    // 7. RBAC on Admin endpoints + invite-code rotation + disabling user
    expect((await apiCall(`/api/kitchen/${kitchen.id}/members`, { cookie: segundoCookie })).status).toBe(403);
    expect((await apiCall(`/api/kitchen/${kitchen.id}/invite-code/rotate`, { method: "POST", cookie: segundoCookie })).status).toBe(403);
    expect((await apiCall("/api/auth/recovery-codes/regenerate", { method: "POST", cookie: segundoCookie, body: { currentPassword: "SegundoStrongPassword#1" } })).status).toBe(403);

    const rotated = await apiCall(`/api/kitchen/${kitchen.id}/invite-code/rotate`, {
      method: "POST",
      cookie: adminCookie,
    });
    expect(rotated.status).toBe(200);
    const newInvite = String(rotated.json["inviteCode"]);
    expect(newInvite).not.toBe(kitchen.inviteCode);

    // Old invite code now rejected
    const oldInviteReg = await apiCall("/api/auth/register", {
      method: "POST",
      body: {
        email: "late@cocina.es",
        fullName: "Late",
        password: "AnotherStrongPassword#1",
        inviteCode: kitchen.inviteCode,
      },
    });
    expect(oldInviteReg.status).toBe(403);

    // Disable Segundo -> revokes active session and blocks login
    const membersList = await apiCall(`/api/kitchen/${kitchen.id}/members`, { cookie: adminCookie });
    const segundoMember = (membersList.json["members"] as Array<{ id: string; role: string }>).find(
      (m) => m.role === "segundo",
    )!;
    const disableRes = await apiCall(`/api/kitchen/${kitchen.id}/members/${segundoMember.id}`, {
      method: "PATCH",
      cookie: adminCookie,
      body: { disabled: true },
    });
    expect(disableRes.status).toBe(200);
    expect((await apiCall("/api/auth/me", { cookie: segundoCookie })).status).toBe(401);
    expect((await apiCall(`/api/kitchen/${kitchen.id}/state`, { cookie: segundoCookie })).status).toBe(401);
    expect(
      (
        await apiCall("/api/auth/login", {
          method: "POST",
          body: { email: "juanmi@cocina.es", password: "SegundoStrongPassword#1" },
        })
      ).status,
    ).toBe(403);

    // 8. Admin emergency recovery codes: generate -> use once -> old session invalidated -> reuse rejected
    const genCodes = await apiCall("/api/auth/recovery-codes/regenerate", {
      method: "POST",
      cookie: adminCookie,
      body: { currentPassword: "AdminStrongPassword#1" },
    });
    expect(genCodes.status).toBe(200);
    const codes = genCodes.json["codes"] as string[];
    expect(codes).toHaveLength(6);

    const recovered = await apiCall("/api/auth/recover-with-code", {
      method: "POST",
      body: {
        email: "jefe@cocina.es",
        recoveryCode: codes[0]!,
        newPassword: "RecoveredAdminPass#2026",
      },
    });
    expect(recovered.status).toBe(200);
    const recoveredCookie = extractSessionCookie(recovered.response);

    // Previous admin session was invalidated
    expect((await apiCall("/api/auth/me", { cookie: adminCookie })).status).toBe(401);

    // Remaining count dropped to 5 and code reuse is rejected
    const statusAfter = await apiCall("/api/auth/recovery-codes", { cookie: recoveredCookie });
    expect(statusAfter.status).toBe(200);
    expect(statusAfter.json["remainingCount"]).toBe(5);

    const reuseAttempt = await apiCall("/api/auth/recover-with-code", {
      method: "POST",
      body: {
        email: "jefe@cocina.es",
        recoveryCode: codes[0]!,
        newPassword: "AnotherAttemptPass#2026",
      },
    });
    expect(reuseAttempt.status).toBe(401);
  });
});
