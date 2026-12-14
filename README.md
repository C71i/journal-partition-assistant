# 期刊分区助手 | Journal Partition Assistant

为 Zotero 10 提供期刊指标查询与分区展示。插件可读取本地 Excel/CSV 数据，也可在用户主动操作时查询 EasyScholar API，并将结果显示为 Zotero 条目列表中的彩色标签。

> 当前版本：`2.0.0` · 最低 Zotero 版本：`10.0.6` · 许可证：AGPL-3.0-or-later
>
> EasyScholar API Key 不应写入源码或提交到仓库。

[下载最新版本](https://github.com/C71i/journal-partition-assistant/releases/latest) · [报告问题](https://github.com/C71i/journal-partition-assistant/issues) · [v2.0.0 发布说明](RELEASE_NOTES_v2.0.0.md)

## 功能

- 导入 `.xlsx`、`.xls` 或 `.csv` 期刊指标表；支持 UTF-8 / GB18030 CSV、ISSN/eISSN 标准化、年份筛选和数据校验。
- 通过 ISSN/eISSN 匹配本地数据；没有号码时可按期刊名及用户配置的中英文别名匹配。
- 手动查询选中文献的 EasyScholar 期刊指标，支持缓存、重复期刊去重及请求节流。
- 选择列表显示数据源：本地表、EasyScholar 缓存或混合模式。混合模式优先使用 API 缓存，未命中时回退本地表。
- 自定义指标显示名、缩写、标签颜色和顺序；可添加任意数量的缩写、配色和刊名别名规则。
- 提供匹配统计、未匹配条目导出、指标数据导出和 ISSN/eISSN 补全。
- 可配置错误日志目录；可在 Zotero 设置页管理数据源和显示选项。

网络请求由用户通过菜单主动触发，插件不会在启动时自动查询。ISSN/eISSN 补全只使用当前加载的本地数据表，只填写空字段并跳过歧义匹配；查询 API 不会改写 Excel 文件或条目元数据。EasyScholar 的查询与使用受其服务条款、配额和网络可用性约束。

## 安装

1. 从 [GitHub Releases](https://github.com/C71i/journal-partition-assistant/releases/latest) 下载 `journal-partition-assistant-2.0.0.xpi`。
2. 在 Zotero 中打开 **工具 → 插件**，使用插件管理器的安装按钮选择下载的 `.xpi` 文件。
3. 按 Zotero 提示重启，然后在 **编辑 → 设置 → 期刊分区助手** 中配置数据来源和显示方式。
4. 使用 EasyScholar 时，在设置页填写自己的 API Key。请勿将密钥截图或提交到公开仓库。

从旧版升级前，建议先备份 Zotero 数据目录。插件设置保存在 Zotero 配置中；首次安装或更换配置文件时，需要重新设置本地数据表路径和 API Key。

## 数据准备

本地表请使用第一张工作表，至少包含期刊名称、指标名称和指标结果；ISSN/eISSN、年份、来源及核验状态等字段可用于提高匹配和追溯能力。字段的具体识别方式以插件设置页和导入校验提示为准。建议先对少量条目验证匹配结果，再用于整库整理。

对于中英文刊名不同、期刊更名或数据库收录名称不一致的情况，请配置明确的刊名别名。插件不会猜测两个名称是否对应同一期刊，以避免错误匹配。

## 构建

需要 Node.js 和 npm。在仓库根目录执行：

```powershell
npm ci
npm run build
```

构建生成的安装包位于 `.scaffold/build/期刊分区助手.xpi`。发布时将其复制并命名为 `journal-partition-assistant-<版本>.xpi`，作为 GitHub Release 附件上传；不要把构建目录或安装包加入源码提交。

## 发布新版本

1. 更新 `package.json`、`package-lock.json`、README 和发布说明中的版本号。
2. 执行 `npm ci`、`npm run build`，并在 Zotero 测试安装包和主要功能。
3. 在 GitHub 创建与版本一致的标签，例如 `v2.0.0`，发布 Release。
4. 上传版本化命名的 `.xpi` 文件。若启用自动更新，还要上传构建生成的 `update.json`，并确认其中版本、下载地址和 SHA-512 与附件一致。

自动更新地址配置为本仓库 GitHub Releases 的最新版本地址。发布时上传构建生成的 `update.json` 和版本化 XPI；如果只上传 XPI，用户仍可从 Releases 手动下载并安装，但自动更新不会工作。

## 隐私与安全

- API Key 由用户在 Zotero 设置中输入，不应写入代码、截图、Issue、日志样例或提交记录。
- 插件可能在用户选择的目录生成错误日志。提交日志前请检查并删除个人路径、期刊信息或其他敏感内容。
- 不要将个人文库导出文件、包含私有数据的期刊表、缓存或本地日志上传到公开仓库。
- 插件请求 EasyScholar API 时会向服务端发送查询所需的期刊名称及 API 凭据；请根据自己的隐私要求决定是否启用。

## 反馈与许可证

请通过 [GitHub Issues](https://github.com/C71i/journal-partition-assistant/issues) 报告问题。提交时请注明 Zotero 版本、插件版本、复现步骤和脱敏后的错误信息，不要附带 API Key、文库备份或未经检查的日志。

本项目采用 **GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later)**。仓库根目录的 `LICENSE` 文件注明 SPDX 许可标识并链接到完整许可文本。
