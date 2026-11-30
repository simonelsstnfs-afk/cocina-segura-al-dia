import { describe, expect, it } from "vitest";
import {
  createEmptyJars,
  createEmptyShowCookingCleaning,
  createFryer,
  type SavedShiftRecord,
} from "@/lib/appcc-data";
import {
  buildAuditRangeReport,
  computeEquipmentReincidence,
  createDefaultAuditFilter,
  extractEquipmentNameFromOutOfRange,
  extractReadingFromOutOfRange,
  extractRecordDateKey,
  filterAuditHistory,
  summarizeAuditHistory,
} from "@/lib/audit-history";

function makeRecord(overrides: Partial<SavedShiftRecord>): SavedShiftRecord {
  return {
    id: overrides.id ?? "rec-1",
    fecha: overrides.fecha ?? "28/11/2026, 14:00:00",
    fechaIso: overrides.fechaIso ?? "2026-11-28T14:00:00",
    turno: overrides.turno ?? "tarde",
    quien: overrides.quien ?? "Norman Elie (Jefe Cocina)",
    accion: overrides.accion ?? "",
    progreso: overrides.progreso ?? "100%",
    fueraDeRango: overrides.fueraDeRango ?? [],
    tieneFoto: overrides.tieneFoto ?? false,
    fotoNombre: overrides.fotoNombre ?? "",
    ...(overrides.fotoDataUrl ? { fotoDataUrl: overrides.fotoDataUrl } : {}),
  };
}

describe("audit-history & local multi-role", () => {
  it("extracts date keys, equipment names, and temperature readings cleanly", () => {
    const r = makeRecord({ fechaIso: "2026-11-28T09:15:00" });
    expect(extractRecordDateKey(r)).toBe("2026-11-28");

    const legacy = makeRecord({ fechaIso: "", fecha: "5/11/2026, 22:10:00" });
    expect(extractRecordDateKey(legacy)).toBe("2026-11-05");

    expect(extractEquipmentNameFromOutOfRange("Cámara 1 - Verduras (9°C)")).toBe("Cámara 1 - Verduras");
    expect(extractReadingFromOutOfRange("Cámara 1 - Verduras (9°C)")).toBe("9°C");
  });

  it("filters history by date range, shift, incidents, and accent-insensitive query", () => {
    const records: SavedShiftRecord[] = [
      makeRecord({
        id: "r1",
        fechaIso: "2026-11-20T09:00:00",
        turno: "manana",
        fueraDeRango: [],
      }),
      makeRecord({
        id: "r2",
        fechaIso: "2026-11-25T16:00:00",
        turno: "tarde",
        fueraDeRango: ["Cámara 1 - Verduras (8.5°C)"],
        accion: "Ajuste de termostato",
        tieneFoto: true,
        fotoNombre: "camara1.jpg",
      }),
      makeRecord({
        id: "r3",
        fechaIso: "2026-11-28T23:00:00",
        turno: "cierre",
        fueraDeRango: ["Congelador 2 (-12°C)"],
        accion: "Revisión de goma de puerta",
      }),
    ];

    const filtered = filterAuditHistory(records, {
      fromDate: "2026-11-21",
      toDate: "2026-11-28",
      shift: "tarde",
      onlyIncidents: true,
      cameraQuery: "camara 1",
    });

    expect(filtered.map((r) => r.id)).toEqual(["r2"]);
    expect(createDefaultAuditFilter("2026-11-29", 30).toDate).toBe("2026-11-29");
  });

  it("computes equipment reincidence across 7d and 30d windows", () => {
    const records: SavedShiftRecord[] = [
      makeRecord({
        id: "old",
        fechaIso: "2026-10-15T10:00:00",
        fueraDeRango: ["Cámara 1 - Verduras (9°C)"],
      }),
      makeRecord({
        id: "d1",
        fechaIso: "2026-11-10T10:00:00",
        fueraDeRango: ["Cámara 1 - Verduras (8°C)"],
      }),
      makeRecord({
        id: "d2",
        fechaIso: "2026-11-25T10:00:00",
        fueraDeRango: ["Cámara 1 - Verduras (9.2°C)", "Congelador Carne (-11°C)"],
      }),
      makeRecord({
        id: "d3",
        fechaIso: "2026-11-28T21:00:00",
        fueraDeRango: ["Cámara 1 - Verduras (9.5°C)", "Congelador Carne (-10°C)"],
      }),
    ];

    const reincidence30 = computeEquipmentReincidence(records, "2026-11-29", 30);
    expect(reincidence30).toHaveLength(2);
    expect(reincidence30[0]).toEqual({
      equipmentName: "Cámara 1 - Verduras",
      count: 3,
      lastDate: "2026-11-28",
      lastReading: "9.5°C",
      severity: "alta",
    });
    expect(reincidence30[1]?.severity).toBe("media");

    const reincidence7 = computeEquipmentReincidence(records, "2026-11-29", 7);
    expect(reincidence7.every((item) => item.count === 2)).toBe(true);
  });

  it("summarizes filtered history and exports Sanidad range report without base64 or supplier data", () => {
    const records: SavedShiftRecord[] = [
      makeRecord({
        id: "r1",
        fecha: "27/11/2026, 22:00:00",
        fechaIso: "2026-11-27T22:00:00",
        turno: "cierre",
        fueraDeRango: ["Mesa fría (7°C)"],
        accion: "Traslado de producto a Cámara 2",
        tieneFoto: true,
        fotoNombre: "mesa-fria.jpg",
        fotoDataUrl: "data:image/jpeg;base64,SECRET_BASE64_SHOULD_NOT_APPEAR",
      }),
      makeRecord({
        id: "r2",
        fecha: "28/11/2026, 14:00:00",
        fechaIso: "2026-11-28T14:00:00",
        turno: "tarde",
      }),
    ];

    const summary = summarizeAuditHistory(records);
    expect(summary).toEqual({
      totalShifts: 2,
      shiftsWithIncidents: 1,
      totalOutOfRangeReadings: 1,
      shiftsWithPhoto: 1,
      uniqueDays: 2,
    });

    const report = buildAuditRangeReport({
      records,
      rangeLabel: "2026-11-27 a 2026-11-28",
      currentTemps: {},
      fryers: [createFryer("f1", "Freidora 1")],
      fryerLimit: "20",
      dateKey: "2026-11-28",
      jars: createEmptyJars(),
      showCookingCleaning: createEmptyShowCookingCleaning(),
      teamHeader: "NORMAN ELIE Y JUANMI",
    });

    expect(report).toContain("RANGO AUDITADO: 2026-11-27 a 2026-11-28 (2 turno(s) firmado(s))");
    expect(report).toContain("Mesa fría (7°C)");
    expect(report).toContain("mesa-fria.jpg");
    expect(report).not.toContain("SECRET_BASE64_SHOULD_NOT_APPEAR");
    expect(report).not.toContain("WhatsApp");
    expect(report).not.toContain("Presupuesto");
  });
});
