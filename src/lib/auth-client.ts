import { clearAllLocalSessionCaches, readCachedUser, writeCachedUser } from "./offline-cache";
import { unsubscribeFromWebPush } from "./pwa-notifications";

export interface AppUser {
  id: string;
  email: string;
  fullName: string;
  mustChangePassword: boolean;
}

export interface AuthConfig {
  publicSignupEnabled: boolean;
  requiresInviteCode: boolean;
  minPasswordLength: number;
}

export interface UserSessionInfo {
  id: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
  userAgent: string;
  ipAddress: string;
  isCurrent: boolean;
}

const DEFAULT_AUTH_CONFIG: AuthConfig = {
  publicSignupEnabled: false,
  requiresInviteCode: true,
  minPasswordLength: 10,
};

export const AUTH_CHANGE_EVENT = "appcc-auth-changed";

function notifyAuthChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
  }
}

function toAppUser(raw: unknown): AppUser | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj["id"] === "string" ? obj["id"] : "";
  const email = typeof obj["email"] === "string" ? obj["email"] : "";
  if (!id || !email) return null;
  return {
    id,
    email,
    fullName: typeof obj["fullName"] === "string" ? obj["fullName"] : "",
    mustChangePassword: Boolean(obj["mustChangePassword"]),
  };
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: unknown };
    if (typeof data?.error === "string" && data.error.trim()) {
      return data.error;
    }
  } catch {
    // Ignore JSON parse errors
  }
  return fallback;
}

export async function fetchAuthConfig(): Promise<AuthConfig> {
  try {
    const res = await fetch("/api/auth/config", {
      method: "GET",
      cache: "no-store",
    });
    if (!res.ok) return DEFAULT_AUTH_CONFIG;
    const data = (await res.json()) as Partial<AuthConfig>;
    return {
      publicSignupEnabled: Boolean(data.publicSignupEnabled),
      requiresInviteCode:
        typeof data.requiresInviteCode === "boolean" ? data.requiresInviteCode : true,
      minPasswordLength:
        typeof data.minPasswordLength === "number" && data.minPasswordLength >= 6
          ? data.minPasswordLength
          : DEFAULT_AUTH_CONFIG.minPasswordLength,
    };
  } catch {
    return DEFAULT_AUTH_CONFIG;
  }
}

/** Fetches the currently authenticated user, falling back to local cache when offline or unreachable. */
export async function fetchCurrentUser(): Promise<{ user: AppUser | null; fromCache: boolean }> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const cached = readCachedUser();
    return {
      user: cached
        ? {
            id: cached.id,
            email: cached.email,
            fullName: cached.fullName,
            mustChangePassword: Boolean(cached.mustChangePassword),
          }
        : null,
      fromCache: true,
    };
  }

  try {
    const res = await fetch("/api/auth/me", {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    });

    if (res.status === 401) {
      writeCachedUser(null);
      return { user: null, fromCache: false };
    }

    if (!res.ok) {
      const cached = readCachedUser();
      if (cached) {
        return {
          user: {
            id: cached.id,
            email: cached.email,
            fullName: cached.fullName,
            mustChangePassword: Boolean(cached.mustChangePassword),
          },
          fromCache: true,
        };
      }
      return { user: null, fromCache: false };
    }

    const data = (await res.json()) as { user?: unknown };
    const user = toAppUser(data?.user);
    writeCachedUser(user);
    return { user, fromCache: false };
  } catch {
    const cached = readCachedUser();
    return {
      user: cached
        ? {
            id: cached.id,
            email: cached.email,
            fullName: cached.fullName,
            mustChangePassword: Boolean(cached.mustChangePassword),
          }
        : null,
      fromCache: true,
    };
  }
}

export async function signInWithPassword(email: string, password: string): Promise<AppUser> {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "No se pudo iniciar sesión."));
  }
  const data = (await res.json()) as { user?: unknown };
  const user = toAppUser(data?.user);
  if (!user) throw new Error("Respuesta de sesión inválida.");
  writeCachedUser(user);
  notifyAuthChanged();
  return user;
}

