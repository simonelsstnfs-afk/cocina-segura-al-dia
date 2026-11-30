import { describe, expect, it } from "vitest";
import {
  checkItemKey,
  createEmptyDraft,
  type SavedShiftRecord,
} from "@/lib/appcc-data";
import {
  buildDailyArchiveSnapshot,
  buildOnDemandSanidadCsv,
  buildOnDemandSanidadReport,
  hasDailyArchiveActivity,
  normalizeDailyArchiveRecord,
} from "@/lib/daily-archive";
import { normalizeHistoryList } from "@/lib/kitchen-sync";

describe("daily-archive & on-demand Sanidad reporting", () => {
  it("builds self-contained daily snapshots preserving exact °C, checklists, and /api/uploads/ paths while stripping base64 & suppliers", () => {
    const emptyDraft = createEmptyDraft("2026-11-30");
    const emptySnap = buildDailyArchiveSnapshot(emptyDraft);
    expect(hasDailyArchiveActivity(emptySnap)).toBe(false);

    const activeDraft = createEmptyDraft("2026-11-30");
    activeDraft.temps = { t0: "2.4", t5: "-20.1" };
    activeDraft.checks = { [checkItemKey("checkManana", 0)]: true };
    activeDraft.fryers[0] = {
      id: "f1",
      name: "Freidora 1",
      filtered: true,
      polars: "11.5",
      lastChange: "2026-11-28",
      nextChange: "2026-12-01",
    };
    activeDraft.fotoNombre = "camara.jpg";
    activeDraft.fotoDataUrl = "/api/uploads/k1/2026-11/abc.jpg";
    activeDraft.accion = "Revisión puerta cámara";

    const snap = buildDailyArchiveSnapshot(activeDraft, { updatedBy: "user-1" });
    expect(hasDailyArchiveActivity(snap)).toBe(true);
    expect(snap.temps).toEqual({ t0: "2.4", t5: "-20.1" });
    expect(snap.fotoPath).toBe("/api/uploads/k1/2026-11/abc.jpg");
    expect(snap.groupsSnapshot.some((g) => g.id === "checkManana" && g.items[0]?.done === true)).toBe(
      true,
    );

    // Base64 strings never leak into archive snapshots
    activeDraft.fotoDataUrl = "data:image/jpeg;base64,SENSITIVE_INLINE_DATA";
    const strippedSnap = buildDailyArchiveSnapshot(activeDraft);
    expect(strippedSnap.fotoPath).toBeUndefined();
    expect(JSON.stringify(strippedSnap)).not.toContain("SENSITIVE_INLINE_DATA");
    expect(JSON.stringify(strippedSnap)).not.toContain("monthlyBudgetEur");
    expect(normalizeDailyArchiveRecord(snap)?.dateKey).toBe("2026-11-30");
  });

  it("generates chronological TXT and UTF-8 CSV reports for both unsigned auto-archived days and signed shifts without leaking today's live data", () => {
    const day28Draft = createEmptyDraft("2026-11-28");
    day28Draft.temps = { t0: "3.1", t5: "-19.5" };
    day28Draft.checks = { [checkItemKey("checkManana", 0)]: true };
    day28Draft.quality.manana.coldTemp = "2.9";
    day28Draft.quality.manana.hotTemp = "71.2";
    const day28Archive = buildDailyArchiveSnapshot(day28Draft);

    const day29Draft = createEmptyDraft("2026-11-29");
    day29Draft.temps = { t0: "6.8", t5: "-21.0" };
    day29Draft.accion = "Termostato reajustado";
    day29Draft.fotoNombre = "incidencia-29.jpg";
    const day29Archive = buildDailyArchiveSnapshot(day29Draft);

    const signed29: SavedShiftRecord = {
      id: "shift-29",
      fecha: "29/11/2026, 22:00:00",
      fechaIso: "2026-11-29T22:00:00",
      turno: "cierre",
      quien: "Norman Elie",
      accion: "Termostato reajustado",
      progreso: "95%",
      fueraDeRango: ["Cámara Ensalada (6.8°C)"],
      tieneFoto: true,
      fotoNombre: "incidencia-29.jpg",
      temps: { t0: "6.8", t5: "-21.0" },
      checks: { [checkItemKey("checkCierre", 0)]: true },
    };

    const txt = buildOnDemandSanidadReport({
      dailyRecords: [day29Archive, day28Archive],
      shiftRecords: [signed29],
      rangeLabel: "2026-11-28 a 2026-11-29",
      teamHeader: "NORMAN ELIE Y JUANMI",
    });

    // Chronological order: 2026-11-28 before 2026-11-29
    expect(txt.indexOf("=== DÍA 2026-11-28 ===")).toBeLessThan(
      txt.indexOf("=== DÍA 2026-11-29 ==="),
    );
    expect(txt).toContain("Sin firma manual");
    expect(txt).toContain("Cámara Ensalada (0 a 4°C): 3.1°C [OK]");
    expect(txt).toContain("Cámara Ensalada (0 a 4°C): 6.8°C [FUERA]");
    expect(txt).toContain("incidencia-29.jpg");
    expect(txt).not.toContain("TEMPERATURAS ACTUALES EN PANTALLA");
    expect(txt).not.toContain("WhatsApp");

    const csv = buildOnDemandSanidadCsv({
      dailyRecords: [day28Archive, day29Archive],
      shiftRecords: [signed29],
    });
    expect(csv.startsWith("\uFEFFFecha,Progreso,Turnos Firmados")).toBe(true);
    expect(csv).toContain("2026-11-28");
    expect(csv).toContain("Solo archivo automático");
    expect(csv).toContain("Cámara Ensalada: 3.1°C | Congelador General: -19.5°C");
    expect(csv).toContain("2026-11-29");
    expect(csv).toContain("Termostato reajustado");

    // normalizeHistoryList retains temps & checks on signed records
    const normalizedHistory = normalizeHistoryList([signed29]);
    expect(normalizedHistory[0]?.temps).toEqual({ t0: "6.8", t5: "-21.0" });
    expect(normalizedHistory[0]?.checks).toEqual({ [checkItemKey("checkCierre", 0)]: true });
  });
});
