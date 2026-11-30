import { describe, expect, it } from "vitest";
import {
  CAMARAS,
  CHECKLIST_GROUPS,
  TOTAL_ITEMS,
  addDaysToDateKey,
  buildSanidadReport,
  calculateProgress,
  checkItemKey,
  createEmptyJars,
  createEmptyShowCookingCleaning,
  evaluateTemperature,
  getJarsStatus,
  getShowCookingCleaningStatus,
  getShowCookingNextCleaning,
  normalizeJars,
  normalizeShowCookingCleaning,
  parseIntervalDays,
  sanitizeTemperatureInput,
  toggleTemperatureSign,
  validateSignOff,
  type SavedShiftRecord,
  createFryer,
  getFryerStatus,
  getNextOilChangeDay,
  migrateCleaningChecks,
  parsePolarPercentage,
  rollOverFryers,
} from "@/lib/appcc-data";

describe("Fryer daily oil records", () => {
  it("resets daily filtration for a new day", () => {
    const fryer = { ...createFryer("f1", "Freidora piscina"), filtered: true };
    expect(rollOverFryers([fryer])[0]?.filtered).toBe(false);
    expect(fryer.filtered).toBe(true);
  });
  it("resets daily polar measurement but keeps oil-change dates", () => {
    const fryer = { ...createFryer("f1", "Freidora piscina"), polars: "18,5", lastChange: "2026-11-25", nextChange: "2026-11-28" };
    expect(rollOverFryers([fryer])[0]).toEqual({ ...fryer, polars: "" });
  });
  it("flags a scheduled oil change on its date and afterwards", () => {
    const fryer = { ...createFryer("f1", "Freidora 1"), nextChange: "2026-11-25" };
    expect(getFryerStatus(fryer, "", "2026-11-24")).not.toContain("CAMBIAR ACEITE");
    expect(getFryerStatus(fryer, "", "2026-11-25")).toBe("CAMBIAR ACEITE");
  });
  it("requires an oil change every Thursday and Sunday", () => {
    const fryer = createFryer("f1", "Freidora 1");
    expect(getFryerStatus(fryer, "", "2026-11-26")).toContain("CAMBIAR ACEITE");
    expect(getFryerStatus(fryer, "", "2026-11-29")).toContain("CAMBIAR ACEITE");
    expect(getFryerStatus(fryer, "", "2026-11-27")).not.toContain("CAMBIAR ACEITE");
    expect(getFryerStatus({ ...fryer, lastChange: "2026-11-26" }, "", "2026-11-26")).not.toContain("CAMBIAR ACEITE");
    expect(getNextOilChangeDay("2026-11-27")).toBe("2026-11-29");
    expect(getNextOilChangeDay("2026-11-29")).toBe("2026-12-03");
  });
  it("counts each new daily equipment check independently", () => {
    const checks: Record<string, boolean> = {};
    for (let i = 0; i < 21; i += 1) {
      checks[checkItemKey("checkEquiposDiarios", i)] = true;
      expect(calculateProgress({}, checks).completed).toBe(i + 1);
    }
  });
  it("keeps completed tasks mapped correctly when removing duplicate cleaning checks", () => {
    const migrated = migrateCleaningChecks({ "checkDetalle:7": true, "checkDetalle:8": false, "checkDetalle:9": true, "checkBasura:1": true, "checkBasura:2": false, "checkBasura:4": true });
    expect(migrated["checkCierre:2"]).toBe(true);
    expect(migrated["checkCierre:9"]).toBe(true);
    expect(migrated["checkDetalle:7"]).toBe(false);
    expect(migrated["checkBasura:1"]).toBe(false);
    expect(migrated["checkBasura:3"]).toBe(true);
    expect(migrateCleaningChecks(migrated, 2)).toEqual(migrated);
  });
  it("counts the five fortnightly checks separately from the daily checks", () => {
    const checks: Record<string, boolean> = {};
    for (let i = 0; i < 5; i += 1) {
      checks[checkItemKey("checkQuincenal", i)] = true;
      expect(calculateProgress({}, checks).completed).toBe(i + 1);
    }
  });
  it("warns from Norman's 14% lower boundary", () => {
    const fryer = createFryer("f1", "Freidora 1");
    expect(getFryerStatus({ ...fryer, polars: "13,9" }, "20", "2026-11-27")).toBe("Por debajo del límite de componentes polares");
    expect(getFryerStatus({ ...fryer, polars: "14" }, "20", "2026-11-27")).toContain("PREPARAR CAMBIO");
    expect(getFryerStatus({ ...fryer, polars: "19,9" }, "20", "2026-11-27")).toContain("PREPARAR CAMBIO");
  });
  it("requires changing oil at Norman's 20% upper boundary", () => {
    const fryer = createFryer("f1", "Freidora 1");
    expect(getFryerStatus({ ...fryer, polars: "20" }, "20", "2026-11-27")).toBe("CAMBIAR ACEITE");
    expect(getFryerStatus({ ...fryer, polars: "21" }, "", "2026-11-27")).toBe("CAMBIAR ACEITE");
  });
  it("records a completed oil change today", () => {
    const fryer = { ...createFryer("f1", "Freidora 1"), polars: "5", lastChange: "2026-11-27" };
    expect(getFryerStatus(fryer, "23", "2026-11-27")).toBe("Cambio de aceite registrado hoy");
    expect(getFryerStatus({ ...fryer, polars: "20" }, "20", "2026-11-27")).toBe("CAMBIAR ACEITE");
  });
  it("accepts decimal percentage measurements and rejects invalid measurements", () => {
    expect(parsePolarPercentage("18,5")).toBe(18.5);
    expect(parsePolarPercentage("101")).toBeNull();
    expect(parsePolarPercentage("-1")).toBeNull();
    expect(parsePolarPercentage("")).toBeNull();
  });
  it("includes daily oil operations and dates in the Sanidad report", () => {
    const fryer = { ...createFryer("f1", "Freidora piscina"), filtered: true, polars: "18,5", lastChange: "2026-11-25", nextChange: "2026-11-28" };
    const report = buildSanidadReport([], {}, [fryer], "", "2026-11-27");
    expect(report).toContain("Filtrado diario: Realizado");
    expect(report).toContain("Componentes polares: 18,5%");
    expect(report).toContain("Último cambio: 2026-11-25");
    expect(report).toContain("Próximo cambio previsto: 2026-11-28");
  });
});

