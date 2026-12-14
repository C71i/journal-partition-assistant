import * as XLSX from "xlsx";

function decodeCsv(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Many Chinese journal tables are saved by Excel as legacy GBK/GB18030 CSV.
    return new TextDecoder("gb18030", { fatal: true }).decode(bytes);
  }
}

export function parseTableBytes(path: string, bytes: Uint8Array): Record<string, unknown>[] {
  if (!/\.(xlsx|xls|csv)$/i.test(path)) {
    throw new Error("请选择 .xlsx、.xls 或 .csv 格式的期刊指标表。");
  }
  let workbook: XLSX.WorkBook;
  try {
    workbook = /\.csv$/i.test(path)
      ? XLSX.read(decodeCsv(bytes), { type: "string" })
      : XLSX.read(bytes, { type: "array", cellDates: false });
  } catch (error) {
    throw new Error(`表格解析失败，请确认文件未损坏或加密：${String(error)}`);
  }
  const name = workbook.SheetNames[0];
  const sheet = name ? workbook.Sheets[name] : undefined;
  if (!sheet) throw new Error("表格没有可读取的第一张工作表。");
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
    raw: false,
    blankrows: false,
  });
  return rows.map((row) =>
    Object.fromEntries(Object.entries(row).map(([key, value]) => [key.trim(), value])),
  );
}
