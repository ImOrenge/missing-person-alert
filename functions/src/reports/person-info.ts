export interface ReportPersonInfo {
  name?: string;
  age?: number;
  gender?: "male" | "female" | "unknown";
  missingDate?: string;
  clothing?: string;
  characteristics?: string;
}

// Shared allowlist for submission, moderation and public projection.
export const parseReportPersonInfo = (value: unknown): ReportPersonInfo | null => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  if (Object.keys(source).some((key) => !["name", "age", "gender", "missingDate", "clothing", "characteristics"].includes(key))) return null;
  const result: ReportPersonInfo = {};
  for (const [key, max] of [["name", 80], ["clothing", 300], ["characteristics", 500]] as const) {
    const text = source[key];
    if (text === undefined) continue;
    if (typeof text !== "string" || text.length > max) return null;
    const cleaned = text.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
    if (cleaned) result[key] = cleaned;
  }
  if (source.age !== undefined) {
    if (typeof source.age !== "number" || !Number.isInteger(source.age) || source.age < 0 || source.age > 120) return null;
    result.age = source.age;
  }
  if (source.gender !== undefined) {
    if (typeof source.gender !== "string" || !["male", "female", "unknown"].includes(source.gender)) return null;
    result.gender = source.gender as ReportPersonInfo["gender"];
  }
  if (source.missingDate !== undefined) {
    const date = source.missingDate;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const millis = Date.parse(`${date}T00:00:00+09:00`);
    if (!Number.isFinite(millis) || millis > Date.now() || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) return null;
    result.missingDate = date;
  }
  return result;
};
