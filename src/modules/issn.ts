export function normalizeISSN(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]/g, "");
}
export function validISSN(value: string) {
  return /^[0-9]{7}[0-9X]$/.test(value);
}
/** Zotero may keep print and electronic ISSNs together in its single ISSN field. */
export function extractISSNs(value: unknown): string[] {
  const source = String(value ?? "").toUpperCase();
  const matches = source.match(/\b\d{4}[\s-]?\d{3}[\dX]\b/g) || [];
  const values = matches.length ? matches : source.split(/[;,|/]+/);
  return [...new Set(values.map(normalizeISSN).filter(validISSN))];
}
