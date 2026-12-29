# OIN ·

**让 AI 陪你讨论想法，协助你做出决策，动手实现目标，并用实际结果证明一切。**

## 目录

- [安装说明](#安装说明)
- [快速开始](#快速开始)
- [运行机制](#运行机制)
- [工程原则](#工程原则)
- [工作流程](#工作流程)
- [技能列表](#技能列表)
- [维护技能](#维护技能)
- [其他平台](#其他平台)
- [灵感来源](#灵感来源)

## 安装说明

用 Codex 打开仓库根目录，将 OIN 安装到用户级技能目录。保留仓库的相对目录结构，跳过私有配置，覆盖已有文件前先确认。

在其他项目中新开会话，输入 `$` 并确认能选到 `oin-mode`。

## 快速开始

- **启动总控**　在同一条消息中选择 `$oin-mode` 并写明任务目标。
- **独立调用**　从[技能列表](#技能列表)选择专项技能并说明需求。单独调用专项技能不会启动总控。
- **查看用法**　只发送技能调用名即可查看帮助。查看帮助不会暂停或切换任务。
- **切换与延续**　普通消息延续当前任务。再次调用 `$oin-mode` 并给出目标会开启新任务，即使目标相同。恢复旧任务时直接指明要恢复的任务。

### 可选设置

`$oin-setup` 可管理[全局回复偏好](oin-setup/references/communication.md)、[全局技能用法说明](oin-setup/references/usage.md)和子代理设置。初始化或更新规则会写入本机全局 `AGENTS.md`（独立区块 `OIN:communication` / `OIN:usage`），影响后续会话。如需“仅调用技能名时只展示用法并停止”，请先手动执行 `$oin-setup 初始化用法规则`。子代理的模型和推理强度只影响之后新派发的子代理。

## 运行机制

- **技能调度**　27 个技能默认都需显式调用。总控按[技能选择表](oin-mode/SKILL.md#技能选择表)查阅专项指引。只有获得委派授权且环境支持时才使用子代理。
- **执行深度**　简单定位通常用 Lite，常规开发用 Standard，跨模块契约或高风险操作用 Deep。检查范围扩大不会增加操作权限。
- **权限与验证**　新任务独立确认范围和权限。允许修改本地文件不代表允许提交、部署或操作设备。交付时区分通过、失败、未执行和无法判定，详见[强制执行规则](oin-mode/SKILL.md#强制执行规则)和[验收与证据](oin-mode/references/evidence.md)。

## 工程原则

[工程原则总览](oin-mode/principles.md)说明各项原则的适用条件。

| 工程原则 | 核心思想 |
|---|---|
| [检验共同前提](oin-mode/principles/attack-the-premise.md) | 多种方案在同一处失败时，先验证共同假设 |
| [添加前先做减法](oin-mode/principles/subtract-before-you-add.md) | 先考虑复用或简化现有实现 |
| [用数据结构表达业务规则](oin-mode/principles/model-the-domain.md) | 用数据模型和状态机表达合法关系与变化 |
| [在系统边界处理输入与错误](oin-mode/principles/boundary-discipline.md) | 在输入和模块边界校验数据、处理错误 |
| [用类型系统约束错误](oin-mode/principles/type-system-discipline.md) | 用类型区分含义、单位和状态，运行时补足必要检查 |
| [证明结果有效](oin-mode/principles/prove-it-works.md) | 按验收条件验证实际产物和行为 |
| [修复根因](oin-mode/principles/fix-root-causes.md) | 追溯错误最早出现的位置并从源头修复 |
| [按可验证单元安排工作](oin-mode/principles/sequence-verifiable-units.md) | 将复杂改动拆成可独立验证的步骤 |
| [解释测量结果](oin-mode/principles/explain-the-number.md) | 核对工作量、计时范围、瓶颈和测量波动 |
| [将重复教训固化到工程结构中](oin-mode/principles/encode-lessons-in-structure.md) | 用设计、类型约束或自动检查预防重复错误 |

## 工作流程

总控按任务选择以下 [14 个工作流程](oin-mode/workflows.md)。这些流程是内部指引，不能当作独立技能调用。

| 工作流程 | 适用场景 |
|---|---|
| [调查与方案比较](oin-mode/playbooks/investigation.md) | 理解代码、追溯设计原因、分析故障或比较方案 |
| [重构](oin-mode/playbooks/refactoring.md) | 保持对外行为不变，简化代码结构 |
| [缺陷修复](oin-mode/playbooks/bug-fix.md) | 修复原本应该正常的行为 |
| [功能开发](oin-mode/playbooks/feature.md) | 新增功能或有意改变现有行为 |
| [原型验证](oin-mode/playbooks/prototype.md) | 用一次小实验解决争议 |
| [单次性能优化](oin-mode/playbooks/perf-issue.md) | 解决一次性能回退或明确的性能瓶颈 |
| [持续优化](oin-mode/playbooks/hillclimb.md) | 围绕目标持续调优 |
| [历史证据分析](oin-mode/playbooks/trace-forensics.md) | 仅凭已有日志、波形、性能采样、堆快照或崩溃转储诊断异常 |
| [现场观测](oin-mode/playbooks/runtime-forensics.md) | 已有证据不足，需要观察运行中的系统来检验故障原因 |
| [多阶段计划](oin-mode/playbooks/multi-phase-plan.md) | 大改动想分阶段做 |
| [自主执行](oin-mode/playbooks/autonomous-run.md) | 明确授权总控持续推进一项有结束条件的任务 |
| [安全暂停](oin-mode/playbooks/pause-safely.md) | 现在需要停手 |
| [会话恢复](oin-mode/playbooks/session-pickup.md) | 换会话后接着做 |
| [编写与修改技能](oin-mode/playbooks/authoring-a-skill.md) | 把重复操作整理成技能 |

## 技能列表

### 核心管理

| 技能 | 用途 |
|---|---|
| [`$oin-mode`](oin-mode/SKILL.md) | 统筹工程任务，按需选择流程和技能，核对交付结果 |
| [`$oin-setup`](oin-setup/SKILL.md) | 管理全局规则（回复偏好 + 空技能调用用法提示，自动调用脚本）及子代理增删查改与模型偏好 |

### 需求分析

| 技能 | 用途 |
|---|---|
| [`$oin-user`](requirements/oin-user/SKILL.md) | 探索遗漏、比较方案、讨论并确认需求 |
| [`$oin-sharpen`](requirements/oin-sharpen/SKILL.md) | 把想法整理成提示词 |

### 软件工程

| 技能 | 用途 |
|---|---|
| [`$oin-architect`](engineering/oin-architect/SKILL.md) | 比较架构方案，设计模块边界、接口契约和状态归属 |
| [`$oin-figure-it-out`](engineering/oin-figure-it-out/SKILL.md) | 没有现成流程时，自主规划并验证复杂任务 |
| [`$oin-blast-radius`](engineering/oin-blast-radius/SKILL.md) | 找出改动会影响哪些功能，评估连锁风险和回退方式 |
| [`$oin-interrogate`](engineering/oin-interrogate/SKILL.md) | 用反例挑战设计，复核疑似缺陷 |
| [`$oin-tdd`](engineering/oin-tdd/SKILL.md) | 用失败测试复现问题，再验证修复 |
| [`$oin-benchmark-checklist`](engineering/oin-benchmark-checklist/SKILL.md) | 设计基准测试，判断性能差异是否可信 |
| [`$oin-create-verification-skill`](engineering/oin-create-verification-skill/SKILL.md) | 为项目创建可复用的验证技能，按真实用户操作检查功能并采集证据 |

### 学习与教学

| 技能 | 用途 |
|---|---|
| [`$oin-how`](learning/oin-how/SKILL.md) | 探索陌生项目，理解系统架构、模块职责和运行机制 |
| [`$oin-why`](learning/oin-why/SKILL.md) | 根据历史记录追溯代码演变、设计动机和技术取舍 |
| [`$oin-teach`](learning/oin-teach/SKILL.md) | 学懂技术概念，用专业术语准确表达 |

### 工程治理

| 技能 | 用途 |
|---|---|
| [`$oin-show-me-your-work`](quality/oin-show-me-your-work/SKILL.md) | 记录长任务中的关键决策、理由、验证证据和未决事项，方便复核 |
| [`$oin-reflect`](quality/oin-reflect/SKILL.md) | 从协作经历中提炼可复用的经验，提出技能改进建议 |
| [`$oin-correct`](quality/oin-correct/SKILL.md) | 防止同类工程错误再次发生 |

### 技术写作

| 技能 | 用途 |
|---|---|
| [`$oin-technical-writing`](writing/oin-technical-writing/SKILL.md) | 编写和审阅技术文档，消除操作说明中的歧义 |
| [`$oin-unslop`](writing/oin-unslop/SKILL.md) | 中英文文本去 AI 化与润色 |

### 嵌入式工程

| 技能 | 用途 |
|---|---|
| [`$oin-firmware-architect`](embedded/oin-firmware-architect/SKILL.md) | 设计固件分层、启动顺序和资源归属，评估资源预算与故障恢复方案 |
| [`$oin-debug`](embedded/oin-debug/SKILL.md) | 诊断嵌入式故障，区分可能原因并定位根因 |
| [`$oin-review`](embedded/oin-review/SKILL.md) | 只读审查固件和驱动 |
| [`$oin-verification`](embedded/oin-verification/SKILL.md) | 安排构建、仿真和板级验收 |
| [`$oin-c-cpp`](embedded/oin-c-cpp/SKILL.md) | 检查类型、对象寿命和未定义行为 |
| [`$oin-hardware`](embedded/oin-hardware/SKILL.md) | 辅助板级移植，对照原理图和芯片资料排查固件配置问题 |
| [`$oin-rtos`](embedded/oin-rtos/SKILL.md) | 分析中断与任务协作、调度和实时性，排查竞态、死锁与优先级反转 |
| [`$oin-memory`](embedded/oin-memory/SKILL.md) | 核算内存布局与占用，排查泄漏、碎片、DMA 访问和缓存一致性问题 |

## 维护技能

在仓库根目录使用 Node.js 18 或更高版本，无需安装 npm 包。

| 命令 | 用途 |
|---|---|
| `node scripts/lint-skills.mjs` | 只读检查技能注册、调用策略、索引、全局用法规则和引用 |
| `node tests/regression.mjs` | 在隔离环境中运行脚本回归测试 |

技能用法说明统一维护在[全局技能用法说明](oin-setup/references/usage.md)中，各 `SKILL.md` 不再保留内联 `**仅查看用法**` 行。回归测试需要 PowerShell 7.2+ 和 Bash。Windows 可通过 `OIN_BASH` 指定 Bash 路径。修改调用条件后，另按[宿主验证清单](tests/host-verification.md)检查实际调用行为。

## 其他平台

OIN 默认按 Codex 配置，并已兼容 Antigravity（反重力）。迁移到其他平台时请在独立副本中适配技能发现、工具调用、权限和脚本环境，保留相对引用并跳过私有配置。安装后分别验证总控和独立技能入口。

| 适配项 | Codex | Antigravity（反重力） |
|---|---|---|
| 技能目录 | `~/.codex/skills/` | `~/.gemini/config/skills/` |
| 调用方式 | `$oin-*` | `/oin-*` |
| 全局规则 | `~/.codex/AGENTS.md` | `~/.gemini/config/AGENTS.md`（由 `install-rules.mjs` / `install-rules.cmd` 统一管理，亦支持 `~/.claude/CLAUDE.md`） |
| 子代理工具 | `spawn_agent` / `followup_task` / `list_agent_models` | `invoke_subagent` / `send_message` / `manage_subagents`（固定模型预设） |

## 灵感来源

OIN 的设计参考了土豆姐（Poteto）分享的提示词，详见 [pstack 项目介绍](https://github.com/cursor/plugins/tree/main/pstack)。
