import { JournalIndex } from "./journalData";
import { getPref } from "../utils/prefs";
import { displayForRecord, orderedRecords } from "./metricConfig";
import { matchReasonLabel, resolveItemIndicators } from "./itemMatch";

export const COLUMN_KEY = "journalpartition-indicators";
let registration: string | undefined;

/**
 * Ask Zotero 10 to recreate custom-column data for open item trees.
 *
 * `ItemTreeManager.refresh()` is not a Zotero public API (and does not exist
 * in Zotero 10). Keeping this small wrapper prevents UI refresh failures from
 * being reported as a failed data import or failed EasyScholar request.
 */
export function refreshColumnDisplay() {
  try {
    Zotero.ItemTreeManager.refreshColumns();
  } catch (error) {
    Zotero.debug(`Journal Partition: could not refresh custom columns: ${String(error)}`);
  }
}

export function setIndex(_value: JournalIndex | null) {
  refreshColumnDisplay();
}
export async function registerColumn() {
  if (registration) return;
  registration =
    (await Zotero.ItemTreeManager.registerColumn({
      dataKey: COLUMN_KEY,
      label: "期刊分区",
      pluginID: addon.data.config.addonID,
      // Explicit static sizing keeps Zotero's header and virtualized row grids
      // on the same column track. The user can still resize this column.
      // Zotero's built-in item-tree columns use a numeric string (without `px`).
      width: "320",
      flex: 0,
      staticWidth: true,
      minWidth: 200,
      zoteroPersist: ["width"],
      dataProvider: (item: Zotero.Item) => {
        if (!item.isRegularItem()) return "";
        const result = resolveItemIndicators(item);
        if (result.status === "unmatched" && !getPref("showUnmatched")) return "";
        return JSON.stringify({
          ...result,
          conflict: getPref("showConflict"),
        });
      },
      renderCell: (
        _index: number,
        data: string,
        column: { className: string },
        _first: boolean,
        doc: Document,
      ) => {
        const box = doc.createElement("div");
        // VirtualizedTable uses these classes to place the cell on the same
        // grid track as its header. Without them, row cells don't share the
        // header's column sizing and the whole row can become misaligned.
        box.className = `cell ${column.className}`;
        box.style.cssText =
          "display:flex;gap:5px;align-items:center;width:100%;min-width:0;max-width:100%;box-sizing:border-box;white-space:nowrap;overflow:hidden;height:100%;";
        try {
          const value = JSON.parse(data || "{}");
          if (value.status === "unmatched") {
            const message = String(value.message || "");
            const label = matchReasonLabel(value);
            box.append(tag(doc, label, "#e5e7eb", "#4b5563", message));
          } else {
            for (const record of orderedRecords(value.records || [])) {
              const { setting, text } = displayForRecord(record.metricName, record.result);
              box.append(tag(doc, text, setting.background, setting.color, detail(record)));
            }
            if (value.status === "conflict" && value.conflict)
              box.append(
                tag(doc, "数据冲突", "#fca5a5", "#7f1d1d", "同年同指标存在不同结果，请查看数据源"),
              );
          }
        } catch {
          box.textContent = data;
        }
        return box;
      },
    })) || undefined;
}
export function clearColumn() {
  registration = undefined;
}
function tag(doc: Document, text: string, background: string, color: string, title?: string) {
  const el = doc.createElement("span");
  el.textContent = text;
  el.title = title || text;
  // A label must be allowed to shrink inside its table cell. Without these
  // flex constraints, a row with several long labels can force the body grid
  // wider than the header grid and make all columns appear misaligned.
  el.style.cssText = `display:block;flex:0 1 auto;min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;padding:2px 7px;border-radius:5px;background:${background};color:${color};font-size:12px;line-height:1.35;white-space:nowrap;`;
  return el;
}
function detail(r: any) {
  return `指标：${r.metricName}\n结果：${r.result}${r.year ? `\n数据年份：${r.year}` : ""}\n数据来源：${r.source || "未注明"}\n核验状态：${r.verification || "未注明"}${r.issn || r.eissn ? `\nISSN：${r.issn || r.eissn}` : ""}`;
}
