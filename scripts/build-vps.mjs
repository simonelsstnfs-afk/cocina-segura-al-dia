import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const viteBin = resolve(process.cwd(), "node_modules", "vite", "bin", "vite.js");
const result = spawnSync(process.execPath, [viteBin, "build"], {
  stdio: "inherit",
  env: {
    ...process.env,
    NITRO_PRESET: process.env["NITRO_PRESET"]?.trim() || "node-server",
  },
});

if (result.error) {
  console.error("[build-vps] Error al ejecutar Vite:", result.error);
  process.exit(1);
}

process.exit(result.status ?? 0);
