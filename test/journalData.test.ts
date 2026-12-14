import { assert } from "chai";
import * as XLSX from "xlsx";
import { extractISSNs, normalizeISSN } from "../src/modules/issn";
import { JournalIndex, parseRows } from "../src/modules/journalData";
import { parseTableBytes } from "../src/modules/tableParser";
import { findJournalIdentifiers, formatISSN } from "../src/modules/issnAutofill";
import { getJournalNameCandidates } from "../src/modules/journalAliases";

describe("journal partition matching", function () {
  it("reads xlsx, xls and UTF-8 CSV with Chinese names and empty cells", function () {
    const sheet = XLSX.utils.aoa_to_sheet([
      ["期刊名称", "ISSN", "数据年份", "指标名称", "指标结果"],
      ["心理科学", "1671-6981", 2025, "JCR分区", "Q2"],
      ["空白行", "", 2024, "CSCD", ""],
    ]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "数据");
    for (const format of ["xlsx", "xls"] as const) {
      const output = XLSX.write(book, { bookType: format, type: "array" }) as ArrayBuffer;
      const rows = parseTableBytes(`test.${format}`, new Uint8Array(output));
      assert.equal(rows[0]["期刊名称"], "心理科学");
      assert.equal(rows[1]["指标结果"], "");
      assert.equal(parseRows(rows).records.length, 1);
    }
    const csv = new TextEncoder().encode(
      "期刊名称,ISSN,数据年份,指标名称,指标结果\n心理科学,1671-6981,2025,JCR分区,Q2\n",
    );
    assert.equal(parseTableBytes("test.csv", csv)[0]["期刊名称"], "心理科学");
  });

  it("does not report a match when all records for a journal are hidden", function () {
    const records = parseRows([
      {
        期刊名称: "心理科学",
        ISSN: "1671-6981",
        指标名称: "JCR分区",
        指标结果: "Q2",
        数据年份: 2025,
        是否显示: "否",
      },
    ]).records;
    const result = new JournalIndex(records).match("1671-6981", "");
    assert.equal(result.status, "unmatched");
    assert.lengthOf(result.records, 0);
    assert.include(result.message || "", "不显示");
  });

  it("normalizes ISSN and validates required fields", function () {
    assert.equal(normalizeISSN(" 1234-567X "), "1234567X");
    assert.deepEqual(extractISSNs("1234-567X; 1545-2085"), ["1234567X", "15452085"]);
    const parsed = parseRows([
      { ISSN: "1234-567X", 指标名称: "JCR分区", 指标结果: "Q2", 数据年份: "2025", 是否显示: "是" },
      { ISSN: "bad", 指标名称: "", 指标结果: "", 数据年份: "未知" },
    ]);
    assert.lengthOf(parsed.records, 1);
    assert.lengthOf(parsed.errors, 4);
  });

  it("chooses displayed latest data and detects same-year conflicts", function () {
    const parsed = parseRows([
      { ISSN: "1234-567X", 分区体系: "JCR", 指标名称: "JCR分区", 指标结果: "Q3", 数据年份: 2024 },
      {
        ISSN: "1234567X",
        分区体系: "JCR",
        指标名称: "JCR分区",
        指标结果: "Q2",
        数据年份: 2025,
        是否显示: "是",
      },
      { ISSN: "1234567X", 分区体系: "JCR", 指标名称: "影响因子", 指标结果: "1.9", 数据年份: 2025 },
    ]);
    const index = new JournalIndex(parsed.records);
    const result = index.match("1234-567X", "");
    assert.equal(result.status, "matched");
    assert.deepEqual(
      result.records.map((r) => r.result),
      ["Q2", "1.9"],
    );
    const conflict = new JournalIndex(
      parsed.records.concat(parsed.records[1] ? [{ ...parsed.records[1], result: "Q1" }] : []),
    );
    assert.equal(conflict.match("1234567X", "").status, "conflict");
  });

  it("reads the core wide table exported by this plugin", function () {
    const parsed = parseRows([
      {
        期刊名称: "Journal A",
        期刊简称: "J A",
        ISSN: "1234-567X",
        eISSN: "1545-2085",
        JCR分区: "Q2",
        中科院分区: "2区",
        影响因子: "3.4",
        数据年份: "2024",
        数据来源: "测试",
        核验状态: "待核验",
      },
    ]);
    assert.lengthOf(parsed.errors, 0);
    assert.deepEqual(
      parsed.records.map((r) => [r.metricName, r.result]),
      [
        ["JCR分区", "Q2"],
        ["中科院分区", "2区"],
        ["影响因子", "3.4"],
      ],
    );
    assert.equal(parsed.records[0].englishName, "J A");
  });

  it("matches either ISSN when Zotero stores multiple values in one field", function () {
    const parsed = parseRows([
      { ISSN: "1545-2085", 指标名称: "JCR分区", 指标结果: "Q1", 数据年份: 2024 },
    ]);
    const index = new JournalIndex(parsed.records);
    const matched = index.match("1234-567X; 1545-2085", "");
    assert.equal(matched.status, "matched");
    assert.equal(matched.records[0].matchedBy, "ISSN");
    const absent = index.match("", "");
    assert.include(absent.message || "", "没有有效 ISSN");
  });

  it("finds unique identifiers by exact Chinese or English journal title and skips ambiguity", function () {
    const records = parseRows([
      {
        期刊名称: "心理科学",
        英文名称: "Journal of Psychological Science",
        ISSN: "1671-6981",
        eISSN: "",
        指标名称: "JCR分区",
        指标结果: "Q3",
        数据年份: 2025,
      },
      {
        期刊名称: "心理科学",
        英文名称: "Journal of Psychological Science",
        ISSN: "1671-6981",
        eISSN: "",
        指标名称: "影响因子",
        指标结果: "1.2",
        数据年份: 2025,
      },
    ]).records;
    assert.equal(
      findJournalIdentifiers(records, "Journal of Psychological Science").issn,
      "16716981",
    );
    assert.equal(findJournalIdentifiers(records, "心理科学").issn, "16716981");
    assert.equal(formatISSN("16716981"), "1671-6981");
    const ambiguous = findJournalIdentifiers(
      records.concat({ ...records[0], issn: "1234567X" }),
      "心理科学",
    );
    assert.isNull(ambiguous.issn);
    assert.isTrue(ambiguous.ambiguousISSN);
  });

  it("matches records through explicitly configured bilingual journal aliases", function () {
    const records = parseRows([
      {
        期刊名称: "心理科学",
        英文名称: "Journal of Psychological Science",
        ISSN: "1671-6981",
        指标名称: "JCR分区",
        指标结果: "Q3",
        数据年份: 2025,
      },
    ]).records;
    const aliases = [{ name: "心理科学", alias: "Journal of Psychological Science" }];
    const candidates = getJournalNameCandidates("Journal of Psychological Science", aliases);
    assert.include(candidates, "心理科学");
    const result = new JournalIndex(records).matchByJournalNames(candidates);
    assert.equal(result.status, "matched");
    assert.equal(result.records[0].result, "Q3");
    assert.equal(result.records[0].matchedBy, "journalName");
    assert.equal(
      findJournalIdentifiers(records, "Journal of Psychological Science", candidates).issn,
      "16716981",
    );
  });
});
