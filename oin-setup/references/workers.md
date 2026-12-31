# 子代理管理命令

在 OIN 根目录执行 `node oin-setup/scripts/manage-workers.mjs <操作> [参数] --json`。默认只读，也可显式加 `--check`。不带 `--json` 输出缩进 JSON。脚本不查询宿主、不派发角色。先按[设置规则](../SKILL.md#子代理偏好通用)判断权限与确认要求。

| 操作 | 参数及结果 |
|---|---|
| list | 不带参数核对全部角色、未登记文件及配置。单角色加 `--id ID`，仅查其登记和偏好。 |
| check | 全量核查，残留或缺失返回 1，格式错误返回 2。 |
| add | `--id reviewer --name 审查员 --scope 只读审查 --trigger 需要独立复核时 --skills oin-review,oin-memory`。不允许专项时用 `none`。标识用小写英文、数字与中间连字符。 |
| remove | `--id reviewer`，移除登记行、约定及存在的偏好。 |
| set | `--id reviewer` 加 `--model ID` 或 `--effort 档位`，可同时指定。 |
| reset | `--id reviewer` 默认清空两项，可加 `--field model` 或 `--field reasoning_effort`。 |
| sync | `--codex --id intern`，按当前约定与偏好重建缺失或过期的受管角色，不改 JSON。 |

Codex 调用一律加 `--codex`。未加时保留通用行为，不访问原生目录。目标为 `$CODEX_HOME/agents/<id>.toml`（未设置时使用 `~/.codex/agents/`）。角色引用约定绝对路径，`reasoning_effort` 映射到 `model_reasoning_effort`。不设偏好的字段省略。仅角色 `intern` 生成固定的 `nickname_candidates = ["Intern"]`，重置偏好时保留。中文任务显示名由主代理按[派发规则](../../oin-mode/references/delegation.md#执行与返工)生成，不随任务重写角色。禁止占用内置角色、覆盖非受管文件或外部编辑。删除只移除目标受管角色。预览的 `nativeBefore` 表示操作前状态；执行后用 list 查看 `native.status`（current、missing、outdated、conflict）。跨平台修改后回到 Codex 须重新同步。回退到通用模式前先核对受管文件及摘要，仅移走该角色的受管 TOML，保留登记、约定和 JSON。

非空结果加 `--models -`，从标准输入传入本次宿主清单，按 ID 和所有支持档位整理成 `[{"id":"示例","efforts":["示例档"]}]`，不要使用示例值。结果仅有强度时加 `--inherited 已核实的模型ID`。无法确定结果是否为空时先读该角色的偏好。配置仅接受无 BOM 的 UTF-8 JSON 对象，键限 model、reasoning_effort，值为非空字符串。重复键、未知键、重定向、损坏或并发变化均停止写入。

获准后以相同参数和输入追加 `--apply --expect 预览返回的state`。state 仅核对预览内容，不代表授权。冲突时重新核对改动范围。每个文件独立原子替换，多文件失败按逆序尝试恢复，进程中断后核对角色表、约定、本地配置和 .workers-lock，确认无在途操作。增删后检查器失败保留现场，查看 applied、lint 和退出码，不重复提交。
