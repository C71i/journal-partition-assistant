import { RawRecord } from "./journalData";
import { getPref } from "../utils/prefs";
import { getJournalNameCandidates } from "./journalAliases";

const API_URL = "https://www.easyscholar.cc/open/getPublicationRank";
const CACHE_FILE = "journalpartition-easyscholar-cache.json";
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const REQUEST_INTERVAL_MS = 650;
const REQUEST_TIMEOUT_MS = 30_000;

type EasyScholarResponse = {
  code?: number;
  msg?: string;
  data?: { officialRank?: { all?: Record<string, unknown> } };
};
type CacheEntry = { fetchedAt: string; records: RawRecord[] };
type CacheFile = { version: 1; journals: Record<string, CacheEntry> };

let cache: CacheFile = { version: 1, journals: {} };
let lastRequestAt = 0;
let requestQueue = Promise.resolve();
const inFlight = new Map<string, Promise<RawRecord[]>>();

const FIELDS: Array<[string, string, string]> = [
  ["sciif", "影响因子", "JCR"],
  ["sciif5", "5年影响因子", "JCR"],
  ["sci", "SCI分区", "JCR"],
  ["ssci", "SSCI分区", "SSCI"],
  ["sciBase", "中科院基础版", "中科院"],
  ["sciUp", "中科院升级版", "中科院"],
  ["sciUpSmall", "中科院小类分区", "中科院"],
  ["sciUpTop", "中科院Top", "中科院"],
  ["pku", "中文核心/北大核心", "北大核心"],
  ["cssci", "CSSCI", "CSSCI"],
  ["cscd", "CSCD", "CSCD"],
];

function normalizeName(name: string) {
  return name
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[\s\u3000]+/g, " ")
    .trim();
}

function displayValue(value: unknown): string {
  if (value == null) return "";
  if (Array.isArray(value)) return value.map(displayValue).filter(Boolean).join(" / ");
  if (typeof value === "object")
    return Object.values(value).map(displayValue).filter(Boolean).join(" / ");
  return String(value).trim();
}

function cachedEntry(name: string) {
  const entry = cache.journals[normalizeName(name)];
  if (!entry) return undefined;
  const fetchedAt = Date.parse(entry.fetchedAt);
  return Number.isFinite(fetchedAt) && Date.now() - fetchedAt < CACHE_TTL_MS ? entry : undefined;
}

export function getEasyScholarRecords(name: string): RawRecord[] | undefined {
  for (const candidate of getJournalNameCandidates(name)) {
    const records = cachedEntry(candidate)?.records;
    if (records?.length) return records;
  }
  return undefined;
}

function cacheFile() {
  const file = Zotero.File.pathToFile(Zotero.DataDirectory.dir);
  file.append(CACHE_FILE);
  return file;
}

export async function loadEasyScholarCache() {
  try {
    const text = await Zotero.File.getContentsAsync(cacheFile(), "utf-8");
    const value = JSON.parse(String(text)) as CacheFile;
    if (value?.version === 1 && value.journals && typeof value.journals === "object") {
      cache = value;
    }
  } catch {
    cache = { version: 1, journals: {} };
  }
}

async function saveCache() {
  await Zotero.File.putContentsAsync(cacheFile(), JSON.stringify(cache));
}

function timeoutFetch(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url, true);
    xhr.timeout = REQUEST_TIMEOUT_MS;
    xhr.setRequestHeader("Accept", "application/json");
    xhr.onload = () => {
      const responseText = xhr.responseText || "";
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(`HTTP ${xhr.status}: ${responseText.slice(0, 180)}`));
      } else resolve(responseText);
    };
    xhr.onerror = () => reject(new Error("网络连接失败（无 HTTP 响应）"));
    xhr.ontimeout = () => reject(new Error("请求超时（30 秒）"));
    xhr.onabort = () => reject(new Error("请求被取消"));
    xhr.send();
  });
}

async function fetchJSON(url: string): Promise<EasyScholarResponse> {
  // EasyScholar always uses XMLHttpRequest. Unlike the privileged plugin
  // scope's fetch implementation, XHR is available in every supported
  // Zotero 10 build and supplies its own timeout without AbortController.
  const body = await timeoutFetch(url);
  try {
    return JSON.parse(body) as EasyScholarResponse;
  } catch {
    throw new Error("EasyScholar 返回内容不是有效 JSON");
  }
}

function recordsFromResponse(name: string, response: EasyScholarResponse): RawRecord[] {
  if (response.code !== 200 || response.msg !== "SUCCESS") {
    const reason = response.msg || `接口状态码 ${response.code ?? "未知"}`;
    throw new Error(`EasyScholar 查询失败：${reason}`);
  }
  const all = response.data?.officialRank?.all || {};
  const fetchedAt = new Date().toISOString();
  return FIELDS.flatMap(([field, metricName, system], row) => {
    const result = displayValue(all[field]);
    if (!result) return [];
    return [
      {
        row,
        journalName: name,
        englishName: "",
        issn: "",
        eissn: "",
        system,
        metricName,
        result,
        impactFactor: field === "sciif" ? result : "",
        year: 0,
        source: "EasyScholar API",
        verification: "在线查询",
        show: true,
        sourceURL: API_URL,
        rawFields: JSON.stringify({ field, fetchedAt }),
      },
    ];
  });
}

async function requestOne(name: string): Promise<RawRecord[]> {
  const key = getPref("easyScholarApiKey").trim();
  if (!key) throw new Error("请先在插件设置中填写 EasyScholar API Key");
  const url = new URL(API_URL);
  url.searchParams.set("secretKey", key);
  url.searchParams.set("publicationName", name);
  const response = await fetchJSON(url.toString());
  const records = recordsFromResponse(name, response);
  cache.journals[normalizeName(name)] = { fetchedAt: new Date().toISOString(), records };
  return records;
}

function scheduledRequest(name: string): Promise<RawRecord[]> {
  const key = normalizeName(name);
  const existing = inFlight.get(key);
  if (existing) return existing;
  const task = requestQueue.then(async () => {
    const wait = Math.max(0, lastRequestAt + REQUEST_INTERVAL_MS - Date.now());
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    lastRequestAt = Date.now();
    return requestOne(name);
  });
  requestQueue = task.then(
    () => undefined,
    () => undefined,
  );
  inFlight.set(key, task);
  task.then(
    () => inFlight.delete(key),
    () => inFlight.delete(key),
  );
  return task;
}

export async function queryEasyScholar(
  names: string[],
  onProgress?: (done: number, total: number) => void,
  force = false,
) {
  const unique = [
    ...new Map(names.map((name) => [normalizeName(name), name.trim()])).values(),
  ].filter(Boolean);
  if (unique.some((name) => force || !cachedEntry(name)) && !getPref("easyScholarApiKey").trim()) {
    throw new Error("请先在插件设置中填写 EasyScholar API Key");
  }
  const errors: string[] = [];
  let queried = 0;
  let cached = 0;
  for (const name of unique) {
    if (!force && getJournalNameCandidates(name).some((candidate) => cachedEntry(candidate))) {
      cached++;
    } else {
      try {
        await scheduledRequest(name);
        queried++;
      } catch (error) {
        errors.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    onProgress?.(cached + queried + errors.length, unique.length);
  }
  if (queried) await saveCache();
  return { total: unique.length, queried, cached, errors };
}
