import { describe, expect, it } from "vitest";
import type { SavedShiftRecord } from "@/lib/appcc-data";
import { stripHistoryPhotosForLocalCache } from "@/lib/offline-cache";
import { generateTemporaryPassword, hashPassword, verifyPassword } from "@/server/auth";
import { getCanaryNow } from "@/server/timezone";
import { validateUploadPathSegments } from "@/server/uploads";

describe("Standalone VPS server helpers", () => {
  it("hashes and verifies passwords with scrypt and generates valid temporary passwords", async () => {
    const hash = await hashPassword("Cocina2026!");
    expect(hash.startsWith("scrypt:")).toBe(true);
    expect(await verifyPassword("Cocina2026!", hash)).toBe(true);
    expect(await verifyPassword("otra-clave", hash)).toBe(false);

    const temp = generateTemporaryPassword();
    expect(temp).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{2}$/);
  });

  it("validates upload path segments strictly against traversal and invalid extensions", () => {
    const ok = validateUploadPathSegments(
      "123e4567-e89b-12d3-a456-426614174000",
      "2026-11",
      "987e6543-e21b-42d3-a456-426614174000.jpg",
    );
    expect(ok).toEqual({
      safeKitchenId: "123e4567-e89b-12d3-a456-426614174000",
      safeYearMonth: "2026-11",
      safeFilename: "987e6543-e21b-42d3-a456-426614174000.jpg",
      contentType: "image/jpeg",
    });

    expect(
      validateUploadPathSegments("../../../etc", "2026-11", "abc12345.jpg"),
    ).toBeNull();
    expect(
      validateUploadPathSegments("123e4567-e89b-12d3-a456-426614174000", "2026/11", "abc.jpg"),
    ).toBeNull();
    expect(
      validateUploadPathSegments("123e4567-e89b-12d3-a456-426614174000", "2026-11", "evil.svg"),
    ).toBeNull();
  });

  it("computes local date and time in Atlantic/Canary accurately", () => {
    // 2026-07-15T23:30:00Z is 2026-07-16 00:30 WEST (Atlantic/Canary UTC+1 in summer)
    const summer = getCanaryNow(new Date("2026-07-15T23:30:00Z"), "Atlantic/Canary");
    expect(summer.dateKey).toBe("2026-07-16");
    expect(summer.hours).toBe(0);
    expect(summer.minutes).toBe(30);

    // 2026-11-30T12:15:00Z is 2026-11-30 12:15 WET (Atlantic/Canary UTC+0 in winter)
    const winter = getCanaryNow(new Date("2026-11-30T12:15:00Z"), "Atlantic/Canary");
    expect(winter.dateKey).toBe("2026-11-30");
    expect(winter.hours).toBe(12);
    expect(winter.minutes).toBe(15);
  });

  it("strips heavy Base64 data URLs from local cache while preserving /api/uploads/ paths", () => {
    const records: SavedShiftRecord[] = [
      {
        id: "disk-1",
        fecha: "30/11/2026",
        fechaIso: "2026-11-30T10:00:00",
        turno: "manana",
        quien: "Jefe",
        accion: "Revisado",
        progreso: "100%",
        fueraDeRango: [],
        tieneFoto: true,
        fotoNombre: "disk.jpg",
        fotoDataUrl: "/api/uploads/k-1/2026-11/photo.jpg",
      },
      {
        id: "b64-2",
        fecha: "30/11/2026",
        fechaIso: "2026-11-30T14:00:00",
        turno: "tarde",
        quien: "Segundo",
        accion: "Revisado",
        progreso: "100%",
        fueraDeRango: [],
        tieneFoto: true,
        fotoNombre: "b64.jpg",
        fotoDataUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ...",
      },
    ];

    const stripped = stripHistoryPhotosForLocalCache(records);
    expect(stripped[0]?.fotoDataUrl).toBe("/api/uploads/k-1/2026-11/photo.jpg");
    expect(stripped[1]?.fotoDataUrl).toBeUndefined();
    expect(stripped[1]?.fotoNombre).toBe("b64.jpg");
  });
});