describe("APPCC temperature ranges and sign-off rules", () => {
  it("evaluates refrigerated chambers (0 to 4°C) at boundaries and out of range", () => {
    expect(evaluateTemperature("0", 0, 4)).toBe("ok");
    expect(evaluateTemperature("4", 0, 4)).toBe("ok");
    expect(evaluateTemperature("2.5", 0, 4)).toBe("ok");
    expect(evaluateTemperature("-0.5", 0, 4)).toBe("fuera");
    expect(evaluateTemperature("6.2", 0, 4)).toBe("fuera");
    expect(evaluateTemperature("", 0, 4)).toBe("pendiente");
  });

  it("accepts cold-room readings from 0 to 15°C for the five cuartos fríos", () => {
    const coldRooms = CAMARAS.filter((c) => c.name.startsWith("Cuarto Frío"));
    expect(coldRooms.map((c) => c.name)).toEqual([
      "Cuarto Frío Carnicería",
      "Cuarto Frío Pescadería",
      "Cuarto Frío Pastelería",
      "Cuarto Frío Ensaladas",
      "Cuarto Frío Desayuno",
    ]);
    for (const room of coldRooms) {
      expect([room.min, room.max]).toEqual([0, 15]);
      expect(evaluateTemperature("0", room.min, room.max)).toBe("ok");
      expect(evaluateTemperature("15", room.min, room.max)).toBe("ok");
      expect(evaluateTemperature("12,5", room.min, room.max)).toBe("ok");
      expect(evaluateTemperature("15.1", room.min, room.max)).toBe("fuera");
      expect(evaluateTemperature("-0.5", room.min, room.max)).toBe("fuera");
    }
    // other refrigerated equipment keeps the 0 to 4°C limit
    expect(CAMARAS.filter((c) => c.name === "Cámara Ensalada")[0]?.max).toBe(4);
    expect(CAMARAS.filter((c) => c.name === "Neveras bajo mesa")[0]?.max).toBe(4);
    expect(CAMARAS.filter((c) => c.name === "Buffet Frío")[0]?.max).toBe(4);
  });

  it("controls under-counter fridges of the pool bar and the show cooking zone at 0 to 4°C", () => {
    const zones = CAMARAS.filter((c) => c.name.startsWith("Neveras bajo mesa - "));
    expect(zones.map((c) => c.name)).toEqual([
      "Neveras bajo mesa - Bar Piscina",
      "Neveras bajo mesa - Show Cooking",
    ]);
    for (const zone of zones) {
      expect([zone.min, zone.max]).toEqual([0, 4]);
      expect(evaluateTemperature("0", zone.min, zone.max)).toBe("ok");
      expect(evaluateTemperature("4", zone.min, zone.max)).toBe("ok");
      expect(evaluateTemperature("3,5", zone.min, zone.max)).toBe("ok");
      expect(evaluateTemperature("4.1", zone.min, zone.max)).toBe("fuera");
      expect(evaluateTemperature("-0.5", zone.min, zone.max)).toBe("fuera");
    }
    const report = buildSanidadReport([], {
      t16: "3",
      t17: "9",
    });
    expect(report).toContain("Neveras bajo mesa - Bar Piscina (0 a 4°C): 3°C [OK]");
    expect(report).toContain("Neveras bajo mesa - Show Cooking (0 a 4°C): 9°C [FUERA]");
  });

  it("controls cleaning of buffet carts and storage towers in the closing cleaning check", () => {
    const cierre = CHECKLIST_GROUPS.filter((g) => g.id === "checkCierre")[0];
    expect(cierre?.items).toContain("Carros de bufetear: limpios y desinfectados");
    expect(cierre?.items).toContain("Torres de almacenar: limpias por dentro y por fuera");
  });

  it("evaluates freezers (-30 to -18°C) and hot buffets (65 to 90°C)", () => {
    expect(evaluateTemperature("-22", -30, -18)).toBe("ok");
    expect(evaluateTemperature("-15", -30, -18)).toBe("fuera");
    expect(evaluateTemperature("72", 65, 90)).toBe("ok");
    expect(evaluateTemperature("60", 65, 90)).toBe("fuera");
  });

  it("keeps the minus sign so freezer readings can be typed", () => {
    expect(sanitizeTemperatureInput("-")).toBe("-");
    expect(sanitizeTemperatureInput("-22")).toBe("-22");
    expect(sanitizeTemperatureInput("-2,5")).toBe("-2,5");
    expect(sanitizeTemperatureInput("-2.5")).toBe("-2.5");
    expect(sanitizeTemperatureInput("−18,5")).toBe("-18,5");
    expect(sanitizeTemperatureInput("2--5")).toBe("25");
    expect(sanitizeTemperatureInput("3..5")).toBe("3.5");
    expect(sanitizeTemperatureInput("3,5,2")).toBe("3,52");
    expect(sanitizeTemperatureInput("a1b2")).toBe("12");
    expect(sanitizeTemperatureInput("")).toBe("");
    expect(evaluateTemperature(sanitizeTemperatureInput("-20"), -30, -18)).toBe("ok");
  });

  it("toggles the minus sign before or after typing digits", () => {
    expect(toggleTemperatureSign("")).toBe("-");
    expect(toggleTemperatureSign("-")).toBe("");
    expect(toggleTemperatureSign("20")).toBe("-20");
    expect(toggleTemperatureSign("-20")).toBe("20");
    expect(toggleTemperatureSign("18,5")).toBe("-18,5");
    expect(toggleTemperatureSign("-18,5")).toBe("18,5");
  });

  it("calculates progress across all 18 temperatures and 103 checklist items", () => {
    expect(CAMARAS.length).toBe(18);
    expect(TOTAL_ITEMS).toBe(121);

    const partial = calculateProgress(
      { t0: "3", t5: "-20" },
      { [checkItemKey("checkManana", 0)]: true, [checkItemKey("checkQuim", 0)]: true },
    );
    expect(partial.completed).toBe(4);
    expect(partial.percent).toBe(Math.round((4 / 121) * 100));
  });

  it("adds the bleach dosing and soap dispenser checks as independent items", () => {
    const quim = CHECKLIST_GROUPS.find((g) => g.id === "checkQuim");
    const equipos = CHECKLIST_GROUPS.find((g) => g.id === "checkEquiposDiarios");
    const quimIndex = quim?.items.indexOf("Bote de lejía alimentaria: dosifica correctamente la lejía") ?? -1;
    const equiposIndex = equipos?.items.indexOf("Dispensadores de jabón: tren de lavado y central de higiene") ?? -1;

    expect(quimIndex).toBeGreaterThanOrEqual(0);
    expect(equiposIndex).toBeGreaterThanOrEqual(0);
    expect(calculateProgress({}, { [checkItemKey("checkQuim", quimIndex)]: true }).completed).toBe(1);
    expect(calculateProgress({}, { [checkItemKey("checkEquiposDiarios", equiposIndex)]: true }).completed).toBe(1);
  });

  it("counts the seven additional closing cleaning checks independently without shifting previous checks", () => {
    const checks: Record<string, boolean> = {};
    expect(calculateProgress({}, { [checkItemKey("checkCierre", 10)]: true }).completed).toBe(1);
    for (let index = 11; index <= 17; index += 1) {
      checks[checkItemKey("checkCierre", index)] = true;
      expect(calculateProgress({}, checks).completed).toBe(index - 10);
    }
    expect(calculateProgress({}, checks).total).toBe(121);
  });

  it("includes weekly baseboard and oven ceiling checks and monthly kitchen/buffet material review", () => {
    const weekly = CHECKLIST_GROUPS.find((g) => g.id === "checkSemanal");
    const monthly = CHECKLIST_GROUPS.find((g) => g.id === "checkMensual");
    expect(weekly?.items[6]).toBe("Rodapiés del pasillo entrada cocina: limpios");
    expect(weekly?.items[7]).toBe("Techo de los hornos: revisar si necesita pintar");
    expect(monthly?.shift).toBe("tarde");
    expect(monthly?.items).toEqual([
      "Material de trabajo en cocina y bufet: revisar si se necesita (pinzas, cucharones, sartenes, ollas, bandejas, gastros cuadrados y de todos los tamaños)",
    ]);

    const progress = calculateProgress({}, {
      [checkItemKey("checkSemanal", 6)]: true,
      [checkItemKey("checkSemanal", 7)]: true,
      [checkItemKey("checkMensual", 0)]: true,
    });
    expect(progress.completed).toBe(3);
    expect(progress.total).toBe(121);
  });

  it("adds the pool bar, Fisquito and barbecue supervision round to Afternoon without duplicates", () => {
    const tarde = CHECKLIST_GROUPS.find((g) => g.id === "checkTarde");
    expect(tarde?.items[7]).toBe("Ronda de supervisión: Bar Piscina, Fisquito y Barbacoa");
    expect(calculateProgress({}, { [checkItemKey("checkTarde", 7)]: true }).completed).toBe(1);
  });

  it("counts personnel and equipment checks independently without affecting cleaning marks", () => {
    const checks: Record<string, boolean> = { [checkItemKey("checkManana", 0)]: true };
    for (let index = 0; index < 4; index += 1) checks[checkItemKey("checkPersonal", index)] = true;
    for (let index = 0; index < 5; index += 1) checks[checkItemKey("checkEpis", index)] = true;
    expect(calculateProgress({}, checks).completed).toBe(10);
    checks[checkItemKey("checkPersonal", 1)] = false;
    expect(calculateProgress({}, checks).completed).toBe(9);
    expect(checks[checkItemKey("checkManana", 0)]).toBe(true);
    expect(migrateCleaningChecks(checks, 2)).toEqual(checks);
  });

  it("counts staff dining machinery cleaning without shifting existing daily equipment checks", () => {
    const checks = { [checkItemKey("checkEquiposDiarios", 19)]: true };
    expect(calculateProgress({}, checks).completed).toBe(1);
    expect(calculateProgress({}, { ...checks, [checkItemKey("checkEquiposDiarios", 18)]: true }).completed).toBe(2);
    expect(migrateCleaningChecks(checks, 3)).toEqual(checks);
  });

  it("keeps staff dining availability independent in all three shifts", () => {
    const checks = { [checkItemKey("checkComedorPersonal_manana", 0)]: true };
    expect(calculateProgress({}, checks).completed).toBe(1);
    expect(checks).not.toHaveProperty(checkItemKey("checkComedorPersonal_tarde", 0));
    expect(checks).not.toHaveProperty(checkItemKey("checkComedorPersonal_cierre", 0));
    const all = { ...checks, [checkItemKey("checkComedorPersonal_tarde", 0)]: true, [checkItemKey("checkComedorPersonal_cierre", 0)]: true };
    expect(calculateProgress({}, all).completed).toBe(3);
  });

  it("requires both a photo and a corrective action when any temperature is out of range", () => {
    const tempsWithAlert = { t0: "8" };
    expect(validateSignOff({ temps: tempsWithAlert, accion: "Avisado mantenimiento", tieneFoto: false }).ok).toBe(false);
    expect(validateSignOff({ temps: tempsWithAlert, accion: "   ", tieneFoto: true }).ok).toBe(false);
    expect(validateSignOff({ temps: tempsWithAlert, accion: "Movido a Cámara Carnicería", tieneFoto: true }).ok).toBe(true);
    expect(validateSignOff({ temps: { t0: "2" }, accion: "", tieneFoto: false }).ok).toBe(true);
  });

  it("includes signed shift entries and out-of-range temperature readings in the Sanidad report", () => {
    const records: SavedShiftRecord[] = [
      {
        id: "1",
        fecha: "27/11/2026, 08:15:00",
        fechaIso: "2026-11-27T08:15:00",
        turno: "manana",
        quien: "Norman - Mañana",
        accion: "Producto movido a Cámara Carnicería",
        progreso: "38%",
        fueraDeRango: ["Cámara Ensalada (7°C)"],
        tieneFoto: true,
        fotoNombre: "camara-ensalada.jpg",
      },
    ];
    const report = buildSanidadReport(records, { t0: "7", t5: "-20" });
    expect(report).toContain("INFORME APPCC COCINA");
    expect(report).toContain("Norman - Mañana");
    expect(report).toContain("Producto movido a Cámara Carnicería");
    expect(report).toContain("Cámara Ensalada (0 a 4°C): 7°C [FUERA]");
    expect(report).toContain("Congelador General (-30 a -18°C): -20°C [OK]");
  });
});

