import { describe, expect, it } from "vitest";
import {
  BUFFET_OPENING_ITEMS,
  STAFF_DINING_OPENING_ITEMS,
  QUALITY_SHIFTS, createEmptyQuality, normalizeQuality, calculateQualityProgress,
  getQualityOutOfRange, getQualityTemperatureSpecs, createEmptyDraft, validateSignOff,
  buildAdminPendingSummary, buildSanidadReport, createEmptyBuffetOpening, normalizeBuffetOpening,
  rollOverBuffetOpening, calculateBuffetOpeningProgress, type SavedShiftRecord,
} from "@/lib/appcc-data";
import { formatUserIdentity, isKitchenMainAdmin, normalizeDraftForDay } from "@/lib/kitchen-sync";

describe("Daily quality controls", () => {
  it("keeps morning, afternoon and night controls independent", () => {
    const quality = createEmptyQuality();
    expect(QUALITY_SHIFTS.map((s) => s.id)).toEqual(["manana", "tarde", "noche"]);
    quality.manana.customerFood = true;
    quality.tarde.staffFood = true;
    quality.noche.buffetSetup = true;
    expect(quality.tarde.customerFood).toBe(false);
    expect(quality.noche.staffFood).toBe(false);
    expect(quality.manana.buffetSetup).toBe(false);
    expect(calculateQualityProgress(quality)).toEqual({ completed: 3, total: 15 });
  });
  it("checks both cold and hot buffet temperatures separately in every shift", () => {
    const quality = createEmptyQuality();
    expect(getQualityTemperatureSpecs().map(({ camera }) => [camera.min, camera.max])).toEqual([[0, 4], [65, 90]]);
    for (const shift of QUALITY_SHIFTS) {
      quality[shift.id].coldTemp = "4";
      quality[shift.id].hotTemp = "65";
    }
    expect(getQualityOutOfRange(quality)).toHaveLength(0);
    quality.tarde.coldTemp = "5";
    quality.noche.hotTemp = "64";
    expect(getQualityOutOfRange(quality).map(({ camera }) => camera.id)).toEqual(["quality-tarde-coldTemp", "quality-noche-hotTemp"]);
    expect(quality.manana.coldTemp).toBe("4");
    expect(calculateQualityProgress(quality).completed).toBe(6);
  });
  it("starts a new daily draft with every quality control pending", () => {
    const previous = createEmptyDraft("2026-11-27");
    previous.quality.noche.customerFood = true;
    previous.quality.noche.coldTemp = "3";
    expect(calculateQualityProgress(createEmptyDraft("2026-11-28").quality).completed).toBe(0);
    expect(previous.quality.noche.coldTemp).toBe("3");
  });
  it("hydrates old drafts safely and copies signed snapshots without sharing objects", () => {
    expect(normalizeQuality(undefined)).toEqual(createEmptyQuality());
    const quality = createEmptyQuality();
    quality.noche.hotTemp = "75";
    const snapshot = normalizeQuality(quality);
    quality.noche.hotTemp = "80";
    expect(snapshot.noche.hotTemp).toBe("75");
    expect(normalizeQuality({ manana: { customerFood: "yes", coldTemp: 4 } }).manana).toEqual(createEmptyQuality().manana);
  });
  it("applies the existing photo and corrective-action sign-off rule to quality temperatures", () => {
    const quality = createEmptyQuality();
    quality.noche.hotTemp = "50";
    expect(validateSignOff({ temps: {}, quality, accion: "Recalentado", tieneFoto: false }).ok).toBe(false);
    expect(validateSignOff({ temps: {}, quality, accion: "", tieneFoto: true }).ok).toBe(false);
    expect(validateSignOff({ temps: {}, quality, accion: "Recalentado", tieneFoto: true }).ok).toBe(true);
  });
  it("includes signed quality observations without overwriting them with current readings", () => {
    const quality = createEmptyQuality();
    quality.noche.hotTemp = "75";
    const record: SavedShiftRecord = { id: "1", fecha: "27/11/2026", fechaIso: "2026-11-27T22:00:00", turno: "cierre", quien: "Norman", accion: "", progreso: "0%", fueraDeRango: [], tieneFoto: false, fotoNombre: "", quality: normalizeQuality(quality) };
    quality.noche.hotTemp = "80";
    const report = buildSanidadReport([record], {}, [], "20", "2026-11-27", undefined, quality);
    expect(report).toContain("75°C [OK]");
    expect(report).toContain("80°C [OK]");
  });
});

