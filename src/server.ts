import "./lib/error-capture";

import { consumeLastCapturedError, describeError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { handleApiRequest } from "./server/api-router";
import { applySecurityHeaders } from "./server/auth";
import { startPushScheduler } from "./server/push";
import { recordServerTelemetryEvent } from "./server/telemetry";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;
let schedulerStarted = false;

function ensureScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;
  startPushScheduler();
}

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(
  response: Response,
  request: Request,
): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  const captured = consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`);
  console.error(captured);
  if (!process.env["VITEST"]) {
    let route = "/";
    try {
      route = new URL(request.url).pathname;
    } catch {
      route = "/";
    }
    void recordServerTelemetryEvent({
      level: "error",
      category: "ssr_crash",
      message: captured instanceof Error ? captured.message : String(captured),
      stack: describeError(captured),
      route,
      method: request.method,
      statusCode: 500,
      userAgent: request.headers.get("user-agent") ?? "",
    });
  }
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

// Hosting/Traefik handles edge compression; never manually compress responses here.
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    ensureScheduler();
    let isApi = false;
    try {
      const url = new URL(request.url);
      isApi = url.pathname.startsWith("/api/");
      if (isApi) {
        return applySecurityHeaders(request, await handleApiRequest(request), true);
      }

      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      const normalized = await normalizeCatastrophicSsrResponse(response, request);
      return applySecurityHeaders(request, normalized, false);
    } catch (error) {
      console.error(error);
      if (!process.env["VITEST"]) {
        let route = "/";
        try {
          route = new URL(request.url).pathname;
        } catch {
          route = "/";
        }
        void recordServerTelemetryEvent({
          level: "error",
          category: isApi ? "api_crash" : "ssr_crash",
          message: error instanceof Error ? error.message : String(error),
          stack: describeError(error),
          route,
          method: request.method,
          statusCode: 500,
          userAgent: request.headers.get("user-agent") ?? "",
        });
      }
      return applySecurityHeaders(
        request,
        new Response(renderErrorPage(), {
          status: 500,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
        isApi,
      );
    }
  },
};
