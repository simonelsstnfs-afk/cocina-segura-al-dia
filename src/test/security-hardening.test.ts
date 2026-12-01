import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CACHED_KITCHEN_STORAGE_KEY,
  CACHED_USER_STORAGE_KEY,
  LAST_SYNCED_DRAFT_STORAGE_KEY,
  PENDING_SYNC_STORAGE_KEY,
  SCHEDULE_STORAGE_KEY,
  clearAllLocalSessionCaches,
} from "@/lib/offline-cache";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  applySecurityHeaders,
  generateTemporaryPassword,
  getClientIp,
  hashPassword,
  validateMutationRequest,
  validateNewPassword,
  verifyPassword,
  verifyPasswordConstantTime,
} from "@/server/auth";
import { isAllowedPushEndpoint } from "@/server/push";
import { hasValidImageSignature, parseDataUrlImage } from "@/server/uploads";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

describe("Security hardening (Phase 1)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("supports async scrypt hashes including legacy Node sync scrypt hashes and rejects oversized inputs", async () => {
    const salt = crypto.randomBytes(16).toString("hex");
    const legacySyncHash = `scrypt:${salt}:${crypto.scryptSync("Cocina2026!", salt, 64).toString("hex")}`;

    expect(await verifyPassword("Cocina2026!", legacySyncHash)).toBe(true);
    expect(await verifyPassword("wrong-pass", legacySyncHash)).toBe(false);

    const asyncHash = await hashPassword("CocinaSegura#2026");
    expect(await verifyPasswordConstantTime("CocinaSegura#2026", asyncHash)).toBe(true);
    expect(await verifyPasswordConstantTime("CocinaSegura#2026", null)).toBe(false);
    expect(await verifyPassword("a".repeat(MAX_PASSWORD_LENGTH + 1), asyncHash)).toBe(false);
  });

  it("enforces strong password rules while accepting generated temporary passwords", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(10);
    expect(validateNewPassword("short123")).not.toBeNull();
    expect(validateNewPassword("1234567890")).not.toBeNull();
    expect(validateNewPassword("aaaaaaaaaa")).not.toBeNull();
    expect(validateNewPassword("x".repeat(MAX_PASSWORD_LENGTH + 1))).not.toBeNull();
    expect(validateNewPassword("CocinaLaSiesta#26")).toBeNull();
    expect(validateNewPassword(generateTemporaryPassword())).toBeNull();
  });

  it("extracts client IP safely from the trusted rightmost proxy hop", () => {
    const spoofedForward = new Request("https://cocina.srv1711200.hstgr.cloud/api/auth/login", {
      headers: {
        "x-forwarded-for": "1.2.3.4, 198.51.100.42",
      },
    });
    expect(getClientIp(spoofedForward)).toBe("198.51.100.42");

    const withRealIp = new Request("https://cocina.srv1711200.hstgr.cloud/api/auth/login", {
      headers: {
        "x-real-ip": "203.0.113.9",
        "x-forwarded-for": "1.2.3.4",
      },
    });
    expect(getClientIp(withRealIp)).toBe("203.0.113.9");
  });

  it("validates CSRF origin, sec-fetch-site, and JSON content-type on state-changing requests", () => {
    const validReq = new Request("https://cocina.srv1711200.hstgr.cloud/api/auth/login", {
      method: "POST",
      headers: {
        origin: "https://cocina.srv1711200.hstgr.cloud",
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
      },
      body: "{}",
    });
    expect(validateMutationRequest(validReq)).toEqual({ ok: true });

    const crossSiteReq = new Request("https://cocina.srv1711200.hstgr.cloud/api/auth/login", {
      method: "POST",
      headers: {
        origin: "https://otro.srv1711200.hstgr.cloud",
        "sec-fetch-site": "same-site",
        "content-type": "application/json",
      },
    });
    const originRes = validateMutationRequest(crossSiteReq);
    expect(originRes.ok).toBe(false);
    if (!originRes.ok) expect(originRes.status).toBe(403);

    const secFetchCrossSite = new Request("https://cocina.srv1711200.hstgr.cloud/api/auth/login", {
      method: "POST",
      headers: {
        "sec-fetch-site": "cross-site",
        "content-type": "application/json",
      },
    });
    const fetchSiteRes = validateMutationRequest(secFetchCrossSite);
    expect(fetchSiteRes.ok).toBe(false);
    if (!fetchSiteRes.ok) expect(fetchSiteRes.status).toBe(403);

    const wrongContentType = new Request("https://cocina.srv1711200.hstgr.cloud/api/auth/login", {
      method: "POST",
      headers: {
        origin: "https://cocina.srv1711200.hstgr.cloud",
        "content-type": "text/plain",
      },
    });
    const ctRes = validateMutationRequest(wrongContentType);
    expect(ctRes.ok).toBe(false);
    if (!ctRes.ok) expect(ctRes.status).toBe(415);

    const logoutNoBody = new Request("https://cocina.srv1711200.hstgr.cloud/api/auth/logout", {
      method: "POST",
      headers: {
        origin: "https://cocina.srv1711200.hstgr.cloud",
      },
    });
    expect(validateMutationRequest(logoutNoBody, { allowEmptyBody: true })).toEqual({ ok: true });
  });

  it("attaches HSTS, CSP, frame-ancestors, nosniff, referrer and permissions headers appropriately", () => {
    const httpsReq = new Request("https://cocina.srv1711200.hstgr.cloud/auth", {
      headers: { "x-forwarded-proto": "https" },
    });
    const htmlRes = applySecurityHeaders(httpsReq, new Response("<html></html>"), false);
    expect(htmlRes.headers.get("strict-transport-security")).toContain("max-age=31536000");
    expect(htmlRes.headers.get("x-frame-options")).toBe("DENY");
    expect(htmlRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(htmlRes.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(htmlRes.headers.get("permissions-policy")).toContain("geolocation=()");
    expect(htmlRes.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(htmlRes.headers.get("content-security-policy")).toContain("script-src 'self'");

    const httpLocalReq = new Request("http://localhost:8080/api/health");
    const apiRes = applySecurityHeaders(httpLocalReq, new Response('{"ok":true}'), true);
    expect(apiRes.headers.get("strict-transport-security")).toBeNull();
    expect(apiRes.headers.get("content-security-policy")).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    );
  });

  it("verifies binary image magic bytes and rejects disguised non-image payloads", () => {
    const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const validWebp = Buffer.from("524946460000000057454250", "hex");

    expect(hasValidImageSignature(validJpeg, "image/jpeg")).toBe(true);
    expect(hasValidImageSignature(validPng, "image/png")).toBe(true);
    expect(hasValidImageSignature(validWebp, "image/webp")).toBe(true);
    expect(
      parseDataUrlImage(`data:image/jpeg;base64,${validJpeg.toString("base64")}`)?.ext,
    ).toBe("jpg");

    const disguisedHtml = Buffer.from("<script>alert(1)</script>", "utf8");
    expect(hasValidImageSignature(disguisedHtml, "image/jpeg")).toBe(false);
    expect(
      parseDataUrlImage(`data:image/jpeg;base64,${disguisedHtml.toString("base64")}`),
    ).toBeNull();
  });

  it("enforces HTTPS push-provider allowlist against SSRF endpoints", () => {
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc123")).toBe(true);
    expect(isAllowedPushEndpoint("https://web.push.apple.com/QBSomeToken")).toBe(true);
    expect(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/xyz")).toBe(true);
    expect(isAllowedPushEndpoint("https://wns2-bl2p.notify.windows.com/?token=123")).toBe(true);

    expect(isAllowedPushEndpoint("http://fcm.googleapis.com/fcm/send/abc123")).toBe(false);
    expect(isAllowedPushEndpoint("https://127.0.0.1:5432/")).toBe(false);
    expect(isAllowedPushEndpoint("https://localhost/internal")).toBe(false);
    expect(isAllowedPushEndpoint("https://postgres:5432/")).toBe(false);
    expect(isAllowedPushEndpoint("https://evil.example.com/hook")).toBe(false);
  });

  it("purges all localStorage and sessionStorage session caches on sign-out", () => {
    const localStorage = createMemoryStorage();
    const sessionStorage = createMemoryStorage();
    vi.stubGlobal("window", { localStorage, sessionStorage });

    localStorage.setItem("appcc", "[]");
    localStorage.setItem("appcc_draft", "{}");
    localStorage.setItem(SCHEDULE_STORAGE_KEY, "{}");
    localStorage.setItem(LAST_SYNCED_DRAFT_STORAGE_KEY, "{}");
    localStorage.setItem(CACHED_USER_STORAGE_KEY, '{"id":"u1"}');
    localStorage.setItem(`${CACHED_KITCHEN_STORAGE_KEY}:u1`, '{"id":"k1"}');
    localStorage.setItem(`${PENDING_SYNC_STORAGE_KEY}:u1`, "1");
    sessionStorage.setItem("appcc_pending_invite", "ABCD-EFGH-JK");

    clearAllLocalSessionCaches();

    expect(localStorage.length).toBe(0);
    expect(sessionStorage.getItem("appcc_pending_invite")).toBeNull();
  });
});
