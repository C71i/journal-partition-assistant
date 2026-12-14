import { getPref, setPref } from "../utils/prefs";

export type JournalNameAlias = { name: string; alias: string };

export function normalizeJournalName(value: unknown) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[\s\u00a0\u200b\u3000]+/g, " ")
    .trim();
}

export function getJournalNameAliases(): JournalNameAlias[] {
  try {
    const value = JSON.parse(getPref("journalNameAliases") || "[]");
    return Array.isArray(value)
      ? value.filter(
          (rule) => rule && typeof rule.name === "string" && typeof rule.alias === "string",
        )
      : [];
  } catch {
    return [];
  }
}

export function saveJournalNameAliases(rules: JournalNameAlias[]) {
  setPref("journalNameAliases", JSON.stringify(rules));
}

export function getJournalNameCandidates(
  title: string,
  rules: JournalNameAlias[] = getJournalNameAliases(),
) {
  const start = normalizeJournalName(title);
  if (!start) return [];
  const names = new Map<string, string>([[start, title.trim()]]);
  const graph = new Map<string, Set<string>>();
  for (const rule of rules) {
    const left = normalizeJournalName(rule.name);
    const right = normalizeJournalName(rule.alias);
    if (!left || !right || left === right) continue;
    names.set(left, rule.name.trim());
    names.set(right, rule.alias.trim());
    (graph.get(left) || (graph.set(left, new Set()), graph.get(left)!)).add(right);
    (graph.get(right) || (graph.set(right, new Set()), graph.get(right)!)).add(left);
  }
  const visited = new Set<string>([start]);
  const queue = [start];
  while (queue.length) {
    const current = queue.shift()!;
    for (const next of graph.get(current) || []) {
      if (visited.has(next)) continue;
      visited.add(next);
      queue.push(next);
    }
  }
  return [...visited].map((key) => names.get(key) || key);
}
