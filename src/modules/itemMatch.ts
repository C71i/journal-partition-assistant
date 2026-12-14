import { JournalIndex, JournalRecord, MatchResult, RawRecord } from "./journalData";
import { localTableData } from "./tableFile";
import { getEasyScholarRecords } from "./easyScholarApi";
import { getJournalNameCandidates } from "./journalAliases";
import { getPref } from "../utils/prefs";

export type DisplaySource = "excel" | "easyscholar" | "hybrid";
export type MatchReason =
  | "matched"
  | "conflict"
  | "missing-journal"
  | "api-not-queried"
  | "table-not-loaded"
  | "both-unavailable"
  | "missing-issn"
  | "issn-not-found"
  | "journal-not-found"
  | "hidden";
export type IndicatorMatch = MatchResult & {
  source: "excel" | "easyscholar" | null;
  reason: MatchReason;
};
export type JournalFields = { publicationTitle: string; issn: unknown; eissn: unknown };

export function displaySource(): DisplaySource {
  const pref = getPref("displayDataSource");
  return pref === "easyscholar" || pref === "hybrid" ? pref : "excel";
}

function unmatched(
  reason: MatchReason,
  message: string,
  source: IndicatorMatch["source"],
): IndicatorMatch {
  return { status: "unmatched", records: [], reason, message, source };
}

export function resolveJournalFields(
  fields: JournalFields,
  source: DisplaySource,
  tableIndex: JournalIndex | null,
  apiRecords: RawRecord[] | undefined,
  nameCandidates: string[],
): IndicatorMatch {
  const title = fields.publicationTitle.trim();
  if ((source === "easyscholar" || source === "hybrid") && title && apiRecords?.length) {
    return {
      status: "matched",
      records: apiRecords.map((record): JournalRecord => ({ ...record, matchedBy: "journalName" })),
      source: "easyscholar",
      reason: "matched",
    };
  }
  if (source === "easyscholar") {
    return title
      ? unmatched("api-not-queried", "尚无 EasyScholar 可用指标；请查询或更新该期刊", "easyscholar")
      : unmatched("missing-journal", "条目缺少期刊名称，无法查询 EasyScholar", "easyscholar");
  }
  if (!tableIndex) {
    return source === "hybrid"
      ? unmatched(
          "both-unavailable",
          "EasyScholar 暂无可用指标，且尚未加载 Excel/CSV 数据文件",
          null,
        )
      : unmatched("table-not-loaded", "尚未加载 Excel/CSV 数据文件", null);
  }

  const byId = tableIndex.match(fields.issn, fields.eissn);
  const result =
    byId.status === "unmatched" && title ? tableIndex.matchByJournalNames(nameCandidates) : byId;
  if (result.status === "unmatched") {
    const message = result.message || byId.message || "未找到对应记录";
    const reason = message.includes("均被设置为不显示")
      ? "hidden"
      : title
        ? "journal-not-found"
        : byId.message?.includes("没有有效 ISSN")
          ? "missing-issn"
          : "issn-not-found";
    return unmatched(reason, message, "excel");
  }
  return {
    ...result,
    source: "excel",
    reason: result.status === "conflict" ? "conflict" : "matched",
  };
}

export function itemJournalFields(item: Zotero.Item): JournalFields {
  const field = (name: string) => {
    try {
      return item.getField(name);
    } catch {
      return "";
    }
  };
  return {
    publicationTitle: String(field("publicationTitle") || ""),
    issn: field("ISSN"),
    eissn: field("eISSN"),
  };
}

export function resolveItemIndicators(
  item: Zotero.Item,
  tableIndex: JournalIndex | null = localTableData()?.index || null,
): IndicatorMatch {
  const fields = itemJournalFields(item);
  const source = displaySource();
  return resolveJournalFields(
    fields,
    source,
    tableIndex,
    source === "excel" ? undefined : getEasyScholarRecords(fields.publicationTitle),
    fields.publicationTitle ? getJournalNameCandidates(fields.publicationTitle) : [],
  );
}

export function matchReasonLabel(result: IndicatorMatch): string {
  const labels: Record<MatchReason, string> = {
    matched: "已匹配",
    conflict: "数据冲突",
    "missing-journal": "缺少期刊名称",
    "api-not-queried": "API 未查询或无指标",
    "table-not-loaded": "未加载 Excel",
    "both-unavailable": "API/Excel 无数据",
    "missing-issn": "缺少 ISSN",
    "issn-not-found": "ISSN 未收录",
    "journal-not-found": "刊名未收录",
    hidden: "指标已隐藏",
  };
  return labels[result.reason];
}
