import { normalizeISSN, validISSN } from "./issn";
import { RawRecord } from "./journalData";
import { getJournalNameCandidates, normalizeJournalName } from "./journalAliases";

export type JournalIdentifiers = {
  issn: string | null;
  eissn: string | null;
  ambiguousISSN: boolean;
  ambiguousEISSN: boolean;
};

function candidatesFor(records: RawRecord[], titles: string[], field: "issn" | "eissn") {
  const keys = new Set(titles.map(normalizeJournalName));
  const values = new Set<string>();
  if (!keys.size) return values;
  for (const record of records) {
    const names = [record.journalName, record.englishName].map(normalizeJournalName);
    if (!names.some((name) => keys.has(name))) continue;
    const value = normalizeISSN(record[field]);
    if (validISSN(value)) values.add(value);
  }
  return values;
}

export function findJournalIdentifiers(
  records: RawRecord[],
  title: string,
  aliases = getJournalNameCandidates(title),
): JournalIdentifiers {
  const issns = candidatesFor(records, aliases, "issn");
  const eissns = candidatesFor(records, aliases, "eissn");
  return {
    issn: issns.size === 1 ? [...issns][0] : null,
    eissn: eissns.size === 1 ? [...eissns][0] : null,
    ambiguousISSN: issns.size > 1,
    ambiguousEISSN: eissns.size > 1,
  };
}

export function formatISSN(value: string) {
  const normalized = normalizeISSN(value);
  return validISSN(normalized) ? `${normalized.slice(0, 4)}-${normalized.slice(4)}` : "";
}
