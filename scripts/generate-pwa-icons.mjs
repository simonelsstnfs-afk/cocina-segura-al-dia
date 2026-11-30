import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { deflateSync } from "node:zlib";

function buildCrcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = buildCrcTable();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = (CRC_TABLE[(c ^ bytes[i]) & 0xff] ?? 0) ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBytes, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = wx * vx + wy * vy;
  if (c1 <= 0) return Math.hypot(px - ax, py - ay);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - bx, py - by);
  const b = c1 / c2;
  return Math.hypot(px - (ax + b * vx), py - (ay + b * vy));
}

function blendPixel(buf, idx, r, g, b, alpha) {
  if (alpha <= 0) return;
  const a = Math.min(1, Math.max(0, alpha));
  buf[idx] = Math.round(buf[idx] * (1 - a) + r * a);
  buf[idx + 1] = Math.round(buf[idx + 1] * (1 - a) + g * a);
  buf[idx + 2] = Math.round(buf[idx + 2] * (1 - a) + b * a);
  buf[idx + 3] = 255;
}

function renderIcon(size, { maskable = false, squareCorners = false } = {}) {
  const rgba = Buffer.alloc(size * size * 4);
  const pad = maskable ? size * 0.14 : 0;
  const radius = squareCorners ? 0 : size * 0.22;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4;
      const nx = x / size;
      const ny = y / size;

      // Vibrant mint-emerald gradient background (#10b981 -> #059669)
      const bgR = Math.round(16 - ny * 11);
      const bgG = Math.round(185 - ny * 35);
      const bgB = Math.round(129 - ny * 24);

      let bgAlpha = 1;
      if (radius > 0 && !maskable) {
        const cx = Math.min(Math.max(x, radius), size - 1 - radius);
        const cy = Math.min(Math.max(y, radius), size - 1 - radius);
        const cornerDist = Math.hypot(x - cx, y - cy) - radius;
        if (cornerDist > 0.7) bgAlpha = 0;
        else if (cornerDist > -0.7) bgAlpha = 0.5 - cornerDist / 1.4;
      }

      if (bgAlpha <= 0) {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
        continue;
      }

      rgba[idx] = bgR;
      rgba[idx + 1] = bgG;
      rgba[idx + 2] = bgB;
      rgba[idx + 3] = Math.round(bgAlpha * 255);

      const innerSize = size - pad * 2;
      const lx = (x - pad) / innerSize;
      const ly = (y - pad) / innerSize;

      // Subtle inner ring
      const ringDist = Math.abs(Math.hypot(lx - 0.5, ly - 0.5) - 0.34);
      const ringStroke = 0.022;
      if (ringDist < ringStroke) {
        const aa = Math.min(1, (ringStroke - ringDist) * innerSize * 0.65);
        blendPixel(rgba, idx, 214, 240, 229, aa * 0.32);
      }

      // Crisp white APPCC checkmark emblem
      const d1 = distToSegment(lx, ly, 0.31, 0.52, 0.44, 0.65);
      const d2 = distToSegment(lx, ly, 0.44, 0.65, 0.70, 0.36);
      const checkDist = Math.min(d1, d2);
      const checkRadius = 0.052;
      if (checkDist < checkRadius + 1.5 / innerSize) {
        const aa = Math.min(1, (checkRadius - checkDist) * innerSize * 0.8 + 0.5);
        blendPixel(rgba, idx, 255, 255, 255, aa);
      }

      // Warm amber badge dot in upper-right corner (safe inside maskable zone)
      const dotDist = Math.hypot(lx - 0.74, ly - 0.27);
      const dotRadius = 0.068;
      if (dotDist < dotRadius + 1.5 / innerSize) {
        const aa = Math.min(1, (dotRadius - dotDist) * innerSize * 0.8 + 0.5);
        blendPixel(rgba, idx, 245, 179, 66, aa);
      }
    }
  }

  return encodePng(size, size, rgba);
}

const outDir = resolve(process.cwd(), "public", "icons");
mkdirSync(outDir, { recursive: true });

writeFileSync(resolve(outDir, "icon-192.png"), renderIcon(192));
writeFileSync(resolve(outDir, "icon-512.png"), renderIcon(512));
writeFileSync(resolve(outDir, "icon-maskable-512.png"), renderIcon(512, { maskable: true }));
writeFileSync(resolve(outDir, "apple-touch-icon.png"), renderIcon(180, { squareCorners: true }));

console.log("[generate-pwa-icons] Iconos PWA generados en public/icons/");
