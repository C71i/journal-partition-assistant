import { version } from "../package.json";
import { refreshColumnDisplay, registerColumn, setIndex } from "./modules/itemColumn";
import { currentData, loadTable, reloadData, setLoadedRemote } from "./modules/tableFile";
import { getPref, setPref } from "./utils/prefs";
import { initLocale } from "./utils/locale";
import { createZToolkit } from "./utils/ztoolkit";
import { config } from "../package.json";
import {
  exportFullAuditTable,
  exportImportedTable,
  exportLibraryMatches,
  exportUnmatchedItems,
} from "./modules/exportTable";
import {
  getMetricConfig,
  saveMetricConfig,
  getMetricColorRules,
  saveMetricColorRules,
  normalizeMetricName,
  DEFAULT_METRICS,
  MetricConfig,
} from "./modules/metricConfig";
import {
  fetchIikx,
  IIKX_PAGE_URL,
  loadIikxCache,
  probeIikx,
  saveIikxCache,
} from "./modules/iikxApi";
import { loadEasyScholarCache, queryEasyScholar } from "./modules/easyScholarApi";
import { findJournalIdentifiers, formatISSN } from "./modules/issnAutofill";
import {
  getJournalNameAliases,
  normalizeJournalName,
  saveJournalNameAliases,
  JournalNameAlias,
} from "./modules/journalAliases";
import { logError, testErrorLog } from "./modules/errorLog";
import { displaySource, matchReasonLabel, resolveItemIndicators } from "./modules/itemMatch";

async function chooseErrorLogDirectory(doc?: Document) {
  const picker = (Components.classes as any)["@mozilla.org/filepicker;1"].createInstance(
    Components.interfaces.nsIFilePicker,
  );
  picker.init(Zotero.getMainWindow().browsingContext, "选择错误日志文件夹", picker.modeGetFolder);
  picker.open({
    done: (result: number) => {
      if (result !== picker.returnOK || !picker.file) return;
      const path = picker.file.path;
      setPref("errorLogDirectory", path);
      const input = doc?.getElementById("jp-error-log-directory") as HTMLInputElement | null;
      if (input) input.value = path;
    },
  });
}

function disableErrorLog(doc?: Document) {
  setPref("errorLogDirectory", "");
  const input = doc?.getElementById("jp-error-log-directory") as HTMLInputElement | null;
  if (input) input.value = "";
}

