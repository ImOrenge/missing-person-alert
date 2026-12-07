export const validDay = (value: unknown): boolean =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

// Date-only agency values are already Korean calendar dates. Never let
// JavaScript silently roll an invalid day into the following month.
export function missingInstant(value: unknown): Date | null {
  if (typeof value === "string") {
    if (validDay(value)) return new Date(value);
    if (!validDay(value.slice(0, 10)) || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
    value = new Date(/(?:Z|[+-]\d\d:?\d\d)$/i.test(value) ? value : value + "+09:00");
  } else if (value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function") {
    value = value.toDate();
  }
  return value instanceof Date && Number.isFinite(value.getTime()) ? value : null;
}

export function missingDay(value: unknown): string | null {
  const date = missingInstant(value);
  if (!date) return null;
  const local = new Date(date.getTime() + 9 * 3600000);
  return Number.isFinite(local.getTime()) ? local.toISOString().slice(0, 10) : null;
}

export function yearsSince(date: string, today: string) {
  const year = Number(today.slice(0, 4));
  const anniversary =
    date.endsWith("-02-29") && new Date(year + "-02-29").getUTCMonth() !== 1 ? "02-28" : date.slice(5);
  return year - Number(date.slice(0, 4)) - (today.slice(5) < anniversary ? 1 : 0);
}
