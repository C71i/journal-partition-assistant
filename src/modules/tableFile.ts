import { parseRows, RawRecord, JournalIndex } from "./journalData";
import { parseTableBytes } from "./tableParser";
import { getPref, setPref } from "../utils/prefs";

export type LoadedData = {
  path: string;
  loadedAt: string;
  records: RawRecord[];
  errors: string[];
  index: JournalIndex;
  count: number;
};

let loaded: LoadedData | null = null;
let localLoaded: LoadedData | null = null;

export async function loadTable(path: string): Promise<LoadedData> {
  const contents = await Zotero.File.getBinaryContentsAsync(Zotero.File.pathToFile(path));
  const bytes =
    typeof contents === "string"
      ? Uint8Array.from(contents, (char) => char.charCodeAt(0) & 255)
      : (contents as Uint8Array);
  const parsed = parseRows(parseTableBytes(path, bytes));
  if (!parsed.records.length) {
    throw new Error(
      `没有读到有效期刊指标记录。请检查第一张工作表的列名、ISSN/eISSN 和数据年份。${parsed.errors.length ? `\n前几条错误：${parsed.errors.slice(0, 3).join("；")}` : ""}`,
    );
  }
  const next: LoadedData = {
    path,
    loadedAt: new Date().toISOString(),
    records: parsed.records,
    errors: parsed.errors,
    index: new JournalIndex(parsed.records),
    count: parsed.records.length,
  };
  loaded = next;
  localLoaded = next;
  setPref("dataFilePath", path);
  setPref("lastLoadedAt", next.loadedAt);
  return next;
}

export function currentData() {
  return loaded;
}

export function localTableData() {
  return localLoaded;
}

export async function reloadData() {
  const path = getPref("dataFilePath");
  if (!path) throw new Error("请先选择期刊指标 Excel/CSV 文件。");
  return loadTable(path);
}

export function setLoadedRemote(
  records: RawRecord[],
  errors: string[],
  sourceURL: string,
  loadedAt: string,
): LoadedData {
  loaded = {
    path: sourceURL,
    loadedAt,
    records,
    errors,
    index: new JournalIndex(records),
    count: records.length,
  };
  setPref("remoteSourceURL", sourceURL);
  setPref("lastRemoteLoadedAt", loadedAt);
  return loaded;
}
