export type ClientTelemetryLevel = "error" | "warn" | "info";

export interface ClientTelemetryInput {
  level?: ClientTelemetryLevel | undefined;
  category: string;
  message: string;
  stack?: string | undefined;
  meta?: Record<string, unknown> | undefined;
}

interface QueuedTelemetryPayload {
  level: ClientTelemetryLevel;
  category: string;
  message: string;
  stack?: string;
  route: string;
  appVersion: string;
  online: boolean;
  standalone: boolean;
  viewport?: string;
  meta?: Record<string, unknown>;
}

const NOISE_RE = /(ResizeObserver loop|AbortError)/i;
const DEDUP_WINDOW_MS = 30_000;
const RATE_WINDOW_MS = 60_000;
const MAX_EVENTS_PER_WINDOW = 10;
const MAX_OFFLINE_QUEUE = 5;

const recentSentKeys = new Map<string, number>();
const sentTimestamps: number[] = [];
const offlineQueue: QueuedTelemetryPayload[] = [];
let listenersInstalled = false;

function isTestMode(): boolean {
  try {
    return import.meta.env.MODE === "test";
  } catch {
    return false;
  }
}

function getAppVersion(): string {
  try {
    const version = import.meta.env["VITE_APP_VERSION"];
    return typeof version === "string" && version.trim() ? version.trim() : "dev";
  } catch {
    return "dev";
  }
}

function dispatchPayload(payload: QueuedTelemetryPayload): void {
  try {
    void fetch("/api/telemetry", {
      method: "POST",
      credentials: "include",
      keepalive: true,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => {
      // Never surface telemetry transport failures to end users
    });
  } catch {
    // Ignore synchronous fetch issues in constrained environments
  }
}

function flushOfflineTelemetryQueue(): void {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  while (offlineQueue.length > 0) {
    const item = offlineQueue.shift();
    if (!item) break;
    dispatchPayload(item);
  }
}

/**
 * Sends a silent diagnostic event to `/api/telemetry` without affecting UI or throwing errors.
 */
export function reportClientTelemetry(
  input: ClientTelemetryInput,
  options?: { force?: boolean },
): void {
  if (typeof window === "undefined") return;
  if (isTestMode() && !options?.force) return;

  const category = input.category.trim().slice(0, 64);
  const message = input.message.trim().slice(0, 500);
  if (!category || !message) return;
  if (NOISE_RE.test(message)) return;

  const now = Date.now();
  const dedupKey = `${category}:${message}`;
  const lastAt = recentSentKeys.get(dedupKey) ?? 0;
  if (now - lastAt < DEDUP_WINDOW_MS) return;

  while (sentTimestamps.length > 0 && now - (sentTimestamps[0] ?? 0) >= RATE_WINDOW_MS) {
    sentTimestamps.shift();
  }
  if (sentTimestamps.length >= MAX_EVENTS_PER_WINDOW) return;

  if (recentSentKeys.size > 100) {
    recentSentKeys.clear();
  }
  recentSentKeys.set(dedupKey, now);
  sentTimestamps.push(now);

  const online = typeof navigator !== "undefined" ? navigator.onLine !== false : true;
  let standalone = false;
  try {
    standalone = Boolean(window.matchMedia?.("(display-mode: standalone)")?.matches);
  } catch {
    standalone = false;
  }

  const viewport =
    typeof window.innerWidth === "number" &&
    typeof window.innerHeight === "number" &&
    window.innerWidth > 0 &&
    window.innerHeight > 0
      ? `${Math.round(window.innerWidth)}x${Math.round(window.innerHeight)}`
      : undefined;

  const payload: QueuedTelemetryPayload = {
    level: input.level ?? "error",
    category,
    message,
    ...(input.stack ? { stack: input.stack.slice(0, 2_000) } : {}),
    route: (window.location?.pathname || "/").slice(0, 200),
    appVersion: getAppVersion(),
    online,
    standalone,
    ...(viewport ? { viewport } : {}),
    ...(input.meta ? { meta: input.meta } : {}),
  };

  if (!online) {
    if (offlineQueue.length < MAX_OFFLINE_QUEUE) {
      offlineQueue.push(payload);
    }
    return;
  }

  dispatchPayload(payload);
}

/**
 * Registers silent global `error`, `unhandledrejection`, and `online` queue-flush listeners once.
 */
export function installGlobalTelemetryListeners(options?: { force?: boolean }): () => void {
  if (typeof window === "undefined" || (isTestMode() && !options?.force) || listenersInstalled) {
    return () => {};
  }
  listenersInstalled = true;

  const handleWindowError = (event: ErrorEvent) => {
    const err = event.error instanceof Error ? event.error : null;
    const message = err?.message || event.message || "Unhandled window error";
    reportClientTelemetry({
      level: "error",
      category: "window_error",
      message,
      stack: err?.stack,
      meta: event.filename
        ? {
            filename: event.filename.split(/[?#]/)[0]?.slice(-120),
            lineno: event.lineno,
            colno: event.colno,
          }
        : undefined,
    });
  };

  const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const err = reason instanceof Error ? reason : null;
    const message =
      err?.message || (typeof reason === "string" ? reason : "Unhandled promise rejection");
    reportClientTelemetry({
      level: "error",
      category: "unhandled_rejection",
      message,
      stack: err?.stack,
    });
  };

  const handleOnline = () => {
    flushOfflineTelemetryQueue();
  };

  window.addEventListener("error", handleWindowError);
  window.addEventListener("unhandledrejection", handleUnhandledRejection);
  window.addEventListener("online", handleOnline);

  return () => {
    listenersInstalled = false;
    window.removeEventListener("error", handleWindowError);
    window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    window.removeEventListener("online", handleOnline);
  };
}

export function resetClientTelemetryForTests(): void {
  recentSentKeys.clear();
  sentTimestamps.length = 0;
  offlineQueue.length = 0;
  listenersInstalled = false;
}
