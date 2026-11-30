/**
 * Shared strict local calendar `"YYYY-MM-DD"` date-key utilities.
 * Rejects unpadded dates (`"2026-2-5"`), malformed strings, and nonexistent calendar rollovers (`"2026-02-31"`).
 */

export function parseDateKeyStrict(dateKey: string): Date | null {
  const trimmed = String(dateKey).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const parts = trimmed.split("-");
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  const date = new Date(y, m - 1, d);
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== y ||
    date.getMonth() !== m - 1 ||
    date.getDate() !== d
  ) {
    return null;
  }
  return date;
}

export function isValidDateKey(raw: unknown): raw is string {
  return typeof raw === "string" && parseDateKeyStrict(raw) !== null;
}

export function formatDateKeyLocal(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysToDateKeyStrict(dateKey: string, deltaDays: number): string {
  const date = parseDateKeyStrict(dateKey);
  if (!date || !Number.isInteger(deltaDays)) return "";
  date.setDate(date.getDate() + deltaDays);
  return formatDateKeyLocal(date);
}

export function daysBetweenDateKeysStrict(fromKey: string, toKey: string): number {
  const from = parseDateKeyStrict(fromKey);
  const to = parseDateKeyStrict(toKey);
  if (!from || !to) return 0;
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

export function getWeekdayFromDateKeyStrict(dateKey: string): number | null {
  const date = parseDateKeyStrict(dateKey);
  return date ? date.getDay() : null;
}