export async function signUpWithPassword(
  email: string,
  password: string,
  fullName: string,
  inviteCode?: string,
): Promise<AppUser> {
  const res = await fetch("/api/auth/register", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email,
      password,
      fullName,
      ...(inviteCode?.trim() ? { inviteCode: inviteCode.trim().toUpperCase() } : {}),
    }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "No se pudo crear la cuenta."));
  }
  const data = (await res.json()) as { user?: unknown };
  const user = toAppUser(data?.user);
  if (!user) throw new Error("Respuesta de registro inválida.");
  writeCachedUser(user);
  notifyAuthChanged();
  return user;
}

export async function changeOwnPassword(
  newPassword: string,
  currentPassword?: string,
): Promise<AppUser> {
  const res = await fetch("/api/auth/change-password", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      password: newPassword,
      ...(currentPassword !== undefined ? { currentPassword } : {}),
    }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "No se pudo actualizar la contraseña."));
  }
  const data = (await res.json()) as { user?: unknown };
  const user = toAppUser(data?.user);
  if (!user) throw new Error("Respuesta inválida al cambiar contraseña.");
  writeCachedUser(user);
  notifyAuthChanged();
  return user;
}

export async function fetchActiveSessions(): Promise<UserSessionInfo[]> {
  const res = await fetch("/api/auth/sessions", {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "No se pudieron consultar las sesiones."));
  }
  const data = (await res.json()) as { sessions?: UserSessionInfo[] };
  return Array.isArray(data.sessions) ? data.sessions : [];
}

export async function revokeOtherSessions(): Promise<number> {
  const res = await fetch("/api/auth/sessions/revoke-others", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "No se pudieron cerrar las otras sesiones."));
  }
  const data = (await res.json()) as { revoked?: number };
  return typeof data.revoked === "number" ? data.revoked : 0;
}

export async function fetchRecoveryCodesStatus(): Promise<number> {
  const res = await fetch("/api/auth/recovery-codes", {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "No se pudo consultar el estado de recuperación."));
  }
  const data = (await res.json()) as { remainingCount?: number };
  return typeof data.remainingCount === "number" ? data.remainingCount : 0;
}

export async function regenerateRecoveryCodes(
  currentPassword: string,
): Promise<{ codes: string[]; remainingCount: number }> {
  const res = await fetch("/api/auth/recovery-codes/regenerate", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ currentPassword }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "No se pudieron generar los códigos de recuperación."));
  }
  const data = (await res.json()) as { codes?: string[]; remainingCount?: number };
  return {
    codes: Array.isArray(data.codes) ? data.codes : [],
    remainingCount: typeof data.remainingCount === "number" ? data.remainingCount : 0,
  };
}

export async function recoverAccountWithCode(input: {
  email: string;
  recoveryCode: string;
  newPassword: string;
}): Promise<AppUser> {
  const res = await fetch("/api/auth/recover-with-code", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, "No se pudo recuperar la cuenta."));
  }
  const data = (await res.json()) as { user?: unknown };
  const user = toAppUser(data?.user);
  if (!user) throw new Error("Respuesta inválida al recuperar cuenta.");
  writeCachedUser(user);
  notifyAuthChanged();
  return user;
}

export async function signOutAccount(): Promise<void> {
  try {
    const endpoint = await unsubscribeFromWebPush();
    if (endpoint) {
      await fetch("/api/push/unsubscribe", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint }),
      }).catch(() => undefined);
    }
  } catch {
    // Best-effort push cleanup
  }

  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
  } catch {
    // Clear local session cache even if offline
  }

  clearAllLocalSessionCaches();

  if (typeof window !== "undefined" && "caches" in window) {
    try {
      const keys = await window.caches.keys();
      await Promise.all(
        keys.map(async (cacheKey) => {
          const cache = await window.caches.open(cacheKey);
          await cache.delete("/");
          await cache.delete("/reset-password");
        }),
      );
    } catch {
      // Ignore cache API cleanup failures
    }
  }

  notifyAuthChanged();
}
