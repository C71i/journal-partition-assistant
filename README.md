# 期刊分区助手

[![Latest release](https://img.shields.io/github/v/release/C71i/journal-partition-assistant)](https://github.com/C71i/journal-partition-assistant/releases/latest)
[![License](https://img.shields.io/github/license/C71i/journal-partition-assistant)](LICENSE)
[![Zotero](https://img.shields.io/badge/Zotero-10.0.6%2B-CC2936)](https://www.zotero.org/)

> **当前版本：v2.0.0** · 面向 Zotero 10 的期刊指标匹配、分区展示与数据整理插件。

## 项目简介

期刊分区助手将本地期刊指标表、EasyScholar 查询结果和 Zotero 文献条目连接起来。插件通过 ISSN/eISSN 优先、刊名及用户配置别名辅助的方式匹配期刊，将 JCR、中科院、影响因子、CSCD、中文核心等指标以可配置的彩色标签显示在 Zotero 条目列表中，并提供匹配诊断、数据导出和 ISSN/eISSN 补全工具。

```text
Zotero 文献条目 → ISSN/eISSN 与刊名标准化
               → Excel/CSV、EasyScholar 缓存或混合数据源匹配
               → 年份与冲突处理 → 自定义标签、缩写和颜色
               → Zotero 列展示、统计与 Excel 导出
```

## 当前版本能力

- **双数据源展示**：导入 `.xlsx`、`.xls`、`.csv` 期刊表，也可以查询并缓存 EasyScholar 指标；支持选择 Excel/CSV、EasyScholar 缓存或“EasyScholar 优先、Excel 补充”的混合模式。
- **稳健的期刊匹配**：优先使用标准化 ISSN/eISSN 匹配；缺少号码时可使用用户明确配置的中英文刊名别名，适用于“心理科学”与 “Journal of Psychological Science”这类名称不同的期刊。
- **多指标彩色标签**：可同时显示 JCR 分区、中科院分区、影响因子、5 年影响因子、CSCD、中文核心/北大核心、CSSCI、EI 等指标，并自定义启用状态、显示名称、排序、背景色和文字色。
- **任意数量的显示规则**：缩写、配色和刊名别名均采用可扩展规则，不受固定 10 条限制；可将“5年影响因子 2.2”缩写为“5IF2.2”，将“中科院升级版 心理学2区”缩写为“中升2区”。
- **主动式 EasyScholar 查询**：仅在用户主动查询选中文献时发送请求，按不同期刊去重，使用请求节流、30 天缓存和超时处理，避免重复请求。
- **ISSN/eISSN 补全**：依据当前已加载的本地数据表，为选中条目补全空的 ISSN/eISSN；只接受精确匹配，遇到歧义时跳过，不覆盖已有字段，也不联网猜测。
- **匹配诊断与导出**：提供匹配统计、未匹配文献清单、当前库匹配结果、导入数据和完整核验版 Excel 导出，便于定位“缺少 ISSN”“表未收录”和数据冲突等问题。
- **错误日志**：可指定本地日志目录，记录时间、模块、操作、错误信息和堆栈；单个日志文件限制大小并滚动保留，不自动上传，也不记录文献标题和 API Key。

## 工程设计

- **规范化匹配链路**：统一处理 ISSN 格式、大小写、空格、全半角差异和刊名别名，减少中文刊名、英文刊名及数据库字段差异带来的误匹配。
- **宽表与长表兼容**：本地数据既支持“每行一个指标”的长表，也支持一行包含多个指标的核心宽表；导入阶段检查 ISSN/eISSN、指标结果和数据年份并反馈错误行。
- **数据源与展示解耦**：Excel/CSV、EasyScholar 和爱科学网络数据分别负责加载，匹配索引、指标配置和 Zotero 列展示相互独立，切换呈现来源不会改写原始 Excel 文件或文献元数据。
- **缓存与故障恢复**：EasyScholar 和爱科学数据均可保存本地缓存；网络读取失败时可载入上次成功缓存，爱科学数据提供 fetch 与 XMLHttpRequest 两条网络通道及有限重试。
- **可追溯导出**：导出结果保留数据来源、来源网址、年份、核验状态和原始字段，便于对在线数据进行人工核验后再作为正式数据使用。
- **边界清晰的自动写入**：ISSN 补全只写入空字段；EasyScholar 查询只保存查询缓存，不自动修改 Excel 或其他文献字段。

## 技术栈

| 模块       | 技术                                                    |
| ---------- | ------------------------------------------------------- |
| 插件开发   | TypeScript、Zotero 插件接口、XPCOM                      |
| 数据解析   | `xlsx`、CSV UTF-8/GB18030、标准化 ISSN/eISSN            |
| 网络数据   | EasyScholar API、爱科学 API、Fetch、XMLHttpRequest      |
| 本地状态   | Zotero 首选项、JSON 缓存、用户指定错误日志              |
| 构建与测试 | Node.js、npm、TypeScript、Mocha、zotero-plugin-scaffold |

## 安装与配置

1. 从 [GitHub Releases](https://github.com/C71i/journal-partition-assistant/releases/latest) 下载 `journal-partition-assistant-2.0.0.xpi`。
2. 在 Zotero 中打开“工具 → 插件”，使用插件管理器的安装按钮选择 `.xpi` 文件，并按提示重启 Zotero。
3. 打开“编辑 → 设置 → 期刊分区助手”，选择本地 Excel/CSV 文件，或配置 EasyScholar Secret Key。
4. 在“分区数据来源”中选择 Excel/CSV、EasyScholar 或混合模式；在“指标显示设置”中配置标签名称、排序、缩写和颜色。
5. 返回文献列表查看“期刊分区”列。需要联网查询时，选中文献后右键选择“查询选中文献期刊指标（EasyScholar）”。

### 本地数据表

本地表使用第一张工作表，支持长表和核心宽表。建议至少包含以下字段：

- 期刊名称、英文名称
- ISSN、eISSN
- 指标名称、指标结果，或 JCR/中科院/影响因子等宽表指标列
- 数据年份

ISSN/eISSN 是最可靠的匹配依据。对于数据库中英文刊名不同、期刊曾经更名或名称存在简称差异的情况，请在设置中添加明确的刊名别名。插件不会根据相似字符串自动猜测刊名对应关系。

### EasyScholar

在设置页填写自己的 EasyScholar Secret Key，然后查询选中文献。查询结果按期刊名称缓存 30 天，展示来源由上方数据源选项控制。API Key 保存在本机 Zotero 首选项中，不应写入源码、截图、日志或公开 Issue。

## 构建

需要 Node.js 与 npm。在仓库根目录执行：

```powershell
npm ci
npm run build
```

构建前可运行类型检查和测试：

```powershell
npx tsc --noEmit
npm test
```

安装包生成于 `.scaffold/build/期刊分区助手.xpi`。发布时请将其复制为带版本号的 XPI，并在 GitHub Release 中同时上传 `update.json`；不要将构建缓存、个人期刊表、API Key 或本地日志提交到仓库。

## 使用边界

- EasyScholar 查询会将查询所需的期刊名称和 API 凭据发送至 EasyScholar 服务，是否启用由用户决定；结果受服务条款、配额、网络和期刊名称覆盖范围影响。
- 爱科学数据属于网络导入数据，插件会将其标记为“待核验”；建议导出完整核验版 Excel 后人工确认。
- ISSN/eISSN 补全只使用当前已加载的本地表，不会通过互联网自动查找，也不会覆盖已有字段。
- 同一指标同一年出现多个不同结果时会标记数据冲突并避免静默选择；匹配统计可用于进一步排查。
- 指标分区与影响因子具有年份和数据源属性，标签展示不等同于对数据时效性或准确性的保证。
- API 查询和缓存不会自动改写原始 Excel 文件；公开提交日志、数据表或截图前，请清除个人路径、文库信息和凭据。

## 项目实践价值

该项目针对 Zotero 文献库中期刊名称不统一、ISSN 缺失、多个分区标签过长、Excel 与在线数据难以切换以及匹配失败难以定位等问题，构建了从数据导入、字段标准化、期刊匹配、缓存管理到列表呈现和结果导出的完整工作流。工程重点在于保留 Excel 作为可控的数据底座，同时引入按需 API 查询，并通过显式别名、冲突提示和可追溯导出降低自动匹配的误判风险。

**期刊分区助手｜TypeScript**

- 开发 Zotero 10 期刊指标插件，整合 Excel/CSV、EasyScholar API 与爱科学数据源，实现 ISSN/eISSN 优先匹配、分区标签展示和结果导出。
- 设计可持久化的指标配置、任意数量缩写/配色/刊名别名规则，以及 Excel、API 缓存和混合数据源切换机制。
- 实现请求去重、节流、缓存、双网络通道、冲突诊断、ISSN/eISSN 安全补全和用户可配置的轻量错误日志。

## 许可

本项目基于 [Zotero Plugin Template](https://github.com/windingwind/zotero-plugin-template) 初始化，采用 [AGPL-3.0-or-later](LICENSE) 许可。分发修改版时请遵循该许可证要求。
