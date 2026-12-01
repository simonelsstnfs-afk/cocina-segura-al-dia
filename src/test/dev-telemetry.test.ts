import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  installGlobalTelemetryListeners,
  reportClientTelemetry,
  resetClientTelemetryForTests,
} from "@/lib/dev-telemetry";
import {
  computeTelemetryFingerprint,
  normalizeClientTelemetryPayload,
  resetTelemetryRateLimitForTests,
  sanitizeTelemetryMeta,
  verifyDevTelemetryToken,
} from "@/server/telemetry";

interface TelemetryRow {
  id: number;
  created_at: string;
  source: "client" | "server";
  level: "error" | "warn" | "info";
  category: string;
  fingerprint: string;
  message: string;
  stack: string | null;
  route: string | null;
  method: string | null;
  status_code: number | null;
  duration_ms: number | null;
  user_id: string | null;
  app_version: string | null;
  user_agent: string | null;
  online: boolean | null;
  standalone: boolean | null;
  viewport: string | null;
  meta: unknown;
}

const mem = {
  nextId: 1,
  events: [] as TelemetryRow[],
  validTokenUserId: "11111111-1111-4111-8111-111111111111",
};

const fakeSql = Object.assign(
  async (strings: TemplateStringsArray, ...values: unknown[]): Promise<unknown[]> => {
    const query = strings
      .map((part, idx) => (idx < values.length ? `${part}$${idx}` : part))
      .join("")
      .replace(/\s+/g, " ")
      .trim();

    if (query.startsWith("INSERT INTO public.dev_telemetry_events")) {
      const [
        source,
        level,
        category,
        fingerprint,
        message,
        stack,
        route,
        method,
        status_code,
        duration_ms,
        user_id,
        app_version,
        user_agent,
        online,
        standalone,
        viewport,
        meta,
      ] = values as [
        "client" | "server",
        "error" | "warn" | "info",
        string,
        string,
        string,
        string | null,
        string | null,
        string | null,
        number | null,
        number | null,
        string | null,
        string | null,
        string | null,
        boolean | null,
        boolean | null,
        string | null,
        unknown,
      ];
      mem.events.unshift({
        id: mem.nextId++,
        created_at: new Date().toISOString(),
        source,
        level,
        category,
        fingerprint,
        message,
        stack,
        route,
        method,
        status_code,
        duration_ms,
        user_id,
        app_version,
        user_agent,
        online,
        standalone,
        viewport,
        meta,
      });
      return [];
    }

    if (query.startsWith("DELETE FROM public.dev_telemetry_events")) {
      return [];
    }

    if (query.includes("FROM public.dev_telemetry_events")) {
      const [cutoff] = values as [string];
      const cutoffMs = Date.parse(cutoff);
      return mem.events.filter((row) => Date.parse(row.created_at) >= cutoffMs);
    }

    if (query.startsWith("DELETE FROM public.app_sessions")) {
      return [];
    }

    if (query.includes("FROM public.app_sessions s JOIN public.app_users u")) {
      return [
        {
          id: mem.validTokenUserId,
          email: "jefe@hotel.local",
          full_name: "Jefe",
          must_change_password: false,
          disabled: false,
        },
      ];
    }

    if (query.startsWith("UPDATE public.app_sessions SET last_seen_at")) {
      return [];
    }

    throw new Error(`Unhandled SQL in dev-telemetry test mock: ${query}`);
  },
  {
    json: (value: unknown) => value,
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
const VALID_DEV_TOKEN = "a".repeat(64);

describe("Decoupled developer telemetry (Option A)", () => {
  beforeEach(() => {
    mem.nextId = 1;
    mem.events = [];
    resetTelemetryRateLimitForTests();
    resetClientTelemetryForTests();
    delete process.env["DEV_TELEMETRY_TOKEN"];
    delete process.env["APP_VERSION"];
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sanitizes sensitive metadata keys, data URLs, and deep objects", () => {
    const clean = sanitizeTelemetryMeta({
      password: "secret",
      authToken: "tok",
      userEmail: "jefe@test.com",
      whatsapp: "600123123",
      fotoDataUrl: "data:image/jpeg;base64,ABC",
      nested: {
        ok: 42,
        inlinePhoto: "data:image/png;base64,XYZ",
        rawPayload: "data:image/png;base64,XYZ",
        deep: {
          a: {
            b: "too deep",
          },
        },
      },
      longText: "x".repeat(300),
      step: "sync_save",
    });

    expect(clean["password"]).toBeUndefined();
    expect(clean["authToken"]).toBeUndefined();
    expect(clean["userEmail"]).toBeUndefined();
    expect(clean["whatsapp"]).toBeUndefined();
    expect(clean["fotoDataUrl"]).toBeUndefined();
    expect(clean["step"]).toBe("sync_save");
    expect((clean["longText"] as string).length).toBeLessThanOrEqual(242);
    expect((clean["nested"] as Record<string, unknown>)["inlinePhoto"]).toBeUndefined();
    expect((clean["nested"] as Record<string, unknown>)["rawPayload"]).toBe("[redacted-image]");
    expect((clean["nested"] as Record<string, unknown>)["ok"]).toBe(42);
  });

  it("normalizes client telemetry payloads, strips query strings, and validates viewport", () => {
    const normalized = normalizeClientTelemetryPayload({
      level: "warn",
      category: "sync_save_error",
      message: "  Error de red al guardar   ",
      route: "/?codigo=ABCD-1234#hash",
      viewport: "390x844",
      online: true,
      standalone: true,
      meta: { password: "no", retries: 2 },
    });

    expect(normalized).not.toBeNull();
    expect(normalized?.route).toBe("/");
    expect(normalized?.viewport).toBe("390x844");
    expect(normalized?.level).toBe("warn");
    expect(normalized?.meta).toEqual({ retries: 2 });

    expect(
      normalizeClientTelemetryPayload({
        category: "invalid category!",
        message: "ok",
      }),
    ).toBeNull();
    expect(normalizeClientTelemetryPayload({ category: "ok", message: "   " })).toBeNull();
  });

  it("groups matching errors across different UUIDs and numbers under one fingerprint", () => {
    const fp1 = computeTelemetryFingerprint(
      "server",
      "api_5xx",
      "/api/kitchen/1234",
      "Timeout saving 11111111-1111-4111-8111-111111111111 after 1520 ms on 2026-12-01",
    );
    const fp2 = computeTelemetryFingerprint(
      "server",
      "api_5xx",
      "/api/kitchen/1234?day=2026-12-02",
      "Timeout saving 22222222-2222-4222-8222-222222222222 after 3099 ms on 2026-12-02",
    );

    expect(fp1).toHaveLength(16);
    expect(fp1).toBe(fp2);
  });

  it("fails closed on verifyDevTelemetryToken when unset/short and accepts valid Bearer", () => {
    const reqNoHeader = new Request(`${BASE_ORIGIN}/api/dev/telemetry`);
    expect(verifyDevTelemetryToken(reqNoHeader)).toEqual({ ok: false, status: 404 });

    process.env["DEV_TELEMETRY_TOKEN"] = "too-short";
    expect(verifyDevTelemetryToken(reqNoHeader)).toEqual({ ok: false, status: 404 });

    process.env["DEV_TELEMETRY_TOKEN"] = VALID_DEV_TOKEN;
    expect(verifyDevTelemetryToken(reqNoHeader)).toEqual({ ok: false, status: 401 });

    const reqWrong = new Request(`${BASE_ORIGIN}/api/dev/telemetry`, {
      headers: { authorization: `Bearer ${"b".repeat(64)}` },
    });
    expect(verifyDevTelemetryToken(reqWrong)).toEqual({ ok: false, status: 401 });

    const reqOk = new Request(`${BASE_ORIGIN}/api/dev/telemetry`, {
      headers: { authorization: `Bearer ${VALID_DEV_TOKEN}` },
    });
    expect(verifyDevTelemetryToken(reqOk)).toEqual({ ok: true });
  });

  it("enforces POST /api/telemetry validation, CSRF, 8KB limit, and rate limits", async () => {
    const crossSite = await handleApiRequest(
      new Request(`${BASE_ORIGIN}/api/telemetry`, {
        method: "POST",
        headers: {
          origin: "https://evil.example",
          "sec-fetch-site": "cross-site",
          "content-type": "application/json",
        },
        body: JSON.stringify({ category: "window_error", message: "boom" }),
      }),
    );
    expect(crossSite.status).toBe(403);

    const oversized = await handleApiRequest(
      new Request(`${BASE_ORIGIN}/api/telemetry`, {
        method: "POST",
        headers: {
          origin: BASE_ORIGIN,
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          category: "window_error",
          message: "x".repeat(9 * 1024),
        }),
      }),
    );
    expect(oversized.status).toBe(413);

    const validRes = await handleApiRequest(
      new Request(`${BASE_ORIGIN}/api/telemetry`, {
        method: "POST",
        headers: {
          origin: BASE_ORIGIN,
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
          cookie: "appcc_session=test_session_cookie",
          "x-real-ip": "198.51.100.10",
        },
        body: JSON.stringify({
          level: "error",
          category: "window_error",
          message: "Cannot read property x of undefined",
          route: "/?tab=hoy",
          viewport: "390x844",
          online: true,
          standalone: true,
        }),
      }),
    );
    expect(validRes.status).toBe(202);
    expect(mem.events).toHaveLength(1);
    expect(mem.events[0]?.route).toBe("/");
    expect(mem.events[0]?.user_id).toBe(mem.validTokenUserId);

    for (let i = 0; i < 60; i += 1) {
      await handleApiRequest(
        new Request(`${BASE_ORIGIN}/api/telemetry`, {
          method: "POST",
          headers: {
            origin: BASE_ORIGIN,
            "sec-fetch-site": "same-origin",
            "content-type": "application/json",
            "x-real-ip": "198.51.100.20",
          },
          body: JSON.stringify({ category: "window_error", message: `err-${i}` }),
        }),
      );
    }
    const rateLimitedRes = await handleApiRequest(
      new Request(`${BASE_ORIGIN}/api/telemetry`, {
        method: "POST",
        headers: {
          origin: BASE_ORIGIN,
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
          "x-real-ip": "198.51.100.20",
        },
        body: JSON.stringify({ category: "window_error", message: "overflow" }),
      }),
    );
    expect(rateLimitedRes.status).toBe(429);
  });

  it("protects GET /api/dev/telemetry from unauthenticated and admin cookies, and returns report with Bearer token", async () => {
    const unconfigured = await handleApiRequest(
      new Request(`${BASE_ORIGIN}/api/dev/telemetry`),
    );
    expect(unconfigured.status).toBe(404);

    process.env["DEV_TELEMETRY_TOKEN"] = VALID_DEV_TOKEN;
    process.env["APP_VERSION"] = "abc1234";

    const withAdminCookieOnly = await handleApiRequest(
      new Request(`${BASE_ORIGIN}/api/dev/telemetry`, {
        headers: { cookie: "appcc_session=admin_cookie" },
      }),
    );
    expect(withAdminCookieOnly.status).toBe(401);

    await handleApiRequest(
      new Request(`${BASE_ORIGIN}/api/telemetry`, {
        method: "POST",
        headers: {
          origin: BASE_ORIGIN,
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          level: "error",
          category: "react_route_error",
          message: "Error en vista Mi Turno",
          route: "/",
          viewport: "390x844",
        }),
      }),
    );

    const reportRes = await handleApiRequest(
      new Request(`${BASE_ORIGIN}/api/dev/telemetry?hours=24&limit=10`, {
        headers: { authorization: `Bearer ${VALID_DEV_TOKEN}` },
      }),
    );
    expect(reportRes.status).toBe(200);
    const body = (await reportRes.json()) as {
      appVersion: string;
      totals: { total: number; clientErrors: number; uniqueFingerprints: number };
      topGroups: Array<{ category: string; count: number }>;
      recent: Array<{ message: string }>;
    };
    expect(body.appVersion).toBe("abc1234");
    expect(body.totals.total).toBe(1);
    expect(body.totals.clientErrors).toBe(1);
    expect(body.totals.uniqueFingerprints).toBe(1);
    expect(body.topGroups[0]).toMatchObject({ category: "react_route_error", count: 1 });
    expect(body.recent[0]?.message).toBe("Error en vista Mi Turno");
  });

  it("filters browser noise, deduplicates client events, and queues while offline", () => {
    const fetchSpy = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchSpy);

    const originalOnline = Object.getOwnPropertyDescriptor(window.navigator, "onLine");
    let isOnline = true;
    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      get: () => isOnline,
    });

    const uninstall = installGlobalTelemetryListeners({ force: true });
    try {
      reportClientTelemetry(
        { category: "window_error", message: "ResizeObserver loop limit exceeded" },
        { force: true },
      );
      expect(fetchSpy).not.toHaveBeenCalled();

      reportClientTelemetry(
        { category: "sync_save_error", message: "Fallo guardando estado" },
        { force: true },
      );
      reportClientTelemetry(
        { category: "sync_save_error", message: "Fallo guardando estado" },
        { force: true },
      );
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      isOnline = false;
      reportClientTelemetry(
        { category: "upload_photo_error", message: "Sin cobertura subiendo foto" },
        { force: true },
      );
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      isOnline = true;
      window.dispatchEvent(new Event("online"));
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    } finally {
      uninstall();
      if (originalOnline) {
        Object.defineProperty(window.navigator, "onLine", originalOnline);
      }
    }
  });
});
