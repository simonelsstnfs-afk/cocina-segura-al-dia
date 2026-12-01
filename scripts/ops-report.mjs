#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let value = trimmed.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

function parseArgs(argv) {
  const opts = {
    hours: 24,
    limit: 50,
    source: "",
    level: "",
    category: "",
    raw: false,
  };
  let daysOverride = null;

  for (const arg of argv) {
    if (arg === "--raw") {
      opts.raw = true;
    } else if (arg.startsWith("--hours=")) {
      const n = Number(arg.slice("--hours=".length));
      if (Number.isFinite(n) && n > 0) opts.hours = Math.round(n);
    } else if (arg.startsWith("--days=")) {
      const n = Number(arg.slice("--days=".length));
      if (Number.isFinite(n) && n > 0) daysOverride = Math.round(n * 24);
    } else if (arg.startsWith("--limit=")) {
      const n = Number(arg.slice("--limit=".length));
      if (Number.isFinite(n) && n > 0) opts.limit = Math.round(n);
    } else if (arg.startsWith("--source=")) {
      opts.source = arg.slice("--source=".length).trim();
    } else if (arg.startsWith("--level=")) {
      opts.level = arg.slice("--level=".length).trim();
    } else if (arg.startsWith("--category=")) {
      opts.category = arg.slice("--category=".length).trim();
    }
  }

  if (daysOverride !== null) {
    opts.hours = daysOverride;
  }
  return opts;
}

function printHumanReport(report) {
  console.log("============================================================");
  console.log("  APPCC Cocina — Developer Telemetry Report");
  console.log("============================================================");
  console.log(
    `Generated: ${report.generatedAt} | Server Version: ${report.appVersion} | Window: last ${report.windowHours}h`,
  );
  console.log(
    `Totals: ${report.totals.total} events | Client errors: ${report.totals.clientErrors} | Server errors: ${report.totals.serverErrors} | Warnings: ${report.totals.warnings} | Info: ${report.totals.info} | Unique groups: ${report.totals.uniqueFingerprints}`,
  );

  if (Array.isArray(report.byCategory) && report.byCategory.length > 0) {
    console.log("\nBy category:");
    for (const item of report.byCategory) {
      console.log(`  - ${item.category}: ${item.count}`);
    }
  }

  if (Array.isArray(report.topGroups) && report.topGroups.length > 0) {
    console.log("\nTop grouped issues:");
    for (const group of report.topGroups) {
      const route = group.route ? ` @ ${group.route}` : "";
      const viewport = group.sampleViewport ? ` [${group.sampleViewport}]` : "";
      const version = group.sampleAppVersion ? ` v=${group.sampleAppVersion}` : "";
      console.log(
        `  [${group.count}x] ${group.source.toUpperCase()} ${group.level.toUpperCase()} (${group.category})${route}${viewport}${version}`,
      );
      console.log(`       msg: ${group.message}`);
      console.log(`       seen: ${group.firstSeen} -> ${group.lastSeen} (fp: ${group.fingerprint})`);
    }
  } else {
    console.log("\nNo grouped issues found in this window.");
  }

  if (Array.isArray(report.recent) && report.recent.length > 0) {
    console.log(`\nRecent events (showing ${report.recent.length}):`);
    for (const ev of report.recent) {
      const status = ev.statusCode ? ` HTTP ${ev.statusCode}` : "";
      const dur = typeof ev.durationMs === "number" ? ` ${ev.durationMs}ms` : "";
      const route = ev.route ? ` ${ev.method ?? ""} ${ev.route}`.trimEnd() : "";
      console.log(
        `  #${ev.id} ${ev.createdAt} [${ev.source}/${ev.level}] ${ev.category}${route}${status}${dur}`,
      );
      console.log(`       ${ev.message}`);
      if (ev.stack) {
        const previewLines = String(ev.stack).split(/\r?\n/).slice(0, 5);
        for (const line of previewLines) {
          console.log(`         ${line}`);
        }
      }
    }
  }
}

async function main() {
  loadEnvLocal();

  const token = (process.env["DEV_TELEMETRY_TOKEN"] || "").trim();
  if (!token) {
    console.error(
      "[ops:report] Falta DEV_TELEMETRY_TOKEN en el entorno o en .env.local.",
    );
    process.exit(1);
  }

  const baseUrl = (
    process.env["APP_PUBLIC_URL"] || "https://cocina.srv1711200.hstgr.cloud"
  ).replace(/\/+$/, "");
  const opts = parseArgs(process.argv.slice(2));

  const query = new URLSearchParams({
    hours: String(opts.hours),
    limit: String(opts.limit),
  });
  if (opts.source) query.set("source", opts.source);
  if (opts.level) query.set("level", opts.level);
  if (opts.category) query.set("category", opts.category);

  const endpoint = `${baseUrl}/api/dev/telemetry?${query.toString()}`;
  const res = await fetch(endpoint, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error(`[ops:report] Error HTTP ${res.status} en ${endpoint}: ${body}`);
    process.exit(1);
  }

  const report = await res.json();
  if (opts.raw) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    printHumanReport(report);
  }
}

main().catch((err) => {
  console.error("[ops:report] Error de conexión:", err instanceof Error ? err.message : err);
  process.exit(1);
});
