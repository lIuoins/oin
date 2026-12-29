# 创建笔记

用户可在浏览器或命令行保存有标题的笔记，取消未完成的草稿，并从另一入口确认保存结果。

## 子功能

- `create-open` 从各浏览器入口打开空白编辑器
- `create-save` 保存标题和正文
- `create-cancel` 放弃未完成的浏览器草稿
- `create-cli` 在终端创建相同结构的笔记

## 用户入口

- 点击工具栏的 `New note`。
- 焦点位于可编辑字段外时按 `n`。
- 在终端运行 `notes create --title <title> --body <body>`。

## 使用 control-notes 操作

前置条件

- Notes 在 `http://127.0.0.1:4173` 正常运行。
- 不存在标题为 `Release checklist` 的笔记。
- `control-notes doctor` 显示预期地址和独立数据目录。

- **打开编辑器**　点击新建后出现 `Note editor` 表单，焦点在 `Title` 文本框。
  - `control-notes browser click --role button --name "New note"`
- **填写内容**　输入标题和正文后，`Save note` 按钮可用。
  - `control-notes browser fill --role textbox --name "Title" --value "Release checklist"`
  - `control-notes browser fill --role textbox --name "Body" --value "Tag and publish"`
- **保存**　点击保存，出现 `Note saved` 状态，标题为 `Release checklist`。
  - `control-notes browser click --role button --name "Save note"`
- **确认持久化**　返回列表并重新打开笔记，编辑器显示刚才保存的标题和正文。
  - `control-notes browser click --role link --name "All notes"`
  - `control-notes browser click --role link --name "Release checklist"`
- **取消草稿**　新建、输入 `Discard me` 并取消。返回列表后没有同名链接。
  - `control-notes browser click --role button --name "New note"`
  - `control-notes browser fill --role textbox --name "Title" --value "Discard me"`
  - `control-notes browser click --role button --name "Cancel"`
- **命令行创建**　创建第二条笔记。退出码为 0，标准输出包含新笔记的 ID 和标题。
  - `control-notes cli -- notes create --title "CLI note" --body "Created from terminal" --format json`
- **取证**　先从 `All notes` 分别重新打开两条笔记，再回列表取证。快照和截图应同时显示 `Release checklist` 和 `CLI note`。
  - `control-notes browser snapshot --aria --path artifacts/create-note/list.aria.txt`
  - `control-notes browser screenshot --path artifacts/create-note/list.png`

## 注意事项

- 文本框有焦点时按 `n` 只会输入字符。
- 保存会去除标题首尾空白，断言应检查实际显示的标题。
- 仅出现保存提示还不够，必须从列表重新打开笔记。
- 清理测试数据时移除 `Release checklist` 和 `CLI note`，保留证据。
