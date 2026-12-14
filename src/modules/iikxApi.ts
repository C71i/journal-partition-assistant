import { normalizeISSN, validISSN } from "./issn";
import { RawRecord } from "./journalData";

export const IIKX_API_URL = "https://www.iikx.com/api/search/";
export const IIKX_PAGE_URL =
  "https://www.iikx.com/sci/list.html?classid=18&orderby=IF2024&ph=1&jcr21=%E5%BF%83%E7%90%86%E5%AD%A6";

type IikxItem = Record<string, any>;
type IikxResponse = {
  code?: number;
  msg?: string;
  result?: { total?: number; page_size?: number; data?: IikxItem[] };
};
type Transport = "fetch" | "XMLHttpRequest";
type PageResult = { json: IikxResponse; transport: Transport };

const REQUEST_TIMEOUT_MS = 60_000;
const MAX_ATTEMPTS = 2;
const CACHE_FILE = "journalpartition-iikx-cache.json";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function describeError(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/\s+/g, " ").slice(0, 260);
}

function parseResponse(status: number, body: string): IikxResponse {
  if (status < 200 || status >= 300) {
    throw new Error(`HTTP ${status}: ${body.slice(0, 220)}`);
  }
  try {
    return JSON.parse(body) as IikxResponse;
  } catch {
    throw new Error("服务器返回内容不是有效 JSON");
  }
}

/**
 * Do not use Zotero.HTTP here. Some Zotero 10/Firefox combinations route a
 * third-party GET through NetUtil.asyncCopy and can reject it before a HTTP
 * response exists (NS_ERROR_FAILURE). The API explicitly allows CORS, so
 * browser-native transports are both simpler and independently recoverable.
 */
