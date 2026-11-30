import crypto from "node:crypto";
import type { DbSql } from "./db";

export const SESSION_COOKIE_NAME = "appcc_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
const TEMP_PASSWORD_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  mustChangePassword: boolean;
}

export interface AuthContext {
  user: AuthUser;
  tokenHash: string;
}

let fallbackEphemeralSecret: string | null = null;

function getSessionSecret(): string {
  const configured = process.env["SESSION_SECRET"]?.trim();
  if (configured) return configured;
  if (!fallbackEphemeralSecret) {
    fallbackEphemeralSecret = crypto.randomBytes(32).toString("hex");
  }
  return fallbackEphemeralSecret;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = parts[1];
  const expectedHex = parts[2];
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function generateTemporaryPassword(): string {
  const bytes = crypto.randomBytes(10);
  let raw = "";
  for (let i = 0; i < 10; i += 1) {
    const byte = bytes[i] ?? 0;
    raw += TEMP_PASSWORD_ALPHABET[byte % TEMP_PASSWORD_ALPHABET.length] ?? "A";
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 10)}`;
}

export function hashSessionToken(token: string): string {
  return crypto
    .createHash("sha256")
    .update(`${token}:${getSessionSecret()}`)
    .digest("hex");
}

export function parseCookieHeader(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      const value = part.slice(eqIdx + 1).trim();
      return decodeURIComponent(value);
    }
  }
  return null;
}

function isHttpsRequest(request: Request): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto")?.toLowerCase();
  if (forwardedProto) {
    return forwardedProto.split(",")[0]?.trim() === "https";
  }
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

export function buildSessionCookie(request: Request, rawToken: string): string {
  const secureAttr = isHttpsRequest(request) ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SECONDS}${secureAttr}`;
}

export function buildClearSessionCookie(request: Request): string {
  const secureAttr = isHttpsRequest(request) ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureAttr}`;
}

export function checkLoginRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    return true;
  }
  return entry.count < LOGIN_MAX_ATTEMPTS;
}

export function recordLoginAttempt(key: string, success: boolean): void {
  if (success) {
    loginAttempts.delete(key);
    return;
  }
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export async function createUserSession(sql: DbSql, userId: string): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000).toISOString();
  await sql`
    DELETE FROM public.app_sessions
    WHERE expires_at < now()
  `;
  await sql`
    INSERT INTO public.app_sessions (token_hash, user_id, expires_at)
    VALUES (${tokenHash}, ${userId}, ${expiresAt})
  `;
  return rawToken;
}

export async function deleteUserSession(sql: DbSql, tokenHash: string): Promise<void> {
  await sql`
    DELETE FROM public.app_sessions
    WHERE token_hash = ${tokenHash}
  `;
}

export async function revokeAllUserSessions(sql: DbSql, userId: string): Promise<void> {
  await sql`
    DELETE FROM public.app_sessions
    WHERE user_id = ${userId}
  `;
}

export async function requireAuthUser(sql: DbSql, request: Request): Promise<AuthContext | null> {
  const rawToken = parseCookieHeader(request.headers.get("cookie"), SESSION_COOKIE_NAME);
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);
  const rows = await sql<
    Array<{
      id: string;
      email: string;
      full_name: string;
      must_change_password: boolean;
    }>
  >`
    SELECT u.id, u.email, u.full_name, u.must_change_password
    FROM public.app_sessions s
    JOIN public.app_users u ON u.id = s.user_id
    WHERE s.token_hash = ${tokenHash}
      AND s.expires_at > now()
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return null;
  return {
    user: {
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      mustChangePassword: Boolean(row.must_change_password),
    },
    tokenHash,
  };
}
