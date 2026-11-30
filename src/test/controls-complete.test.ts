import { describe, expect, it } from "vitest";
import { CAMARAS, CHECKLIST_GROUPS, checkItemKey, findDuplicateChecklistItems, getPendingControls } from "@/lib/appcc-data";

const allChecked = () => {
  const c: Record<string, boolean> = {};
  for (const g of CHECKLIST_GROUPS) g.items.forEach((_, i) => (c[checkItemKey(g.id, i)] = true));
  return c;
};
const allTemps = () => Object.fromEntries(CAMARAS.map((c) => [c.id, String(c.min)]));

describe("controles completos antes de firmar", () => {
  it("no hay controles repetidos en la aplicación", () => {
    expect(findDuplicateChecklistItems()).toEqual([]);
  });
  it("mañana exige las 18 temperaturas", () => {
    expect(getPendingControls("manana", {}, allChecked())).toHaveLength(18);
  });
  it("una temperatura no válida cuenta como pendiente", () => {
    expect(getPendingControls("manana", { ...allTemps(), t0: "-" }, allChecked())).toHaveLength(1);
  });
  it("un punto de limpieza sin marcar bloquea el cierre", () => {
    const c = allChecked();
    c[checkItemKey("checkCierre", 0)] = false;
    expect(getPendingControls("cierre", {}, c)).toHaveLength(1);
  });
  it("todo relleno permite firmar", () => {
    expect(getPendingControls("tarde", {}, allChecked())).toEqual([]);
  });
});
