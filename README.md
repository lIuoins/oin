# OIN · 别猜，别越界，拿证据说话

## 目录

- [支持平台](#支持平台)
- [安装](#安装)
- [快速开始](#快速开始)
- [运行机制](#运行机制)
- [技能列表](#技能列表)
- [工程原则与工作流程](#工程原则与工作流程)
- [维护与验证](#维护与验证)
- [灵感来源](#灵感来源)

## 支持平台

OIN 支持 Codex、Claude Code 和 Antigravity（反重力）。

| 适配项 | Codex | Claude Code | Antigravity（反重力） |
|---|---|---|---|
| 技能目录 | `~/.codex/skills/` | `~/.claude/skills/` | `~/.gemini/config/skills/` |
| 调用前缀 | `$oin-*` | `/oin-*` | `/oin-*` |
| 全局规则文件 | `~/.codex/AGENTS.md` | `~/.claude/CLAUDE.md` | `~/.gemini/config/AGENTS.md` |
| 规则前缀适配 | 保留 `$oin-` | 安装脚本自动转为 `/oin-` | 安装脚本自动转为 `/oin-`（校验 24,000 字节上限） |
| 子代理工具 | `spawn_agent` / `followup_task` / `list_agent_models` | 视当前环境支持情况 | `invoke_subagent` / `send_message` / `manage_subagents`（固定预设） |

迁移到其他平台时，请在独立副本中适配技能发现、工具调用、权限和脚本环境，保留相对引用并跳过私有配置。安装后分别验证总控和独立技能入口。

## 安装

### 1. 安装技能目录

无需提前下载仓库，在 Codex、Claude Code 或 Antigravity 中直接发送以下提示词：

```text
请从 https://github.com/lIuoins/oin.git 获取并安装 OIN 技能到本机对应的用户级技能目录。

目标目录（自动检测，仅处理已安装的平台，跳过未安装的）：
- Codex：~/.codex/skills/oin
- Claude Code：~/.claude/skills/oin
- Antigravity：~/.gemini/config/skills/oin

要求：
1. 若本机尚无该仓库，先克隆到临时目录（使用 --depth 1）；安装完成后清理临时目录。
2. 检测本机已安装的平台：若同时装了多个（如 Codex 和 Antigravity），默认一并安装（若我指定了某个平台，则仅处理指定的）；未安装的直接跳过。
3. 按目标平台的技能发现规则适配目录结构，并确保文件间的相对引用保持有效（如平台不支持分类子目录递归发现，则在副本中扁平化并修正引用路径）。
4. 跳过 .git 和 *.local.json 等私有配置。
5. 若目标目录已存在同名文件，覆盖前先列出并征得我的确认。
6. 安装完成后汇报实际写入路径与跳过的平台，并提醒我新开会话用 oin-setup 验证。
```

安装后在其他项目中新开会话，发送 `$oin-setup`（Codex）或 `/oin-setup`（Claude Code / Antigravity），能完整列出设置指令即说明安装成功。

> 离线环境下也可直接手动将仓库复制到 `~/.codex/skills/oin`（Codex）；其他平台建议使用上述提示词完成适配。

### 2. 可选：安装全局规则

全局规则包含两部分：

- [回复偏好](oin-setup/references/communication.md)（独立区块 `OIN:communication`）：统一回复语言、表达风格、证据要求和修改清单。
- [空技能调用用法提示](oin-setup/references/usage.md)（独立区块 `OIN:usage`）：仅发送技能名时只展示用法并停止，不切换或中断任务。

安装脚本会自动检测本机已安装的平台，只操作官方全局规则文件内的 OIN 受管区块。更新时保留原有其他内容。

以下两种方式二选一：

- **对话执行**：在会话中发送 `$oin-setup 安装全局规则`（Claude Code / Antigravity 使用 `/oin-setup`）。也支持 `检查全局规则`、`更新全局规则` 和 `卸载全局规则`。
- **Windows 双击**：直接双击根目录的 [install-rules.cmd](install-rules.cmd)，按交互菜单检查、安装、更新或卸载。

## 快速开始

日常只需使用 `oin-mode`（统筹任务）和 `oin-setup`（管理设置）两个入口，其余 25 个专项技能由总控按需调度。

以下命令示例使用 Codex 的 `$` 前缀；在 Claude Code 和 Antigravity 中替换为 `/` 即可。

- **启动总控**：在同一条消息中调用技能并写明目标。  
  示例：`$oin-mode 排查这个接口偶发超时的问题`
- **独立调用专项技能**：从[技能列表](#技能列表)直接选择技能。单独调用不会启动总控。  
  示例：`$oin-review 只读审查这次 DMA 驱动改动`
- **管理全局规则与子代理**：输入 `$oin-setup`（不带子指令）会列出全部设置指令与规则来源文件，不会修改本机文件。
- **仅查看某个技能的用法**：**前提**是已完成[安装全局规则](#2-可选安装全局规则)。安装后，只发送技能名即可查看用法并停止。  
  示例：`$oin-debug`
- **延续与切换任务**：普通消息会延续当前任务。再次调用 `$oin-mode` 并给出目标会开启新任务，即使目标相同。恢复旧任务时直接指明要恢复的任务。

## 运行机制

- **技能调度**：仓库共 27 个技能，默认均需显式调用。总控按[技能选择表](oin-mode/SKILL.md#技能选择表)查阅专项指引。仅在获得委派授权且环境支持时才使用子代理。
- **执行深度**：简单定位通常用 Lite，常规开发用 Standard，跨模块契约或高风险操作用 Deep。检查范围扩大不会增加操作权限。
- **权限与证据**：新任务独立确认范围和权限。允许修改本地文件不代表允许提交、部署或操作设备。交付时区分通过、失败、未执行和无法判定，详见[强制执行规则](oin-mode/SKILL.md#强制执行规则)和[验收与证据](oin-mode/references/evidence.md)。

## 技能列表

### 核心管理

| 技能 | 用途 |
|---|---|
| [`$oin-mode`](oin-mode/SKILL.md) | OIN 软件与嵌入式工程任务总控 |
| [`$oin-setup`](oin-setup/SKILL.md) | 管理全局规则（回复偏好 + 空技能调用用法提示，自动调用脚本）及子代理增删查改与模型偏好，主代理直接处理，不委派 |

### 需求与讨论

| 技能 | 用途 |
|---|---|
| [`$oin-user`](requirements/oin-user/SKILL.md) | 需求探索、讨论与确认，检验假设并比较替代方案 |
| [`$oin-sharpen`](requirements/oin-sharpen/SKILL.md) | 提示词改写、已确认任务整理 |

### 通用软件工程

| 技能 | 用途 |
|---|---|
| [`$oin-architect`](engineering/oin-architect/SKILL.md) | 架构设计、方案选型、接口契约、类型与状态所有权 |
| [`$oin-figure-it-out`](engineering/oin-figure-it-out/SKILL.md) | 复杂任务自主解决，设计流程、分步验证并记录决策 |
| [`$oin-blast-radius`](engineering/oin-blast-radius/SKILL.md) | 变更影响范围、连锁风险与回退路径 |
| [`$oin-interrogate`](engineering/oin-interrogate/SKILL.md) | 对抗式审查、设计假设检验与独立复核 |
| [`$oin-tdd`](engineering/oin-tdd/SKILL.md) | 测试驱动、低成本缺陷复现 |
| [`$oin-benchmark-checklist`](engineering/oin-benchmark-checklist/SKILL.md) | 性能基准测试与测量结果可信度审查 |
| [`$oin-create-verification-skill`](engineering/oin-create-verification-skill/SKILL.md) | 生成并试跑项目验证技能 |

### 嵌入式工程

| 技能 | 用途 |
|---|---|
| [`$oin-firmware-architect`](embedded/oin-firmware-architect/SKILL.md) | 固件分层、启动与资源预算 |
| [`$oin-debug`](embedded/oin-debug/SKILL.md) | 嵌入式故障诊断与根因定位，先保留现场 |
| [`$oin-review`](embedded/oin-review/SKILL.md) | 固件或驱动只读审查 |
| [`$oin-verification`](embedded/oin-verification/SKILL.md) | 固件构建、主机测试、仿真、授权烧录与板级验收 |
| [`$oin-c-cpp`](embedded/oin-c-cpp/SKILL.md) | 类型、对象寿命、未定义行为与 ABI |
| [`$oin-hardware`](embedded/oin-hardware/SKILL.md) | 原理图、引脚、时钟与寄存器 |
| [`$oin-rtos`](embedded/oin-rtos/SKILL.md) | 中断、竞态、阻塞与调度 |
| [`$oin-memory`](embedded/oin-memory/SKILL.md) | 内存布局、DMA、缓存与借还排空 |

### 理解与教学

| 技能 | 用途 |
|---|---|
| [`$oin-how`](learning/oin-how/SKILL.md) | 代码理解、现有架构、模块职责与运行调用链 |
| [`$oin-why`](learning/oin-why/SKILL.md) | 历史变更、设计动机与技术决策追溯 |
| [`$oin-teach`](learning/oin-teach/SKILL.md) | 知识讲解、术语教学与专业表达 |

### 工程治理

| 技能 | 用途 |
|---|---|
| [`$oin-show-me-your-work`](quality/oin-show-me-your-work/SKILL.md) | 长任务决策、证据与交接 |
| [`$oin-reflect`](quality/oin-reflect/SKILL.md) | 对话复盘、经验提炼与技能改进建议 |
| [`$oin-correct`](quality/oin-correct/SKILL.md) | 已证实的重复工程错误治理与防复发 |

### 文档与表达

| 技能 | 用途 |
|---|---|
| [`$oin-technical-writing`](writing/oin-technical-writing/SKILL.md) | 技术文档、PR 描述与提交消息的编写和审阅 |
| [`$oin-unslop`](writing/oin-unslop/SKILL.md) | 文本去 AI 化与润色 |

## 工程原则与工作流程

这两部分是总控的内部指引，不能当作独立技能调用，完整目录见对应总览页：

- **[工程原则总览](oin-mode/principles.md)**：10 条核心原则（如检验前提、先做减法、边界处理、修复根因、证明结果有效）。
- **[工作流程总览](oin-mode/workflows.md)**：14 个场景流程（如调查比较、重构、缺陷修复、功能开发、性能优化、现场观测、多阶段计划、安全暂停与会话恢复）。

## 维护与验证

在仓库根目录使用 Node.js 18 或更高版本，无需安装 npm 包。

| 命令 | 用途 |
|---|---|
| `node scripts/lint-skills.mjs` | 只读检查技能注册、调用策略、索引、空技能调用用法提示和内部链接 |
| `node scripts/sync-skill-tables.mjs` | 以 `oin-mode/SKILL.md` 技能选择表为唯一来源，同步本页技能列表（加 `--check` 只读校验） |
| `node tests/regression.mjs` | 在隔离环境中运行脚本回归测试 |
| `node oin-setup/scripts/install-rules.mjs --check` | 只读检查各平台全局规则文件的安装状态与目标路径 |

空技能调用用法提示统一维护在 [usage.md](oin-setup/references/usage.md) 中，各 `SKILL.md` 不再保留内联 `**仅查看用法**` 行。回归测试中的 Bash 用例可通过 `OIN_BASH` 指定路径；未安装 PowerShell 7.2+（`pwsh`）时，相关用例会自动跳过并打印 `SKIP`。修改调用条件后，另按[宿主验证清单](tests/host-verification.md)核对实际调用行为。

## 灵感来源

OIN 的设计参考了土豆姐（Poteto）分享的提示词，详见 [pstack 项目介绍](https://github.com/cursor/plugins/tree/main/pstack)。
