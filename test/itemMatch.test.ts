import { assert } from "chai";
import { JournalIndex, parseRows } from "../src/modules/journalData";
import { resolveJournalFields } from "../src/modules/itemMatch";

describe("shared item indicator matching", function () {
  const records = parseRows([
    {
      期刊名称: "心理科学",
      ISSN: "1671-6981",
      指标名称: "CSCD",
      指标结果: "核心库",
      数据年份: 2025,
      数据来源: "Excel",
    },
  ]).records;
  const index = new JournalIndex(records);
  const fields = { publicationTitle: "心理科学", issn: "1671-6981", eissn: "" };
  const api = [{ ...records[0], metricName: "影响因子", result: "1.9", source: "EasyScholar" }];

  it("uses the selected source consistently", function () {
    const excel = resolveJournalFields(fields, "excel", index, api, [fields.publicationTitle]);
    const remote = resolveJournalFields(fields, "easyscholar", index, api, [
      fields.publicationTitle,
    ]);
    const hybrid = resolveJournalFields(fields, "hybrid", index, api, [fields.publicationTitle]);
    assert.equal(excel.source, "excel");
    assert.equal(excel.records[0].metricName, "CSCD");
    assert.equal(remote.source, "easyscholar");
    assert.equal(remote.records[0].metricName, "影响因子");
    assert.equal(hybrid.source, "easyscholar");
  });

  it("falls back to table data in hybrid mode and explains unavailable sources", function () {
    const fallback = resolveJournalFields(fields, "hybrid", index, undefined, [
      fields.publicationTitle,
    ]);
    assert.equal(fallback.source, "excel");
    assert.equal(fallback.status, "matched");
    const absent = resolveJournalFields(fields, "hybrid", null, undefined, [
      fields.publicationTitle,
    ]);
    assert.equal(absent.status, "unmatched");
    assert.equal(absent.reason, "both-unavailable");
    const apiOnly = resolveJournalFields(fields, "easyscholar", index, undefined, [
      fields.publicationTitle,
    ]);
    assert.equal(apiOnly.reason, "api-not-queried");
  });

  it("uses configured journal name candidates when the identifier is absent", function () {
    const translated = resolveJournalFields(
      { publicationTitle: "Journal of Psychological Science", issn: "", eissn: "" },
      "excel",
      index,
      undefined,
      ["Journal of Psychological Science", "心理科学"],
    );
    assert.equal(translated.status, "matched");
    assert.equal(translated.records[0].matchedBy, "journalName");
  });
});