describe("Jars control: especias, sal, azúcar y otros productos", () => {
  it("adds jar labelling and cleaning to the FIFO, weekly and closing checks", () => {
    const fifo = CHECKLIST_GROUPS.filter((g) => g.id === "checkManana")[0];
    const weekly = CHECKLIST_GROUPS.filter((g) => g.id === "checkSemanal")[0];
    const cierre = CHECKLIST_GROUPS.filter((g) => g.id === "checkCierre")[0];
    expect(fifo?.items).toContain("Botes especias, sal, azúcar y otros: etiquetados con producto y fecha");
    expect(fifo?.items).toContain("Botes limpios por dentro y por fuera - sin restos ni grumos");
    expect(weekly?.items).toContain("Cambio periódico de botes: vaciar, lavar y renovar los deteriorados");
    expect(cierre?.items).toContain("Botes de especias, sal, azúcar y otros: cerrados y en su zona");
  });

  it("warns when the periodic jar change is due or overdue", () => {
    const jars = { lastChange: "2026-11-20", intervalDays: "7" };
    expect(getJarsStatus(jars, "2026-11-26")).toBe("Próximo cambio: 2026-11-27 (en 1 día(s))");
    expect(getJarsStatus(jars, "2026-11-27")).toBe("CAMBIAR BOTES · toca hoy");
    expect(getJarsStatus(jars, "2026-11-29")).toBe("CAMBIAR BOTES · 2 día(s) de retraso");
  });

  it("asks for the last change date and rejects a bad periodicity", () => {
    expect(getJarsStatus(createEmptyJars(), "2026-11-27")).toBe("Pendiente: apunta la fecha del último cambio de botes");
    expect(getJarsStatus({ lastChange: "2026-11-20", intervalDays: "0" }, "2026-11-27")).toBe("Periodicidad no válida: pon días mayor que 0");
    expect(getJarsStatus({ lastChange: "2026-11-20", intervalDays: "abc" }, "2026-11-27")).toBe("Periodicidad no válida: pon días mayor que 0");
    expect(parseIntervalDays("15")).toBe(15);
    expect(parseIntervalDays("7,5")).toBeNull();
    expect(parseIntervalDays("")).toBeNull();
  });

  it("rolls the next jar change over into the following month", () => {
    expect(addDaysToDateKey("2026-11-28", 7)).toBe("2026-12-05");
    expect(addDaysToDateKey("2026-12-30", 3)).toBe("2027-01-02");
  });

  it("keeps jar dates across days and defaults a missing record", () => {
    expect(normalizeJars({ lastChange: "2026-11-20", intervalDays: "15" })).toEqual({ lastChange: "2026-11-20", intervalDays: "15" });
    expect(normalizeJars(undefined)).toEqual({ lastChange: "", intervalDays: "7" });
    expect(normalizeJars({ lastChange: 5 })).toEqual({ lastChange: "", intervalDays: "7" });
  });

  it("prints the jar change record in the Sanidad report", () => {
    const jars = { lastChange: "2026-11-20", intervalDays: "7" };
    const report = buildSanidadReport([], {}, [], "", "2026-11-27", jars);
    expect(report).toContain("BOTES DE ESPECIAS, SAL, AZÚCAR Y OTROS - CAMBIO PERIÓDICO:");
    expect(report).toContain("Último cambio: 2026-11-20 | Periodicidad: cada 7 días | Próximo cambio: 2026-11-27 | CAMBIAR BOTES · toca hoy");

    const signed: SavedShiftRecord = {
      id: "1",
      fecha: "27/11/2026, 08:15:00",
      fechaIso: "2026-11-27T08:15:00",
      turno: "manana",
      quien: "Norman - Mañana",
      accion: "",
      progreso: "50%",
      fueraDeRango: [],
      tieneFoto: false,
      fotoNombre: "",
      jars,
    };
    const historyReport = buildSanidadReport([signed], {});
    expect(historyReport).toContain("Norman - Mañana");
    expect(historyReport).toContain("Próximo cambio: 2026-11-27");
  });
});