describe("Apertura de bufets (almuerzo y cena), bar piscina y comedor de personal", () => {
  it("define los horarios exactos de verano, invierno y bar piscina", () => {
    const byId = Object.fromEntries(BUFFET_OPENING_ITEMS.map((item) => [item.id, item]));
    expect(byId["lunchOk"]?.title).toContain("13:00");
    expect(byId["lunchOk"]?.hours).toEqual({ verano: "13:00 a 15:30", invierno: "13:00 a 15:00" });
    expect(byId["dinnerOk"]?.hours).toEqual({ verano: "19:00 a 22:00", invierno: "18:30 a 21:30" });
    expect(byId["poolBarOk"]?.hours).toEqual({ verano: "10:30 a 18:30", invierno: "10:30 a 18:30" });
    const staffById = Object.fromEntries(STAFF_DINING_OPENING_ITEMS.map((item) => [item.id, item]));
    expect(staffById["staffBreakfastOk"]?.hours).toBe("06:45 a 09:00");
    expect(staffById["staffLunchOk"]?.hours).toBe("11:30 a 15:00");
    expect(staffById["staffDinnerOk"]?.hours).toBe("17:45 a 20:00");
  });

  it("cuenta de forma independiente almuerzo, cena, bar piscina y comedor de personal", () => {
    const opening = createEmptyBuffetOpening("invierno");
    expect(calculateBuffetOpeningProgress(opening)).toEqual({ completed: 0, total: 6 });
    opening.lunchOk = true;
    expect(calculateBuffetOpeningProgress(opening)).toEqual({ completed: 1, total: 6 });
    opening.poolBarOk = true;
    opening.staffBreakfastOk = true;
    expect(calculateBuffetOpeningProgress(opening)).toEqual({ completed: 3, total: 6 });
    expect(opening.dinnerOk).toBe(false);
    expect(opening.staffLunchOk).toBe(false);
    expect(opening.staffDinnerOk).toBe(false);
  });

  it("al cambiar de día reinicia los chequeos de apertura pero mantiene la temporada", () => {
    const yesterday = {
      ...createEmptyDraft("2026-11-26"),
      buffetOpening: {
        season: "invierno" as const,
        lunchOk: true,
        dinnerOk: true,
        poolBarOk: true,
        staffBreakfastOk: true,
        staffLunchOk: true,
        staffDinnerOk: true,
      },
    };
    const rolled = normalizeDraftForDay(yesterday, "2026-11-27");
    expect(rolled.buffetOpening).toEqual(createEmptyBuffetOpening("invierno"));
    expect(rollOverBuffetOpening(yesterday.buffetOpening).season).toBe("invierno");
    expect(normalizeBuffetOpening(undefined)).toEqual(createEmptyBuffetOpening("verano"));
  });

  it("incluye la apertura de bufets, bar piscina y la cuenta real en el informe de Sanidad", () => {
    const opening = {
      season: "invierno" as const,
      lunchOk: true,
      dinnerOk: false,
      poolBarOk: true,
      staffBreakfastOk: true,
      staffLunchOk: false,
      staffDinnerOk: true,
    };
    const signed: SavedShiftRecord = {
      id: "1",
      fecha: "27/11/2026, 15:10:00",
      fechaIso: "2026-11-27T15:10:00",
      turno: "tarde",
      quien: "Juanmi (Segundo)",
      cuenta: "Juanmi (juanmi@cocina.es)",
      accion: "",
      progreso: "80%",
      fueraDeRango: [],
      tieneFoto: false,
      fotoNombre: "",
      buffetOpening: opening,
    };
    const report = buildSanidadReport([signed], {}, [], "20", "2026-11-27", undefined, undefined, undefined, "NORMAN ELIE Y JUANMI", opening);
    expect(report).toContain("Cuenta: Juanmi (juanmi@cocina.es)");
    expect(report).toContain("APERTURA DE BUFETS Y BAR PISCINA (Temporada: Invierno):");
    expect(report).toContain("13:00 a 15:00");
    expect(report).toContain("18:30 a 21:30");
    expect(report).toContain("10:30 a 18:30");
    expect(report).toContain("APERTURA Y CHEQUEO COMEDOR DE PERSONAL:");
    expect(report).toContain("06:45 a 09:00");
    expect(report).toContain("11:30 a 15:00");
    expect(report).toContain("17:45 a 20:00");
    expect(formatUserIdentity({ email: "juanmi@cocina.es", user_metadata: { full_name: "Juanmi" } })).toBe("Juanmi (juanmi@cocina.es)");
    expect(formatUserIdentity({ email: "norman@cocina.es" })).toBe("norman@cocina.es");
  });

  it("identifica al administrador principal por creador de la cocina y resume tareas pendientes de ambos", () => {
    const kitchen = { id: "k1", name: "Cocina", inviteCode: "ABC123", createdBy: "norman-uid" };
    expect(isKitchenMainAdmin(kitchen, "norman-uid")).toBe(true);
    expect(isKitchenMainAdmin(kitchen, "juanmi-uid")).toBe(false);
    expect(isKitchenMainAdmin(null, "norman-uid")).toBe(false);

    const draft = createEmptyDraft("2026-11-27");
    draft.buffetOpening.lunchOk = true;
    const summary = buildAdminPendingSummary(draft, {}, { completed: 1, total: 3 });
    expect(summary.shifts.map((s) => s.shift)).toEqual(["manana", "tarde", "cierre"]);
    expect(summary.qualityCompleted).toBe(1);
    expect(summary.qualityTotal).toBe(21);
    expect(summary.qualityPendingCount).toBe(20);
    expect(summary.ordersPendingCount).toBe(2);
    expect(summary.personalPending.length).toBe(9);
  });
});