import { extractISSNs, normalizeISSN, validISSN } from "./issn";

export type RawRecord = {
  row: number;
  journalName: string;
  englishName: string;
  issn: string;
  eissn: string;
  system: string;
  metricName: string;
  result: string;
  impactFactor: string;
  year: number;
  source: string;
  verification: string;
  show: boolean | undefined;
  sourceURL?: string;
  rawFields?: string;
};
export type JournalRecord = RawRecord & { matchedBy: "ISSN" | "eISSN" | "journalName" };
export type MatchResult = {
  status: "matched" | "unmatched" | "conflict" | "error";
  records: JournalRecord[];
  message?: string;
};

function text(v: unknown) {
  return String(v ?? "").trim();
}
function yesNo(v: unknown): boolean | undefined {
  const s = text(v).toLowerCase();
  if (!s) return undefined;
  return ["是", "yes", "y", "true", "1"].includes(s);
}
function year(v: unknown) {
  const m = text(v).match(/\b(19|20)\d{2}\b/);
  return m ? Number(m[0]) : NaN;
}
const WIDE_METRICS: Array<{ metricName: string; system: string; keys: string[] }> = [
  { metricName: "JCR分区", system: "JCR", keys: ["JCR分区"] },
  { metricName: "中科院分区", system: "中科院", keys: ["中科院分区"] },
  { metricName: "影响因子", system: "JCR", keys: ["影响因子", "IF"] },
  { metricName: "5年影响因子", system: "JCR", keys: ["5年影响因子", "5年IF"] },
  { metricName: "CSCD", system: "CSCD", keys: ["CSCD", "CSCD核心"] },
  { metricName: "中文核心/北大核心", system: "北大核心", keys: ["中文核心/北大核心", "北大核心"] },
  { metricName: "CSSCI", system: "CSSCI", keys: ["CSSCI"] },
  { metricName: "EI", system: "EI", keys: ["EI"] },
  { metricName: "新锐分区", system: "新锐", keys: ["新锐分区"] },
  { metricName: "新锐Top分区", system: "新锐", keys: ["新锐Top分区"] },
];
export function parseRows(rows: Record<string, unknown>[]): {
  records: RawRecord[];
  errors: string[];
} {
  const errors: string[] = [],
    records: RawRecord[] = [];
  rows.forEach((r, i) => {
    const row = i + 2;
    const get = (...keys: string[]) =>
      keys.map((k) => r[k] ?? r[k.toLowerCase()]).find((v) => v !== undefined);
    const issn = normalizeISSN(get("ISSN", "issn"));
    const eissn = normalizeISSN(get("eISSN", "EISSN", "eissn"));
    const metricName = text(get("指标名称", "metricName"));
    const result = text(get("指标结果", "metricResult", "result"));
    const y = year(get("数据年份", "year", "年份"));
    const invalidId = (!issn && !eissn) || [issn, eissn].some((v) => v && !validISSN(v));
    const isWideRow = !metricName && WIDE_METRICS.some((metric) => text(get(...metric.keys)));
    if (invalidId) errors.push(`第${row}行 ISSN/eISSN 格式无效`);
    if (!Number.isFinite(y)) errors.push(`第${row}行数据年份无效`);
    const common = {
      row,
      journalName: text(get("期刊名称", "journalName")),
      englishName: text(get("英文名称", "英文简称", "期刊简称", "englishName")),
      issn,
      eissn,
      impactFactor: text(get("影响因子", "impactFactor")),
      year: y,
      source: text(get("数据来源", "source")),
      verification: text(get("核验状态", "verification")),
      show: yesNo(get("是否显示", "show")),
      sourceURL: text(get("来源网址", "sourceURL")),
      rawFields: text(get("原始字段", "rawFields")),
    };
    if (isWideRow) {
      if (invalidId || !Number.isFinite(y)) return;
      let count = 0;
      for (const metric of WIDE_METRICS) {
        const wideResult = text(get(...metric.keys));
        if (!wideResult) continue;
        records.push({
          ...common,
          system: metric.system,
          metricName: metric.metricName,
          result: wideResult,
        });
        count++;
      }
      if (!count) errors.push(`第${row}行核心宽表中没有可识别的指标结果`);
      return;
    }
    if (!metricName) errors.push(`第${row}行缺少指标名称`);
    if (!result) errors.push(`第${row}行缺少指标结果`);
    if (invalidId || !metricName || !result || !Number.isFinite(y)) return;
    records.push({ ...common, system: text(get("分区体系", "system")), metricName, result });
  });
  return { records, errors };
}