async function requestWithFetch(url: string): Promise<IikxResponse> {
  if (typeof fetch !== "function" || typeof AbortController !== "function") {
    throw new Error("当前 Zotero 运行环境不支持带超时控制的 fetch");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json, text/plain, */*" },
      cache: "no-store",
      credentials: "omit",
      redirect: "follow",
      signal: controller.signal,
    });
    return parseResponse(response.status, await response.text());
  } catch (error) {
    if ((error as { name?: string }).name === "AbortError") {
      throw new Error(`${REQUEST_TIMEOUT_MS / 1000} 秒内没有收到服务器响应`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** A second, separate native path for environments where fetch is disabled. */
function requestWithXHR(url: string): Promise<IikxResponse> {
  return new Promise((resolve, reject) => {
    let xhr: XMLHttpRequest;
    try {
      xhr = new XMLHttpRequest();
      xhr.open("GET", url, true);
      xhr.timeout = REQUEST_TIMEOUT_MS;
      xhr.setRequestHeader("Accept", "application/json, text/plain, */*");
    } catch (error) {
      reject(error);
      return;
    }
    xhr.onload = () => {
      try {
        resolve(parseResponse(xhr.status, xhr.responseText || ""));
      } catch (error) {
        reject(error);
      }
    };
    xhr.onerror = () => reject(new Error("浏览器 XMLHttpRequest 网络错误（无 HTTP 响应）"));
    xhr.ontimeout = () => reject(new Error(`${REQUEST_TIMEOUT_MS / 1000} 秒内没有收到服务器响应`));
    xhr.onabort = () => reject(new Error("请求被取消"));
    try {
      xhr.send();
    } catch (error) {
      reject(error);
    }
  });
}

async function requestJSON(
  url: string,
  page: number,
  onProgress?: (message: string) => void,
): Promise<PageResult> {
  let lastError = "";
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const failures: string[] = [];
    try {
      return { json: await requestWithFetch(url), transport: "fetch" };
    } catch (error) {
      failures.push(`fetch：${describeError(error)}`);
    }
    try {
      return { json: await requestWithXHR(url), transport: "XMLHttpRequest" };
    } catch (error) {
      failures.push(`XMLHttpRequest：${describeError(error)}`);
    }
    lastError = failures.join("；");
    if (attempt < MAX_ATTEMPTS) {
      onProgress?.(
        `第 ${page + 1} 页连接失败，5 秒后以独立网络通道重试（${attempt}/${MAX_ATTEMPTS - 1}）`,
      );
      await sleep(5_000);
    }
  }
  throw new Error(
    `爱科学第 ${page + 1} 页无法建立读取连接。${lastError}。` +
      "这不是 Excel 保存错误；请使用“测试爱科学连接”查看精简诊断，或载入上次缓存的数据。",
  );
}

function text(value: unknown) {
  return String(value ?? "").trim();
}

function record(
  row: number,
  item: IikxItem,
  system: string,
  metricName: string,
  result: string,
  year: number,
): RawRecord | null {
  const issn = normalizeISSN(item.issn);
  const eissn = normalizeISSN(item.eissn);
  if ((!issn && !eissn) || [issn, eissn].some((value) => value && !validISSN(value))) return null;
  const rawFields = JSON.stringify({
    IF2024: item.IF2024,
    if_multi: item.if_multi,
    zky2020: item.zky2020,
    jcr12: item.jcr12,
    category: item.category,
    classname: item.classname,
    jcr21: item.jcr21,
    source: item.source,
  });
  return {
    row,
    journalName: text(item.title),
    englishName: text(item.smalltitle),
    issn,
    eissn,
    system,
    metricName,
    result: text(result),
    impactFactor: text(item.IF2024),
    year,
    source: "爱科学 API",
    verification: "待核验",
    show: true,
    sourceURL: IIKX_PAGE_URL,
    rawFields,
  };
}

export type RemoteLoaded = {
  records: RawRecord[];
  errors: string[];
  fetchedAt: string;
  total: number;
  pages: number;
  transport: string;
};

function responseData(response: IikxResponse) {
  if (response.code !== 200 || !response.result) {
    throw new Error(response.msg || "爱科学接口没有返回可用数据。");
  }
  return response.result;
}

export async function probeIikx(subject = "心理学") {
  const params = new URLSearchParams({
    page: "0",
    classid: "18",
    orderby: "IF2024",
    ph: "1",
    jcr21: subject.trim() || "心理学",
  });
  const page = await requestJSON(`${IIKX_API_URL}?${params.toString()}`, 0);
  const result = responseData(page.json);
  return {
    transport: page.transport,
    total: Number(result.total || 0),
    pageSize: Number(result.page_size || 0),
    firstTitle: text(result.data?.[0]?.title),
  };
}

export async function fetchIikx(
  options: { onProgress?: (message: string) => void; subject?: string } = {},
): Promise<RemoteLoaded> {
  const subject = options.subject?.trim() || "心理学";
  const records: RawRecord[] = [];
  const errors: string[] = [];
  const transports = new Set<Transport>();
  let page = 0;
  let total = 0;
  let pageSize = 15;
  while (page < 100) {
    options.onProgress?.(`正在读取爱科学数据：第 ${page + 1} 页`);
    const params = new URLSearchParams({
      page: String(page),
      classid: "18",
      orderby: "IF2024",
      ph: "1",
      jcr21: subject,
    });
    const pageResult = await requestJSON(
      `${IIKX_API_URL}?${params.toString()}`,
      page,
      options.onProgress,
    );
    transports.add(pageResult.transport);
    const response = responseData(pageResult.json);
    const data = response.data || [];
    total = Number(response.total || total);
    pageSize = Number(response.page_size || pageSize);
    data.forEach((item, index) => {
      const row = page * pageSize + index + 2;
      const mapped = [
        record(row, item, "JCR", "JCR分区", item.zky2020, 2024),
        record(row, item, "中科院", "中科院分区", item.jcr12, 2024),
        record(row, item, "JCR", "影响因子", item.IF2024, 2024),
      ];
      if (!mapped.some(Boolean)) errors.push(`第${row}条缺少有效 ISSN/eISSN：${text(item.title)}`);
      mapped
        .filter((value): value is RawRecord => Boolean(value && value.result))
        .forEach((value) => records.push(value));
    });
    if (!data.length || (page + 1) * pageSize >= total) break;
    await sleep(800);
    page++;
  }
  if (!records.length) throw new Error("接口已响应，但没有生成任何可用的 ISSN/eISSN 指标记录。");
  return {
    records,
    errors,
    fetchedAt: new Date().toISOString(),
    total,
    pages: page + 1,
    transport: [...transports].join(" + "),
  };
}

function cacheFile(): nsIFile {
  const file = Zotero.File.pathToFile(Zotero.DataDirectory.dir);
  file.append(CACHE_FILE);
  return file;
}

function isCachedRemote(value: any): value is RemoteLoaded {
  return Boolean(
    value &&
    Array.isArray(value.records) &&
    value.records.length &&
    typeof value.fetchedAt === "string" &&
    typeof value.total === "number",
  );
}

export async function saveIikxCache(remote: RemoteLoaded) {
  const file = cacheFile();
  await Zotero.File.putContentsAsync(
    file,
    JSON.stringify({ version: 1, savedAt: new Date().toISOString(), remote }),
  );
  return file.path;
}

export async function loadIikxCache(): Promise<RemoteLoaded | null> {
  try {
    const contents = await Zotero.File.getContentsAsync(cacheFile(), "utf-8");
    const parsed = JSON.parse(String(contents));
    return isCachedRemote(parsed.remote) ? parsed.remote : null;
  } catch {
    return null;
  }
}
