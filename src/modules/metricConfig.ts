import { getPref, setPref } from "../utils/prefs";

export type MetricSetting = { enabled: boolean; label: string; background: string; color: string; order: number };
export type MetricConfig = Record<string, MetricSetting>;
export type MetricColorRule = { metricName: string; background: string; color: string };

const defaults: MetricConfig = {
  "JCR分区": { enabled: true, label: "JCR", background: "#70B77E", color: "#FFFFFF", order: 1 },
  "中科院分区": { enabled: true, label: "中科院", background: "#F59E0B", color: "#FFFFFF", order: 2 },
  "影响因子": { enabled: true, label: "IF", background: "#DDEEDB", color: "#397A3B", order: 3 },
  "CSCD": { enabled: true, label: "CSCD", background: "#C58BCB", color: "#FFFFFF", order: 4 },
  "中文核心/北大核心": { enabled: true, label: "北大核心", background: "#FFD9A0", color: "#7A4B00", order: 5 },
};

export function getMetricConfig(): MetricConfig {
  let saved: Partial<MetricConfig> = {};
  try { saved = JSON.parse(getPref("metricConfig") || "{}"); } catch { /* use defaults */ }
  const result: MetricConfig = {};
  for (const [name, setting] of Object.entries(defaults)) result[name] = { ...setting, ...(saved[name] || {}) };
  for (const [name, setting] of Object.entries(saved)) if (!result[name]) result[name] = { enabled: true, label: name, background: "#E5E7EB", color: "#374151", order: 99, ...setting };
  return result;
}
export function saveMetricConfig(config: MetricConfig) { setPref("metricConfig", JSON.stringify(config)); }
export function getMetricColorRules(): MetricColorRule[] {
  try {
    const value = JSON.parse(getPref("metricColorRules") || "[]");
    return Array.isArray(value) ? value.filter((rule) => rule && typeof rule.metricName === "string") : [];
  } catch {
    return [];
  }
}
export function saveMetricColorRules(rules: MetricColorRule[]) {
  setPref("metricColorRules", JSON.stringify(rules));
}
export function orderedRecords<T extends { metricName: string; result: string }>(records: T[]) {
  return records
    .filter(r => settingFor(r.metricName).enabled !== false)
    .sort((a, b) => settingFor(a.metricName).order - settingFor(b.metricName).order);
}
export function normalizeMetricName(value: string) {
  return value
    .normalize("NFKC")
    .replace(/[\s\u00a0\u200b\u3000]+/g, "")
    .replace(/[。.!！?？；;，,:：、]+$/g, "")
    .toLocaleLowerCase();
}
export function settingFor(metricName: string) {
  const config = getMetricConfig();
  const normalizedName = normalizeMetricName(metricName);
  // Resolve built-in metrics by either their canonical name or their current
  // label before consulting custom alias entries. For example, "北大核心"
  // must keep the palette of "中文核心/北大核心" even if it is also an alias key.
  const defaultName = DEFAULT_METRICS.find((name) => {
    return (
      normalizeMetricName(name) === normalizedName ||
      normalizeMetricName(config[name]?.label || "") === normalizedName
    );
  });
  if (defaultName) return config[defaultName];

  if (config[metricName]) return config[metricName];
  // Data sources may differ in full-width characters or invisible/extra spaces.
  const configuredName = Object.keys(config).find((name) => normalizeMetricName(name) === normalizedName);
  return config[configuredName || ""] || { enabled: true, label: metricName, background: "#E5E7EB", color: "#374151", order: 99 };
}
export function displayForRecord(metricName: string, result: string) {
  const config = getMetricConfig();
  const base = settingFor(metricName);
  const normalizedMetric = normalizeMetricName(metricName);
  const normalizedResult = normalizeMetricName(result);
  const normalizedRendered = normalizeMetricName(`${base.label} ${result}`);
  const normalizedSourceText = normalizeMetricName(`${metricName} ${result}`);
  const custom = Object.entries(config).filter(([name]) => !DEFAULT_METRICS.includes(name));

  // A rule may name the current full badge (metric + value), in which case its
  // abbreviation replaces the whole badge. A rule naming only the metric keeps
  // the value appended, e.g. "5IF 2.2".
  const wholeBadgeRule = custom.find(([name]) => {
    const key = normalizeMetricName(name);
    return key && (key === normalizedRendered || key === normalizedSourceText);
  });
  let text = `${base.label} ${result}`.trim();
  if (wholeBadgeRule) text = wholeBadgeRule[1].label;

  if (!wholeBadgeRule) {
    const metricRule = custom.find(([name]) => {
      const key = normalizeMetricName(name);
      return key && (key === normalizedMetric || key === normalizeMetricName(base.label) || key === normalizedResult);
    });
    if (metricRule) text = `${metricRule[1].label} ${result}`.trim();
  }

  // Abbreviation rules change text only. Resolve colors independently so an
  // alias cannot replace a built-in metric's palette with its gray fallback.
  const candidates = new Set([
    normalizedMetric,
    normalizeMetricName(base.label),
    normalizedResult,
    normalizedRendered,
    normalizedSourceText,
    normalizeMetricName(text),
  ]);
  const palette = getMetricColorRules().find((rule) => candidates.has(normalizeMetricName(rule.metricName)));
  return {
    setting: palette ? { ...base, background: palette.background, color: palette.color } : base,
    text,
  };
}
export const DEFAULT_METRICS = Object.keys(defaults);
