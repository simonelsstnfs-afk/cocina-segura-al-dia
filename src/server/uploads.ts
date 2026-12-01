import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const UUID_OR_HEX_RE = /^[a-f0-9-]{8,64}$/i;
const YEAR_MONTH_RE = /^\d{4}-\d{2}$/;
const FILENAME_RE = /^[a-f0-9-]+\.(jpg|jpeg|png|webp)$/i;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function getUploadsDir(): string {
  return process.env["UPLOADS_DIR"]?.trim() || path.resolve(process.cwd(), "uploads");
}

export function validateUploadPathSegments(
  kitchenId: string,
  yearMonth: string,
  filename: string,
): { safeKitchenId: string; safeYearMonth: string; safeFilename: string; contentType: string } | null {
  if (!UUID_OR_HEX_RE.test(kitchenId)) return null;
  if (!YEAR_MONTH_RE.test(yearMonth)) return null;
  if (!FILENAME_RE.test(filename)) return null;
  if (kitchenId.includes("..") || yearMonth.includes("..") || filename.includes("..")) {
    return null;
  }
  const ext = path.extname(filename).slice(1).toLowerCase();
  const contentType = EXT_TO_MIME[ext];
  if (!contentType) return null;
  return {
    safeKitchenId: kitchenId,
    safeYearMonth: yearMonth,
    safeFilename: filename.toLowerCase(),
    contentType,
  };
}

export function hasValidImageSignature(buffer: Buffer, mimeType: string): boolean {
  const normalized = mimeType.toLowerCase() === "image/jpg" ? "image/jpeg" : mimeType.toLowerCase();
  if (normalized === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (normalized === "image/png") {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (normalized === "image/webp") {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

export function parseDataUrlImage(dataUrl: string): { buffer: Buffer; mimeType: string; ext: string } | null {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl.trim());
  if (!match || !match[1] || !match[2]) return null;
  const mimeType = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const ext = MIME_TO_EXT[mimeType];
  if (!ext) return null;
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_UPLOAD_BYTES) return null;
  if (!hasValidImageSignature(buffer, mimeType)) return null;
  return { buffer, mimeType, ext };
}

export async function saveIncidentImage(
  kitchenId: string,
  input: string | Buffer,
  originalName = "incidencia.jpg",
  explicitMime = "image/jpeg",
): Promise<{ url: string; fileName: string; sizeBytes: number }> {
  if (!UUID_OR_HEX_RE.test(kitchenId)) {
    throw new Error("Identificador de cocina no válido.");
  }

  let buffer: Buffer;
  let ext: string;

  if (typeof input === "string") {
    const parsed = parseDataUrlImage(input);
    if (!parsed) {
      throw new Error("Formato de imagen inválido o superior a 5 MB (solo JPG, PNG o WebP).");
    }
    buffer = parsed.buffer;
    ext = parsed.ext;
  } else {
    const normalizedMime = explicitMime.toLowerCase() === "image/jpg" ? "image/jpeg" : explicitMime.toLowerCase();
    const mappedExt = MIME_TO_EXT[normalizedMime];
    if (!mappedExt) {
      throw new Error("Tipo de imagen no compatible. Usa JPG, PNG o WebP.");
    }
    if (input.byteLength === 0 || input.byteLength > MAX_UPLOAD_BYTES) {
      throw new Error("La imagen está vacía o supera el límite de 5 MB.");
    }
    if (!hasValidImageSignature(input, normalizedMime)) {
      throw new Error("La firma binaria del archivo no corresponde con una imagen JPG, PNG o WebP válida.");
    }
    buffer = input;
    ext = mappedExt;
  }

  const now = new Date();
  const yearMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const storedName = `${crypto.randomUUID()}.${ext}`;
  const targetDir = path.join(getUploadsDir(), kitchenId, yearMonth);
  await fs.mkdir(targetDir, { recursive: true });
  const targetPath = path.join(targetDir, storedName);
  await fs.writeFile(targetPath, buffer);

  return {
    url: `/api/uploads/${kitchenId}/${yearMonth}/${storedName}`,
    fileName: originalName.trim() || storedName,
    sizeBytes: buffer.byteLength,
  };
}

export async function readIncidentImage(
  kitchenId: string,
  yearMonth: string,
  filename: string,
): Promise<{ buffer: Buffer; contentType: string } | null> {
  const valid = validateUploadPathSegments(kitchenId, yearMonth, filename);
  if (!valid) return null;
  const uploadsRoot = path.resolve(getUploadsDir());
  const filePath = path.resolve(
    uploadsRoot,
    valid.safeKitchenId,
    valid.safeYearMonth,
    valid.safeFilename,
  );
  if (!filePath.startsWith(uploadsRoot + path.sep)) return null;
  try {
    const buffer = await fs.readFile(filePath);
    return { buffer, contentType: valid.contentType };
  } catch {
    return null;
  }
}
