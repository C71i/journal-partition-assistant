import { getPref } from "../utils/prefs";

const LOG_FILE_NAME = "journal-partition-assistant-errors.jsonl";
const MAX_BYTES = 512 * 1024;
const KEEP_BYTES = 400 * 1024;
let writeQueue: Promise<void> = Promise.resolve();

function safeText(value: unknown, maxLength = 2400): string {
  let text =
    value instanceof Error
      ? `${value.name}: ${value.message}\n${value.stack || ""}`
      : String(value ?? "Unknown error");
  text = text
    .replace(
      /(authorization|api[-_ ]?key|secret|token|password)(\s*[=:]\s*)[^\s,;]+/gi,
      "$1$2[REDACTED]",
    )
    .replace(/https?:\/\/[^\s"']+/gi, (url) => {
      try {
        const parsed = new URL(url);
        parsed.search = "";
        parsed.username = "";
        parsed.password = "";
        return parsed.toString();
      } catch {
        return "[URL]";
      }
    });
  return text.slice(0, maxLength);
}

function logPath(): string | undefined {
  const directory = String(getPref("errorLogDirectory") || "").trim();
  if (!directory) return undefined;
  return `${directory.replace(/[\\/]+$/, "")}\\${LOG_FILE_NAME}`;
}

async function appendLine(entry: Record<string, unknown>): Promise<void> {
  const path = logPath();
  if (!path) return;
  const file = Zotero.File.pathToFile(path);
  const line = `${JSON.stringify(entry)}\n`;
  try {
    let previous = "";
    if (file.exists()) {
      const contents = await Zotero.File.getContentsAsync(file, "utf-8", MAX_BYTES + 1);
      previous = typeof contents === "string" ? contents : "";
    }
    let next = previous + line;
    if (new TextEncoder().encode(next).byteLength > MAX_BYTES) {
      const lines = next.split("\n").filter(Boolean);
      const kept: string[] = [];
      let bytes = 0;
      for (let i = lines.length - 1; i >= 0; i--) {
        const size = new TextEncoder().encode(`${lines[i]}\n`).byteLength;
        if (bytes + size > KEEP_BYTES) break;
        kept.unshift(lines[i]);
        bytes += size;
      }
      next = `${kept.join("\n")}\n`;
    }
    await Zotero.File.putContentsAsync(file, next, "utf-8");
  } catch (error) {
    Zotero.debug(`Journal Partition: error log write failed: ${safeText(error, 300)}`);
  }
}

export function logError(
  component: string,
  operation: string,
  error: unknown,
  context: Record<string, unknown> = {},
): void {
  const entry = {
    timestamp: new Date().toISOString(),
    level: "error",
    component: safeText(component, 80),
    operation: safeText(operation, 120),
    message: safeText(error),
    context: Object.fromEntries(
      Object.entries(context)
        .slice(0, 12)
        .map(([key, value]) => [key, safeText(value, 200)]),
    ),
  };
  writeQueue = writeQueue.then(
    () => appendLine(entry),
    () => appendLine(entry),
  );
}

export async function testErrorLog(): Promise<string> {
  const path = logPath();
  if (!path) throw new Error("请先选择错误日志文件夹。");
  const directory = String(getPref("errorLogDirectory") || "").trim();
  await Zotero.File.createDirectoryIfMissingAsync(directory);
  await writeQueue;
  await appendLine({
    timestamp: new Date().toISOString(),
    level: "info",
    component: "设置",
    operation: "日志写入测试",
    message: "日志目录可写；此测试记录可安全删除。",
    context: {},
  });
  const file = Zotero.File.pathToFile(path);
  if (!file.exists()) throw new Error("日志文件未能创建。");
  return path;
}