async function testErrorLogDirectory() {
  try {
    const path = await testErrorLog();
    Zotero.getMainWindow().alert(`日志目录可写，测试记录已追加：\n${path}`);
  } catch (error) {
    logError("日志", "测试写入", error);
    Zotero.getMainWindow().alert(
      `日志目录测试失败：\n${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function chooseFile() {
  const picker = (Components.classes as any)["@mozilla.org/filepicker;1"].createInstance(
    Components.interfaces.nsIFilePicker,
  );
  picker.init(Zotero.getMainWindow().browsingContext, "选择期刊指标表", picker.modeOpen);
  picker.appendFilter("Excel / CSV", "*.xlsx;*.xls;*.csv");
  picker.open({
    done: async (result: number) => {
      if (result !== picker.returnOK || !picker.file) return;
      try {
        const data = await loadTable(picker.file.path);
        setIndex(data.index);
        Zotero.getMainWindow().alert(
          `已加载 ${data.count} 条有效记录。${data.errors.length ? `\n数据错误：${data.errors.length} 条` : ""}`,
        );
      } catch (e) {
        logError("本地数据", "选择并加载指标文件", e);
        Zotero.getMainWindow().alert(`加载期刊指标表失败：${String(e)}`);
      }
    },
  });
}
async function doReload() {
  try {
    const data = await reloadData();
    setIndex(data.index);
    Zotero.getMainWindow().alert(`已重新加载 ${data.count} 条有效记录。`);
  } catch (e) {
    logError("本地数据", "重新加载指标文件", e);
    Zotero.getMainWindow().alert(`重新加载失败：${String(e)}`);
  }
}
async function fetchRemote(alsoExport = false) {
  try {
    const remote = await fetchIikx({
      subject: getPref("remoteSubject"),
      onProgress: (message) => Zotero.debug(`Journal Partition: ${message}`),
    });
    const data = setLoadedRemote(remote.records, remote.errors, IIKX_PAGE_URL, remote.fetchedAt);
    setIndex(data.index);
    let cacheMessage = "";
    try {
      cacheMessage = `\n已保存本地缓存：${await saveIikxCache(remote)}`;
    } catch (error) {
      logError("远程数据", "保存爱科学缓存", error);
      Zotero.debug(`Journal Partition: could not save Iikx cache: ${String(error)}`);
      cacheMessage = "\n本次数据已载入，但缓存保存失败。";
    }
    Zotero.getMainWindow().alert(
      `已读取爱科学数据：${remote.total} 条期刊，${remote.pages} 页，生成 ${data.count} 条指标记录。\n网络通道：${remote.transport}${remote.errors.length ? `\n缺少有效 ISSN/eISSN：${remote.errors.length} 条` : ""}${cacheMessage}\n请导出 Excel 草稿并人工核验后再作为正式数据使用。`,
    );
    if (alsoExport) {
      const path = await exportImportedTable();
      if (path) Zotero.getMainWindow().alert(`Excel 草稿已导出：\n${path}`);
    }
  } catch (e) {
    logError("远程数据", "读取爱科学数据", e);
    const message = e instanceof Error ? e.message : String(e);
    const cached = await loadIikxCache();
    if (cached) {
      const data = setLoadedRemote(cached.records, cached.errors, IIKX_PAGE_URL, cached.fetchedAt);
      setIndex(data.index);
      Zotero.getMainWindow().alert(
        `本次在线读取失败，但已自动载入上次成功缓存的数据。\n缓存时间：${cached.fetchedAt}\n缓存内容：${cached.total} 条期刊、${cached.pages} 页、${data.count} 条指标记录。\n\n本次失败原因：\n${message}`,
      );
      return;
    }
    Zotero.getMainWindow().alert(`读取爱科学数据失败（尚未进入文件保存阶段）：\n${message}`);
    return;
  }
  if (alsoExport) {
    try {
      const path = await exportImportedTable();
      if (path) Zotero.getMainWindow().alert(`Excel 草稿已导出：\n${path}`);
    } catch (error) {
      logError("Excel 导出", "导出远程数据草稿", error);
      const message = error instanceof Error ? error.message : String(error);
      Zotero.getMainWindow().alert(
        `爱科学数据已成功读取并缓存，但 Excel 保存失败：\n${message}\n\n` +
          "这不会影响当前已载入的数据。请关闭可能占用同名文件的 Excel，再重新点击“导出核心数据 Excel”。",
      );
    }
  }
}
async function loadRemoteCache() {
  const cached = await loadIikxCache();
  if (!cached) throw new Error("还没有可用的爱科学本地缓存。请先成功读取一次在线数据。");
  const data = setLoadedRemote(cached.records, cached.errors, IIKX_PAGE_URL, cached.fetchedAt);
  setIndex(data.index);
  Zotero.getMainWindow().alert(
    `已载入爱科学本地缓存：${cached.total} 条期刊、${cached.pages} 页、${data.count} 条指标记录。\n缓存时间：${cached.fetchedAt}`,
  );
}
async function querySelectedEasyScholar(force = false) {
  const pane = Zotero.getActiveZoteroPane();
  if (!pane) {
    Zotero.getMainWindow().alert("当前没有可用的 Zotero 文献列表。");
    return;
  }
  const items = pane.getSelectedItems().filter((item) => item.isRegularItem());
  const names = items
    .map((item) => String(item.getField("publicationTitle") || "").trim())
    .filter(Boolean);
  if (!names.length) {
    Zotero.getMainWindow().alert("请先在文献列表中选择至少一篇含期刊名称的文献。");
    return;
  }
  try {
    const result = await queryEasyScholar(
      names,
      (done, total) => Zotero.debug(`EasyScholar：查询进度 ${done}/${total}`),
      force,
    );
    // The query has completed at this point. A display refresh must never turn
    // a successful EasyScholar request into a user-visible query failure.
    refreshColumnDisplay();
    const errors = result.errors.length
      ? `\n失败 ${result.errors.length} 个：\n${result.errors.slice(0, 5).join("\n")}`
      : "";
    Zotero.getMainWindow().alert(
      `EasyScholar 查询完成（期刊分区助手 v${version}）。\n选中文献：${items.length} 篇\n不同期刊：${result.total} 个\n本次请求：${result.queried} 个\n使用缓存：${result.cached} 个${errors}`,
    );
  } catch (error) {
    logError("EasyScholar", force ? "强制查询选中文献" : "查询选中文献", error, {
      selectedCount: items.length,
      journalCount: names.length,
    });
    const message = error instanceof Error ? error.message : String(error);
    Zotero.getMainWindow().alert(`EasyScholar 查询失败（期刊分区助手 v${version}）：\n${message}`);
  }
}
async function autofillSelectedISSN() {
  const data = currentData();
  if (!data) {
    Zotero.getMainWindow().alert(
      "请先加载包含期刊名称与 ISSN/eISSN 的期刊数据表。此操作不会联网。",
    );
    return;
  }
  const pane = Zotero.getActiveZoteroPane();
  const items = (pane?.getSelectedItems() || []).filter((item) => item.isRegularItem());
  if (!items.length) {
    Zotero.getMainWindow().alert("请先选择需要补全 ISSN 的文献条目。");
    return;
  }

  let filledISSN = 0;
  let filledEISSN = 0;
  let unmatched = 0;
  let ambiguous = 0;
  let failed = 0;
  for (const item of items) {
    const title = String(item.getField("publicationTitle") || "").trim();
    if (!title) {
      unmatched++;
      continue;
    }
    const identifiers = findJournalIdentifiers(data.records, title);
    if (identifiers.ambiguousISSN || identifiers.ambiguousEISSN) ambiguous++;
    let changed = false;
    let itemISSN = false;
    let itemEISSN = false;
    try {
      if (!String(item.getField("ISSN") || "").trim() && identifiers.issn) {
        item.setField("ISSN", formatISSN(identifiers.issn));
        itemISSN = true;
        changed = true;
      }
      try {
        if (!String(item.getField("eISSN") || "").trim() && identifiers.eissn) {
          item.setField("eISSN", formatISSN(identifiers.eissn));
          itemEISSN = true;
          changed = true;
        }
      } catch (error) {
        logError("ISSN 补全", "写入 eISSN", error, { itemID: item.id });
        Zotero.debug(
          `Journal Partition: could not set eISSN for item ${item.id}: ${String(error)}`,
        );
      }
      if (!identifiers.issn && !identifiers.eissn) unmatched++;
      if (changed) {
        await item.saveTx();
        if (itemISSN) filledISSN++;
        if (itemEISSN) filledEISSN++;
      }
    } catch (error) {
      logError("ISSN 补全", "保存条目", error, { itemID: item.id });
      failed++;
      Zotero.debug(`Journal Partition: ISSN autofill failed for item ${item.id}: ${String(error)}`);
    }
  }
  refreshColumnDisplay();
  Zotero.getMainWindow().alert(
    `ISSN 补全完成（仅精确匹配当前已载入的数据表，未联网、未覆盖已有值）\n\n选中条目：${items.length}\n补入 ISSN：${filledISSN}\n补入 eISSN：${filledEISSN}\n未匹配：${unmatched}\n存在号码歧义：${ambiguous}\n写入失败：${failed}`,
  );
}
async function testRemoteConnection() {
  try {
    const result = await probeIikx(getPref("remoteSubject"));
    Zotero.getMainWindow().alert(
      `爱科学连接测试成功。\n网络通道：${result.transport}\n该筛选共返回：${result.total} 条期刊，每页 ${result.pageSize} 条。\n首条期刊：${result.firstTitle || "（未提供）"}`,
    );
  } catch (error) {
    logError("远程数据", "测试爱科学连接", error);
    const message = error instanceof Error ? error.message : String(error);
    Zotero.getMainWindow().alert(
      `爱科学连接测试失败：\n${message}\n\n请将此完整提示反馈给开发者；它可区分 fetch、XMLHttpRequest 与网络/代理问题。`,
    );
  }
}
async function showStats() {
  const items = (Zotero.Items as any)
    .getAll(Zotero.Libraries.userLibraryID, false)
    .map((id: number) => Zotero.Items.get(id))
    .filter((i: Zotero.Item) => i?.isRegularItem());
  let matched = 0,
    unmatched = 0,
    conflict = 0;
  const reasons = new Map<string, number>();
  let fromApi = 0,
    fromTable = 0;
  for (const item of items) {
    const result = resolveItemIndicators(item);
    if (result.status === "unmatched") {
      unmatched++;
      const label = matchReasonLabel(result);
      reasons.set(label, (reasons.get(label) || 0) + 1);
    } else {
      matched++;
      if (result.status === "conflict") conflict++;
      if (result.source === "easyscholar") fromApi++;
      if (result.source === "excel") fromTable++;
    }
  }
  const sourceLabel = {
    excel: "Excel/CSV 数据",
    easyscholar: "EasyScholar 缓存",
    hybrid: "混合模式",
  }[displaySource()];
  Zotero.getMainWindow().alert(
    `期刊分区匹配统计（${sourceLabel}）\n\n已匹配：${matched}（API ${fromApi}，表格 ${fromTable}）\n未匹配：${unmatched}\n${[...reasons].map(([reason, count]) => `${reason}：${count}`).join("\n")}\n数据冲突：${conflict}\n当前库文献：${items.length}`,
  );
}
const XHTML_NS = "http://www.w3.org/1999/xhtml";
function addJournalNameAliasRow(doc: Document, name = "", alias = "") {
  const body = doc.getElementById("jp-journal-name-aliases");
  if (!body) return;
  const row = doc.createElementNS(XHTML_NS, "tr");
  row.setAttribute("data-jp-journal-alias-row", "true");
  for (const [value, placeholder] of [
    [name, "与数据源名称相同的一种刊名"],
    [alias, "同一期刊的另一种刊名"],
  ]) {
    const cell = doc.createElementNS(XHTML_NS, "td");
    const input = doc.createElementNS(XHTML_NS, "input") as HTMLInputElement;
    input.type = "text";
    input.value = value;
    input.placeholder = placeholder;
    input.style.cssText = "width: 300px";
    cell.append(input);
    row.append(cell);
  }
  const actionCell = doc.createElementNS(XHTML_NS, "td");
  const remove = doc.createElementNS(XHTML_NS, "button") as HTMLButtonElement;
  remove.type = "button";
  remove.textContent = "− 删除";
  remove.addEventListener("click", () => row.remove());
  actionCell.append(remove);
  row.append(actionCell);
  body.append(row);
}
function addJournalNameAlias(doc: Document) {
  addJournalNameAliasRow(doc);
}
function addDisplayAliasRow(doc: Document, metricName = "", label = "") {
  const body = doc.getElementById("jp-alias-rules");
  if (!body) return;
  const row = doc.createElementNS(XHTML_NS, "tr");
  row.setAttribute("data-jp-alias-row", "true");
  const nameCell = doc.createElementNS(XHTML_NS, "td");
  const labelCell = doc.createElementNS(XHTML_NS, "td");
  const actionCell = doc.createElementNS(XHTML_NS, "td");
  const nameInput = doc.createElementNS(XHTML_NS, "input") as HTMLInputElement;
  const labelInput = doc.createElementNS(XHTML_NS, "input") as HTMLInputElement;
  nameInput.type = "text";
  nameInput.value = metricName;
  nameInput.placeholder = "完整指标名或完整标签";
  nameInput.style.cssText = "width: 300px";
  labelInput.type = "text";
  labelInput.value = label;
  labelInput.placeholder = "显示缩写";
  labelInput.style.cssText = "width: 160px";
  const remove = doc.createElementNS(XHTML_NS, "button") as HTMLButtonElement;
  remove.type = "button";
  remove.textContent = "− 删除";
  remove.addEventListener("click", () => row.remove());
  nameCell.append(nameInput);
  labelCell.append(labelInput);
  actionCell.append(remove);
  row.append(nameCell, labelCell, actionCell);
  body.append(row);
}
function addMetricColorRow(
  doc: Document,
  metricName = "",
  background = "#E5E7EB",
  color = "#374151",
) {
  const body = doc.getElementById("jp-color-rules");
  if (!body) return;
  const row = doc.createElementNS(XHTML_NS, "tr");
  row.setAttribute("data-jp-color-row", "true");
  const addInput = (placeholder: string, value: string, width: string) => {
    const cell = doc.createElementNS(XHTML_NS, "td");
    const input = doc.createElementNS(XHTML_NS, "input") as HTMLInputElement;
    input.type = "text";
    input.value = value;
    input.placeholder = placeholder;
    input.style.cssText = `width:${width}`;
    cell.append(input);
    row.append(cell);
  };
  addInput("完整指标名、标签名或缩写", metricName, "300px");
  addInput("背景色 #RRGGBB", background, "140px");
  addInput("文字色 #RRGGBB", color, "140px");
  const actionCell = doc.createElementNS(XHTML_NS, "td");
  const remove = doc.createElementNS(XHTML_NS, "button") as HTMLButtonElement;
  remove.type = "button";
  remove.textContent = "− 删除";
  remove.addEventListener("click", () => row.remove());
  actionCell.append(remove);
  row.append(actionCell);
  body.append(row);
}
function addMetricColorRule(doc: Document) {
  addMetricColorRow(doc);
}
function initDisplaySettings(doc: Document) {
  const logDirectory = doc.getElementById("jp-error-log-directory") as HTMLInputElement | null;
  if (logDirectory) logDirectory.value = String(getPref("errorLogDirectory") || "");
  const sourceSelect = doc.getElementById("jp-display-data-source") as HTMLSelectElement | null;
  if (sourceSelect) sourceSelect.value = getPref("displayDataSource") || "excel";
  const journalAliases = doc.getElementById("jp-journal-name-aliases");
  if (journalAliases) {
    journalAliases.replaceChildren();
    const rules = getJournalNameAliases();
    if (rules.length) {
      for (const rule of rules) addJournalNameAliasRow(doc, rule.name, rule.alias);
    } else addJournalNameAliasRow(doc);
  }
  const body = doc.getElementById("jp-alias-rules");
  if (!body) return;
  body.replaceChildren();
  const config = getMetricConfig();
  const custom = Object.entries(config).filter(([name]) => !DEFAULT_METRICS.includes(name));
  if (custom.length) {
    for (const [name, setting] of custom) addDisplayAliasRow(doc, name, setting.label);
  } else addDisplayAliasRow(doc);
  const colors = doc.getElementById("jp-color-rules");
  if (colors) {
    colors.replaceChildren();
    const rules = getMetricColorRules();
    if (rules.length) {
      for (const rule of rules)
        addMetricColorRow(doc, rule.metricName, rule.background, rule.color);
    } else addMetricColorRow(doc);
  }
}
function setDisplayDataSource(value: string) {
  const source = value === "easyscholar" || value === "hybrid" ? value : "excel";
  setPref("displayDataSource", source);
  refreshColumnDisplay();
}
function saveDisplaySettings(doc: Document) {
  const config: MetricConfig = getMetricConfig();
  for (const metric of DEFAULT_METRICS) {
    const enabled = doc.getElementById(`jp-enabled-${metric}`) as any;
    const label = doc.getElementById(`jp-label-${metric}`) as any;
    const bg = doc.getElementById(`jp-bg-${metric}`) as any;
    const fg = doc.getElementById(`jp-fg-${metric}`) as any;
    const order = doc.getElementById(`jp-order-${metric}`) as any;
    if (!config[metric])
      config[metric] = {
        enabled: true,
        label: metric,
        background: "#E5E7EB",
        color: "#374151",
        order: 99,
      };
    if (enabled) config[metric].enabled = Boolean(enabled.checked);
    if (label?.value) config[metric].label = label.value.trim();
    if (bg?.value) config[metric].background = bg.value;
    if (fg?.value) config[metric].color = fg.value;
    if (order?.value) config[metric].order = Number(order.value) || 99;
  }
  for (const name of Object.keys(config)) if (!DEFAULT_METRICS.includes(name)) delete config[name];
  const customNames = new Set<string>();
  const rows = Array.from(doc.querySelectorAll("[data-jp-alias-row]")) as HTMLElement[];
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex];
    const inputs = row.querySelectorAll("input");
    const metric = String((inputs[0] as HTMLInputElement | undefined)?.value || "").trim();
    const label = String((inputs[1] as HTMLInputElement | undefined)?.value || "").trim();
    if (!metric && !label) continue;
    if (!metric || !label) {
      Zotero.getMainWindow().alert(
        `自定义缩写第 ${rowIndex + 1} 行需要同时填写完整名称和显示缩写。`,
      );
      return;
    }
    const normalized = normalizeMetricName(metric);
    if (customNames.has(normalized)) {
      Zotero.getMainWindow().alert(`自定义缩写中“${metric}”重复，请保留一条规则。`);
      return;
    }
    customNames.add(normalized);
    config[metric] = {
      ...(config[metric] || {
        enabled: true,
        label: metric,
        background: "#E5E7EB",
        color: "#374151",
        order: 99,
      }),
      label,
    };
  }
  const journalAliases: JournalNameAlias[] = [];
  const journalAliasNames = new Set<string>();
  const journalAliasRows = Array.from(
    doc.querySelectorAll("[data-jp-journal-alias-row]"),
  ) as HTMLElement[];
  for (let rowIndex = 0; rowIndex < journalAliasRows.length; rowIndex++) {
    const inputs = journalAliasRows[rowIndex].querySelectorAll("input");
    const name = String(inputs[0]?.value || "").trim();
    const alias = String(inputs[1]?.value || "").trim();
    if (!name && !alias) continue;
    if (!name || !alias) {
      Zotero.getMainWindow().alert(`刊名别名第 ${rowIndex + 1} 行请填写两种刊名。`);
      return;
    }
    const normalizedName = normalizeJournalName(name);
    const normalizedAlias = normalizeJournalName(alias);
    if (normalizedName === normalizedAlias) {
      Zotero.getMainWindow().alert(`刊名别名第 ${rowIndex + 1} 行的两种名称相同，无需添加。`);
      return;
    }
    const pairKey = [normalizedName, normalizedAlias].sort().join("\u0000");
    if (journalAliasNames.has(pairKey)) {
      Zotero.getMainWindow().alert(`刊名别名第 ${rowIndex + 1} 行重复，请删除重复项。`);
      return;
    }
    journalAliasNames.add(pairKey);
    journalAliases.push({ name, alias });
  }
  const colorRules = [];
  const colorNames = new Set<string>();
  const colorRows = Array.from(doc.querySelectorAll("[data-jp-color-row]")) as HTMLElement[];
  for (let rowIndex = 0; rowIndex < colorRows.length; rowIndex++) {
    const inputs = colorRows[rowIndex].querySelectorAll("input");
    const metricName = String(inputs[0]?.value || "").trim();
    const background = String(inputs[1]?.value || "")
      .trim()
      .toUpperCase();
    const color = String(inputs[2]?.value || "")
      .trim()
      .toUpperCase();
    if (!metricName && !background && !color) continue;
    if (!metricName || !/^#[0-9A-F]{6}$/.test(background) || !/^#[0-9A-F]{6}$/.test(color)) {
      Zotero.getMainWindow().alert(
        `自定义配色第 ${rowIndex + 1} 行请填写匹配名称，以及格式为 #RRGGBB 的背景色和文字色。`,
      );
      return;
    }
    const normalized = normalizeMetricName(metricName);
    if (colorNames.has(normalized)) {
      Zotero.getMainWindow().alert(`自定义配色中“${metricName}”重复，请保留一条规则。`);
      return;
    }
    colorNames.add(normalized);
    colorRules.push({ metricName, background, color });
  }
  saveMetricConfig(config);
  saveMetricColorRules(colorRules);
  saveJournalNameAliases(journalAliases);
  refreshColumnDisplay();
  initDisplaySettings(doc);
  Zotero.getMainWindow().alert("期刊分区显示设置已保存。");
}
async function onStartup() {
  await Promise.all([Zotero.initializationPromise, Zotero.unlockPromise, Zotero.uiReadyPromise]);
  (addon.data as any).actions = {
    chooseFile,
    reloadLocal: doReload,
    fetchRemote: () => fetchRemote(false),
    fetchRemoteAndExport: () => fetchRemote(true),
    loadRemoteCache,
    queryEasyScholarSelected: () => querySelectedEasyScholar(false),
    refreshEasyScholarSelected: () => querySelectedEasyScholar(true),
    testRemoteConnection,
    exportCurrent: () => runExport(exportImportedTable),
    exportFullAudit: () => runExport(exportFullAuditTable),
    exportUnmatched: () => runExport(exportUnmatchedItems),
    showStats,
    initDisplaySettings,
    chooseErrorLogDirectory,
    disableErrorLog,
    testErrorLogDirectory,
    setDisplayDataSource,
    addDisplayAliasRow,
    addJournalNameAlias,
    addMetricColorRule,
    saveDisplaySettings,
  };
  Zotero.PreferencePanes.register({
    pluginID: config.addonID,
    src: rootURI + "content/preferences.xhtml",
    scripts: [rootURI + "content/preferences.js"],
    label: config.addonName,
    image: `chrome://${config.addonRef}/content/icons/favicon.png`,
  });
  try {
    initLocale();
    addon.data.ztoolkit = createZToolkit();
    await loadEasyScholarCache();
    try {
      await registerColumn();
    } catch (e) {
      logError("Zotero 列", "注册期刊分区列", e);
      Zotero.debug(`Journal Partition: custom column registration failed: ${String(e)}`);
    }
    const path = getPref("dataFilePath");
    if (path) {
      try {
        const data = await loadTable(path);
        setIndex(data.index);
      } catch (e) {
        logError("本地数据", "启动时恢复已保存的数据文件", e);
        Zotero.debug(`Journal Partition: saved data file unavailable: ${String(e)}`);
      }
    }
    await Promise.all(Zotero.getMainWindows().map(onMainWindowLoad));
  } catch (e) {
    logError("插件启动", "初始化插件界面", e);
    Zotero.debug(`Journal Partition: startup UI setup failed: ${String(e)}`);
  }
  addon.data.initialized = true;
}
function onMainWindowLoad(_win: _ZoteroTypes.MainWindow) {
  const win = _win as unknown as Window;
  if (!(onMainWindowLoad as any)._errorListeners)
    (onMainWindowLoad as any)._errorListeners = new WeakSet<Window>();
  const registeredWindows = (onMainWindowLoad as any)._errorListeners as WeakSet<Window>;
  if (!registeredWindows.has(win)) {
    registeredWindows.add(win);
    win.addEventListener("error", (event) => {
      const errorEvent = event as ErrorEvent;
      logError("Zotero 窗口", "未捕获异常", errorEvent.error || errorEvent.message, {
        file: errorEvent.filename ? String(errorEvent.filename).split(/[\\/]/).pop() : "",
        line: errorEvent.lineno,
        column: errorEvent.colno,
      });
    });
    win.addEventListener("unhandledrejection", (event) => {
      logError("Zotero 窗口", "未处理 Promise 拒绝", (event as PromiseRejectionEvent).reason);
    });
  }
  ztoolkit.Menu.register("item", {
    tag: "menuitem",
    id: "journalpartition-choose",
    label: `选择期刊指标表（v${version}）`,
    commandListener: chooseFile,
  });
  ztoolkit.Menu.register("item", {
    tag: "menuitem",
    id: "journalpartition-reload",
    label: "重新加载期刊指标表",
    commandListener: doReload,
  });
  ztoolkit.Menu.register("item", {
    tag: "menuitem",
    id: "journalpartition-easyscholar-query",
    label: "查询选中文献期刊指标（EasyScholar）",
    commandListener: () => querySelectedEasyScholar(false),
  });
  ztoolkit.Menu.register("item", {
    tag: "menuitem",
    id: "journalpartition-easyscholar-refresh",
    label: "强制更新选中文献期刊指标（EasyScholar）",
    commandListener: () => querySelectedEasyScholar(true),
  });
  ztoolkit.Menu.register("item", {
    tag: "menuitem",
    id: "journalpartition-fill-issn",
    label: "按本地期刊表补全选中条目的 ISSN/eISSN",
    commandListener: autofillSelectedISSN,
  });
  ztoolkit.Menu.register("item", {
    tag: "menuitem",
    id: "journalpartition-fetch-iikx",
    label: "从爱科学读取心理学期刊数据",
    commandListener: fetchRemote,
  });
  ztoolkit.Menu.register("item", {
    tag: "menuitem",
    id: "journalpartition-test-iikx",
    label: "测试爱科学数据连接",
    commandListener: testRemoteConnection,
  });
  ztoolkit.Menu.register("item", {
    tag: "menuitem",
    id: "journalpartition-load-iikx-cache",
    label: "载入爱科学上次缓存数据",
    commandListener: loadRemoteCache,
  });
  ztoolkit.Menu.register("item", {
    tag: "menuitem",
    id: "journalpartition-export-data",
    label: "导出期刊核心数据 Excel",
    commandListener: () => runExport(exportImportedTable),
  });
  ztoolkit.Menu.register("item", {
    tag: "menuitem",
    id: "journalpartition-export-audit",
    label: "导出完整核验版 Excel",
    commandListener: () => runExport(exportFullAuditTable),
  });
  ztoolkit.Menu.register("item", {
    tag: "menuitem",
    id: "journalpartition-export-matches",
    label: "导出当前库期刊分区结果 Excel",
    commandListener: () => runExport(exportLibraryMatches),
  });
  ztoolkit.Menu.register("item", {
    tag: "menuitem",
    id: "journalpartition-export-unmatched",
    label: "导出未匹配文献清单 Excel",
    commandListener: () => runExport(exportUnmatchedItems),
  });
  ztoolkit.Menu.register("item", {
    tag: "menuitem",
    id: "journalpartition-stats",
    label: "查看期刊分区匹配统计",
    commandListener: showStats,
  });
}
async function runExport(action: () => Promise<string | false>) {
  try {
    const path = await action();
    if (path) Zotero.getMainWindow().alert(`Excel 已导出：\n${path}`);
  } catch (e) {
    logError("Excel 导出", "导出工作簿", e);
    const message = e instanceof Error ? e.message : String(e);
    Zotero.getMainWindow().alert(`Excel 保存失败：\n${message}`);
  }
}
function onShutdown() {
  ztoolkit.unregisterAll();
  addon.data.alive = false;
  delete (Zotero as any)[addon.data.config.addonInstance];
}
export default { onStartup, onShutdown, onMainWindowLoad };