describe("Hot buffet furniture, griddle lowers, and 15-day show cooking cleaning", () => {
  it("includes daily hot buffet furniture and griddle lower checks plus fortnightly show cooking check", () => {
    const diarios = CHECKLIST_GROUPS.find((g) => g.id === "checkEquiposDiarios");
    const quincenal = CHECKLIST_GROUPS.find((g) => g.id === "checkQuincenal");
    expect(diarios?.items).toContain("Muebles del bufet caliente: puertas por fuera y por dentro, y estantes");
    expect(diarios?.items).toContain("Parte baja de las planchas: puertas y parte interior");
    expect(diarios?.items).toContain("Bufet del show cooking caliente: hornos de pizza y pan limpios");
    expect(diarios?.items).toContain("Lámparas del bufet caliente: revisar que estén todas operativas");
    expect(quincenal?.items).toContain("Debajo de los fuegos y plancha del bufet del show cooking: limpieza y revisión");
  });

  it("schedules show cooking cleaning every 15 days and alerts when due or overdue", () => {
    expect(getShowCookingCleaningStatus(createEmptyShowCookingCleaning(), "2026-11-27")).toContain("Pendiente");
    const record = { lastCleaning: "2026-11-12", nextCleaning: "" };
    expect(getShowCookingNextCleaning(record)).toBe("2026-11-27");
    expect(getShowCookingCleaningStatus(record, "2026-11-26")).toBe("Próxima limpieza programada: 2026-11-27 (en 1 día(s))");
    expect(getShowCookingCleaningStatus(record, "2026-11-27")).toBe("TOCA LIMPIEZA (CADA 15 DÍAS) · hoy");
    expect(getShowCookingCleaningStatus(record, "2026-11-29")).toBe("TOCA LIMPIEZA (CADA 15 DÍAS) · 2 día(s) de retraso");
    expect(getShowCookingNextCleaning({ lastCleaning: "2026-11-20", nextCleaning: "" })).toBe("2026-12-05");
    expect(getShowCookingNextCleaning({ lastCleaning: "", nextCleaning: "2026-12-03" })).toBe("2026-12-03");
    expect(normalizeShowCookingCleaning({ lastCleaning: "2026-11-12", nextCleaning: "2026-11-27" })).toEqual({
      lastCleaning: "2026-11-12",
      nextCleaning: "2026-11-27",
    });
    expect(normalizeShowCookingCleaning(undefined)).toEqual(createEmptyShowCookingCleaning());
  });

  it("prints the 15-day show cooking schedule in the Sanidad report", () => {
    const schedule = { lastCleaning: "2026-11-12", nextCleaning: "2026-11-27" };
    const report = buildSanidadReport([], {}, [], "20", "2026-11-27", undefined, undefined, schedule);
    expect(report).toContain("PROGRAMACIÓN CADA 15 DÍAS - SHOW COOKING:");
    expect(report).toContain("Última limpieza: 2026-11-12 | Próxima programada: 2026-11-27 | TOCA LIMPIEZA (CADA 15 DÍAS) · hoy");
  });

  it("keeps coffee and juice machines in Morning (before 11:30) and migrates v2 keys safely", () => {
    const morningMachines = CHECKLIST_GROUPS.find((g) => g.id === "checkDesayunoMaquinas");
    const dailyClose = CHECKLIST_GROUPS.find((g) => g.id === "checkEquiposDiarios");
    expect(morningMachines?.shift).toBe("manana");
    expect(morningMachines?.items).toEqual([
      "Máquina de café: limpia y revisada (antes de las 11:30)",
      "Máquina de zumo: limpia y revisada (antes de las 11:30)",
    ]);
    expect(dailyClose?.items.some((item) => /café|zumo/i.test(item))).toBe(false);

    const migrated = migrateCleaningChecks(
      { "checkEquiposDiarios:0": true, "checkEquiposDiarios:1": false, "checkEquiposDiarios:2": true, "checkEquiposDiarios:22": true },
      2,
    );
    expect(migrated["checkDesayunoMaquinas:0"]).toBe(true);
    expect(migrated["checkDesayunoMaquinas:1"]).toBeUndefined();
    expect(migrated["checkEquiposDiarios:0"]).toBe(true);
    expect(migrated["checkEquiposDiarios:20"]).toBe(true);
    expect(migrated["checkEquiposDiarios:22"]).toBeUndefined();
  });
});