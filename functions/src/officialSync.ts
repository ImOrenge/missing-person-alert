type Previous = {source?: string; status?: string; foundReason?: string; contentFingerprint?: string};

export function officialUpdateKind(previous: Previous | undefined, fingerprint: string, complete: boolean) {
  if (complete && previous?.source === "api" && previous.status === "found" &&
      previous.foundReason === "official_source_removed") return "restore";
  return !previous || previous.contentFingerprint !== fingerprint ? "update" : "unchanged";
}

// Never construct a public document key from the person's name or age.
// Missing, malformed or duplicate keys make the source insufficient for delisting.
export function uniqueOfficialRows(rows: any[]) {
  const valid = new Map<string, any>();
  for (const row of rows) {
    const raw = row?.msspsnIdntfccd;
    if (typeof raw !== "string" && !(Number.isSafeInteger(raw) && raw > 0)) continue;
    const id = String(raw).trim();
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(id) || id === "0" || /^__.*__$/.test(id)) continue;
    if (!valid.has(id)) valid.set(id, {...row, msspsnIdntfccd: id});
  }
  return {rows: Array.from(valid.values()), complete: rows.length > 0 && valid.size === rows.length};
}
