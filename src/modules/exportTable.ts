import * as XLSX from "xlsx";
import { currentData } from "./tableFile";
import { normalizeISSN } from "./issn";
import { RawRecord } from "./journalData";
import {
  displaySource,
  itemJournalFields,
  matchReasonLabel,
  resolveItemIndicators,
} from "./itemMatch";
import { displayForRecord, orderedRecords } from "./metricConfig";

const coreHeaders = [
  "期刊名称",
  "期刊简称",
  "ISSN",
  "eISSN",
  "影响因子",
  "JCR分区",
  "中科院分区",
  "大类学科",
  "小类学科",
  "收录/分类",
  "数据年份",
  "数据来源",
  "核验状态",
  "抓取时间",
];
const auditHeaders = [
  "期刊名称",
  "英文名称",
  "ISSN",
  "eISSN",
  "分区体系",
  "指标名称",
  "指标结果",
  "影响因子",
  "数据年份",
  "数据来源",
  "来源网址",
  "原始字段",
  "核验状态",
  "是否显示",
];

function picker(defaultName: string) {
  return new Promise<nsIFile | null>((resolve) => {
    const p = (Components.classes as any)["@mozilla.org/filepicker;1"].createInstance(
      Components.interfaces.nsIFilePicker,
    );
    p.init(Zotero.getMainWindow().browsingContext, "导出期刊分区 Excel", p.modeSave);
    p.defaultString = defaultName;
    p.defaultExtension = "xlsx";
    p.appendFilter("Excel", "*.xlsx");
    p.open({
      done: (result: number) =>
        resolve(result === p.returnOK || result === p.returnReplace ? p.file : null),
    });
  });
}
async function write(
  path: nsIFile,
  rows: Record<string, unknown>[],
  headers: string[],
  sheetName: string,
) {
  const sheet = XLSX.utils.json_to_sheet(rows, { header: headers });
  sheet["!cols"] = headers.map((header) => ({
    wch: Math.max(12, Math.min(36, header.length * 2 + 6)),
  }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, sheetName);
  const output = XLSX.write(book, { bookType: "xlsx", type: "array" }) as ArrayBuffer | Uint8Array;
  const bytes = output instanceof Uint8Array ? output : new Uint8Array(output);
  if (bytes.byteLength < 4) throw new Error("Excel 文件生成结果为空。");
  // Zotero.File.putContentsAsync() writes ArrayBuffer data via NetUtil.asyncCopy
  // on some Zotero 10 builds. IOUtils writes the bytes directly and avoids that
  // stream-copy path entirely.
  await IOUtils.write(path.path, bytes, {
    tmpPath: `${path.path}.journalpartition.tmp`,
    flush: true,
  });
  const info = await IOUtils.stat(path.path);
  if (!info.size) throw new Error("Excel 文件写入后为空。");
  return path.path;
}
function parseRaw(record: RawRecord): Record<string, string> {
  try {
    return JSON.parse(record.rawFields || "{}");
  } catch {
    return {};
  }
}
function firstText(...values: unknown[]) {
  return values.map((v) => String(v ?? "").trim()).find(Boolean) || "";
}
function buildCoreRows(records: RawRecord[], loadedAt: string) {
  const byJournal = new Map<string, Record<string, unknown>>();
  for (const record of records) {
    const key = `${record.issn}\u0000${record.eissn}\u0000${record.journalName}`;
    const row = byJournal.get(key) || {
      期刊名称: record.journalName,
      期刊简称: record.englishName,
      ISSN: record.issn,
      eISSN: record.eissn,
      影响因子: "",
      JCR分区: "",
      中科院分区: "",
      大类学科: "",
      小类学科: "",
      "收录/分类": "",
      数据年份: record.year,
      数据来源: record.source,
      核验状态: record.verification || "待核验",
      抓取时间: loadedAt,
    };
    const fields = parseRaw(record);
    row["大类学科"] = firstText(row["大类学科"], fields.classname);
    row["小类学科"] = firstText(row["小类学科"], fields.jcr21);
    row["收录/分类"] = firstText(row["收录/分类"], fields.source, fields.category);
    row["数据年份"] = Math.max(Number(row["数据年份"]) || 0, record.year);
    if (record.metricName === "影响因子") row["影响因子"] = record.result || record.impactFactor;
    if (record.metricName === "JCR分区") row["JCR分区"] = record.result;
    if (record.metricName === "中科院分区") row["中科院分区"] = record.result;
    byJournal.set(key, row);
  }
  return [...byJournal.values()];
}
export async function exportImportedTable() {
  const data = currentData();
  if (!data) throw new Error("请先加载期刊指标 Excel/CSV 文件或读取爱科学数据。");
  const output = await picker("期刊分区核心数据.xlsx");
  if (!output) return false;
  return write(output, buildCoreRows(data.records, data.loadedAt), coreHeaders, "核心数据");
}
export async function exportFullAuditTable() {
  const data = currentData();
  if (!data) throw new Error("请先加载期刊指标 Excel/CSV 文件或读取爱科学数据。");
  const output = await picker("期刊分区完整核验数据.xlsx");
  if (!output) return false;
  const rows = data.records.map((r) => ({
    期刊名称: r.journalName,
    英文名称: r.englishName,
    ISSN: r.issn,
    eISSN: r.eissn,
    分区体系: r.system,
    指标名称: r.metricName,
    指标结果: r.result,
    影响因子: r.impactFactor,
    数据年份: r.year,
    数据来源: r.source,
    来源网址: r.sourceURL || "",
    原始字段: r.rawFields || "",
    核验状态: r.verification,
    是否显示: r.show === undefined ? "" : r.show ? "是" : "否",
  }));
  return write(output, rows, auditHeaders, "完整核验数据");
}
export async function exportLibraryMatches() {
  const items = (Zotero.Items as any)
    .getAll(Zotero.Libraries.userLibraryID, false)
    .map((id: number) => Zotero.Items.get(id))
    .filter((i: Zotero.Item) => i?.isRegularItem());
  const headers = [
    "Zotero标题",
    "期刊名称",
    "ISSN",
    "eISSN",
    "呈现来源",
    "匹配状态",
    "期刊分区",
    "原始指标",
    "匹配方式",
    "数据年份",
    "数据来源",
    "未匹配原因",
  ];
  const rows = items.map((item: Zotero.Item) => {
    const fields = itemJournalFields(item);
    const result = resolveItemIndicators(item);
    const visible = orderedRecords(result.records);
    return {
      Zotero标题: item.getField("title"),
      期刊名称: fields.publicationTitle,
      ISSN: normalizeISSN(fields.issn),
      eISSN: normalizeISSN(fields.eissn),
      呈现来源:
        result.source === "easyscholar"
          ? "EasyScholar"
          : result.source === "excel"
            ? "数据表"
            : displaySource(),
      匹配状态: matchReasonLabel(result),
      期刊分区: visible.map((r) => displayForRecord(r.metricName, r.result).text).join("；"),
      原始指标: result.records.map((r) => `${r.metricName} ${r.result}`).join("；"),
      匹配方式: result.records[0]?.matchedBy || "",
      数据年份: result.records.map((r) => r.year || "").join("；"),
      数据来源: [...new Set(result.records.map((r) => r.source))].join("；"),
      未匹配原因: result.status === "unmatched" ? result.message || "" : "",
    };
  });
  const output = await picker("Zotero期刊分区匹配结果.xlsx");
  if (!output) return false;
  return write(output, rows, headers, "匹配结果");
}
export async function exportUnmatchedItems() {
  const items = (Zotero.Items as any)
    .getAll(Zotero.Libraries.userLibraryID, false)
    .map((id: number) => Zotero.Items.get(id))
    .filter((i: Zotero.Item) => i?.isRegularItem());
  const headers = ["Zotero标题", "期刊名称", "ISSN", "eISSN", "呈现来源", "原因类别", "未匹配原因"];
  const rows = items
    .map((item: Zotero.Item) => {
      const fields = itemJournalFields(item);
      const result = resolveItemIndicators(item);
      return result.status === "unmatched"
        ? {
            Zotero标题: item.getField("title"),
            期刊名称: fields.publicationTitle,
            ISSN: normalizeISSN(fields.issn),
            eISSN: normalizeISSN(fields.eissn),
            呈现来源: displaySource(),
            原因类别: matchReasonLabel(result),
            未匹配原因: result.message || "未找到对应记录",
          }
        : null;
    })
    .filter(Boolean) as Record<string, unknown>[];
  const output = await picker("Zotero未匹配期刊清单.xlsx");
  if (!output) return false;
  return write(output, rows, headers, "未匹配清单");
}
