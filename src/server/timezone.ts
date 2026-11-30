export interface CanaryNow {
  dateKey: string;
  hours: number;
  minutes: number;
  totalMinutes: number;
}

/**
 * Returns local calendar date (`YYYY-MM-DD`) and time-of-day in `Atlantic/Canary`
 * (or overridden `TZ`) regardless of where the container or DB clock runs.
 */
export function getCanaryNow(
  now: Date = new Date(),
  timeZone: string = process.env["TZ"]?.trim() || "Atlantic/Canary",
): CanaryNow {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  let year = "";
  let month = "";
  let day = "";
  let hour = 0;
  let minute = 0;

  for (const part of formatter.formatToParts(now)) {
    if (part.type === "year") year = part.value;
    else if (part.type === "month") month = part.value;
    else if (part.type === "day") day = part.value;
    else if (part.type === "hour") {
      const parsed = Number.parseInt(part.value, 10);
      hour = Number.isNaN(parsed) ? 0 : parsed === 24 ? 0 : parsed;
    } else if (part.type === "minute") {
      const parsed = Number.parseInt(part.value, 10);
      minute = Number.isNaN(parsed) ? 0 : parsed;
    }
  }

  return {
    dateKey: `${year}-${month}-${day}`,
    hours: hour,
    minutes: minute,
    totalMinutes: hour * 60 + minute,
  };
}