export class JournalIndex {
  private byId = new Map<string, RawRecord[]>();
  private byName = new Map<string, RawRecord[]>();
  constructor(records: RawRecord[]) {
    for (const r of records) {
      for (const id of new Set([r.issn, r.eissn].filter(Boolean))) {
        const list = this.byId.get(id) || [];
        list.push(r);
        this.byId.set(id, list);
      }
      for (const name of new Set(
        [r.journalName, r.englishName].map(normalizeJournalTitle).filter(Boolean),
      )) {
        const list = this.byName.get(name) || [];
        list.push(r);
        this.byName.set(name, list);
      }
    }
  }
  match(issn: unknown, eissn: unknown): MatchResult {
    const ids: Array<[string, "ISSN" | "eISSN"]> = [
      ...extractISSNs(issn).map((value): [string, "ISSN"] => [value, "ISSN"]),
      ...extractISSNs(eissn).map((value): [string, "eISSN"] => [value, "eISSN"]),
    ];
    const chosen = ids.find(([id]) => id && this.byId.has(id));
    if (!chosen)
      return {
        status: "unmatched",
        records: [],
        message: ids.length
          ? `当前数据表未收录 ISSN/eISSN：${ids.map(([id]) => id).join("、")}`
          : "该条目没有有效 ISSN/eISSN；仅有期刊名称不会参与严格匹配",
      };
    return this.resolveRecords(this.byId.get(chosen[0])!, chosen[1]);
  }
  matchByJournalNames(names: string[]): MatchResult {
    const found = new Set<RawRecord>();
    for (const name of names) {
      for (const record of this.byName.get(normalizeJournalTitle(name)) || []) found.add(record);
    }
    if (!found.size) {
      return {
        status: "unmatched",
        records: [],
        message: `当前数据表未收录期刊名称：${names.join(" / ")}`,
      };
    }
    return this.resolveRecords([...found], "journalName");
  }
  private resolveRecords(
    candidates: RawRecord[],
    matchedBy: JournalRecord["matchedBy"],
  ): MatchResult {
    candidates = candidates.filter((r) => r.show !== false);
    if (!candidates.length) {
      return {
        status: "unmatched",
        records: [],
        message: "找到期刊记录，但对应指标均被设置为不显示",
      };
    }
    const groups = new Map<string, RawRecord[]>();
    for (const r of candidates) {
      const key = `${r.system}\u0000${r.metricName}`;
      (groups.get(key) || (groups.set(key, []), groups.get(key)!)).push(r);
    }
    const records: JournalRecord[] = [];
    let conflict = false;
    for (const group of groups.values()) {
      const visible = group.filter((r) => r.show === true);
      const pool = visible.length ? visible : group;
      const maxYear = Math.max(...pool.map((r) => r.year));
      const latest = pool.filter((r) => r.year === maxYear);
      if (new Set(latest.map((r) => r.result)).size > 1) {
        conflict = true;
        continue;
      }
      records.push({ ...latest[0], matchedBy });
    }
    return { status: conflict ? "conflict" : "matched", records };
  }
}

function normalizeJournalTitle(value: unknown) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[\s\u00a0\u200b\u3000]+/g, " ")
    .trim();
}
