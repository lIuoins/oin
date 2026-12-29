# 搜索笔记

用户可按标题或正文查找笔记，查看匹配项，并区分没有匹配与搜索功能不可用。

## 子功能

- `search-open` 从各浏览器入口打开搜索
- `search-match` 按标题和正文匹配，不改变笔记内容
- `search-open-result` 在编辑器中打开匹配项
- `search-empty` 无匹配时显示完整空状态
- `search-clear` 清除查询并恢复最近笔记视图
- `search-cli` 终端返回相同的匹配项

## 用户入口

- 点击工具栏的 `Search`。
- 焦点位于可编辑字段外时按 `/`。
- 终端运行 `notes search <query>`。

## 使用 control-notes 操作

前置条件

- Notes 在 `http://127.0.0.1:4173` 正常运行。
- 一次性目录中有标题为 `Quarterly plan`、正文为 `Draft budget` 的笔记。
- `control-notes doctor` 显示预期地址和独立数据目录。

- **工具栏**　点击搜索，出现 `Search notes` 对话框，焦点在搜索框。
  - `control-notes browser click --role button --name "Search"`
- **键盘入口**　先关闭对话框并聚焦页面。按斜杠后出现同一对话框，页面没有插入字符。
  - `control-notes browser press --key "/"`
- **标题匹配**　输入 `quarterly`，`Search results` 列表包含 `Quarterly plan`，不含 `Grocery list`。
  - `control-notes browser fill --role searchbox --name "Search notes" --value "quarterly"`
- **正文匹配**　改搜 `budget`，仍显示 `Quarterly plan`，并出现正文匹配摘要。
  - `control-notes browser fill --role searchbox --name "Search notes" --value "budget"`
- **打开结果**　选择 `Quarterly plan`，对话框关闭，编辑器标题与所选笔记一致。
  - `control-notes browser click --role link --name "Quarterly plan"`
- **空状态**　重新打开搜索，输入 `volcano`。搜索完成后出现 `No matching notes`。
  - `control-notes browser fill --role searchbox --name "Search notes" --value "volcano"`
- **清除查询**　点击清除后搜索框为空，`Recent notes` 区域替代结果列表。
  - `control-notes browser click --role button --name "Clear search"`
- **终端匹配**　退出码为 0，标准输出中只有一个标题为 `Quarterly plan` 的对象。
  - `control-notes cli -- notes search "quarterly" --format json`
- **终端无匹配**　退出码为 0，标准输出为 `[]`。
  - `control-notes cli -- notes search "volcano" --format json`
- **取证**　在浏览器恢复有匹配结果的查询。快照和截图都能识别 Notes、查询词与 `Quarterly plan`。
  - `control-notes browser snapshot --aria --path artifacts/search/results.aria.txt`
  - `control-notes browser screenshot --path artifacts/search/results.png`

## 注意事项

- 焦点在编辑器或搜索框内时，斜杠会作为文字输入。
- 结果有防抖延迟，等待列表或空状态出现，不要固定休眠。
- 除非开启 `Include archived`，否则不包含已归档笔记。
- 命令行默认输出便于阅读的文本，稳定断言请用 `--format json`。
- 打开结果会改变浏览器状态，下次查询前重新打开搜索。
