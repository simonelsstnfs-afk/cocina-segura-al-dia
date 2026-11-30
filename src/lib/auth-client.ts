import { readCachedUser, writeCachedUser } from "./offline-cache";

export interface AppUser {
  id: string;
  email: string;
  fullName: string;
  mustChangePassword: boolean;
}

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
): Promise<AppUser> {
  const res = await fetch("/api/auth/register", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password, fullName }),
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

export async function changeOwnPassword(newPassword: string): Promise<AppUser> {
  const res = await fetch("/api/auth/change-password", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ password: newPassword }),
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

export async function signOutAccount(): Promise<void> {
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
    });
  } catch {
    // Clear local session cache even if offline
  }
  writeCachedUser(null);
  notifyAuthChanged();
}
