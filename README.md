# OIN · 用 Codex 做工程开发

你让 Codex「给项目加个登录功能」。登录页面做好了，输入正确密码也能进入首页。可退出后点一下浏览器的后退按钮，上一位用户的资料又出现了。这个功能算做完了吗？

**OIN 是一套给 Codex 使用的工程技能。它让你把一项完整的任务交给 AI，从弄清需求、读懂现有代码，到设计、实现和验证。** 日常使用的总入口叫 [`$oin-mode`](oin-mode/SKILL.md)，下文简称「总控」。

[快速开始](#快速开始) · [可选设置](#可选设置) · [自动调用](#总控怎样自动调用技能) · [登录案例](#一个登录功能的七个步骤) · [流程速查](#工作流程速查) · [质量保障](#工程质量怎么保障) · [全部技能](#技能速查) · [安装说明](#安装说明)

## 总控能帮你解决什么问题

开发中最容易遗漏的，往往是那句需求没有写出来的部分。以登录为例，总控会帮你处理四件事。

- **找到需要你决定的事。** 项目里已有哪种登录方式，可以先查代码。哪些页面应当允许游客访问，如果业务规则没写清楚，就需要你决定。
- **判断方案是否合适。** 如果项目已经接入统一账号服务，总控会先检查能否复用，说明另建一套账号体系会带来哪些维护成本。
- **发现改动会影响谁。** 修改全局登录检查，可能连原本公开的帮助页也一起拦住。总控会沿调用关系找出受影响的入口，把需要保持的旧行为也列入验证范围。
- **用实际行为验收。** 除了能否登录，还要看输错密码、登录过期、退出后再次访问等情况。哪些实际测过，哪些还缺环境，交付时分开说明。

你也可以只用其中一部分。读懂陌生项目、比较两种架构、定位一个故障或审查一次改动，都能单独交给总控。

## 快速开始

在 Codex 中打开要处理的项目，在**对话框**输入 `$`，选择 `oin-mode`，再写下目标。首次安装见[安装说明](#安装说明)。已经能选到技能就可以直接使用，无需先配置子代理或回复偏好。

第一次可以先发一条只读请求。

> $oin-mode 我想给这个项目加登录功能。先看看现有代码有哪些能复用的部分，哪些地方需要我做决定。只给建议，不改文件、不运行程序。

如果项目里没有登录功能，也没有明确的账号来源，总控可以先给出可选方案和取舍。假设你确认项目已有账号服务，想把它接入个人中心，就可以在同一对话里继续。

> $oin-mode 请复用现有账号服务，为个人中心接入登录和退出。游客仍能看帮助页，退出后不能再读取个人资料。可以修改相关代码和测试，运行本地测试。不要提交或部署。

**刚开始只学总控就够了。** 想专门讨论需求，选 `$oin-user`，它会复述理解并等你确认。只想看懂代码，选 `$oin-how`。其余技能可以按手头的问题查[技能速查](#技能速查)。

### 可选设置

[`$oin-setup`](oin-setup/SKILL.md) 用来调整回复偏好和子代理设置。单独发送 `$oin-setup` 只显示用法，不会修改配置。

- **回复偏好**　发送 `$oin-setup 检查回复规则` 查看安装状态。首次安装用 `$oin-setup 初始化回复规则`，已有版本用 `$oin-setup 更新回复规则`。这两项会将[回复偏好 · communication.md](oin-setup/references/communication.md)写入本机全局 `AGENTS.md`，影响后续会话。
- **子代理**　发送 `$oin-setup 配置子代理` 查看实习生可用的模型和推理强度，选定后才保存。设置只影响之后新派发的实习生，不会启动子代理或改变主代理。

## 总控怎样自动调用技能

**你选一次总控，总控在每一步判断该用哪项专业方法。** 当前 28 个技能都配置为显式调用。普通聊天不会自动启用整套 OIN。你选中 `$oin-mode` 后，无需再逐个点选它用到的专项技能。

总控先根据你要的结果选择[`workflows.md` · 工作流程](oin-mode/workflows.md)。工作流程规定这类任务有哪些步骤，专项技能说明其中某一步具体怎么做。即使都提到了「登录」，下面三句话也会走不同的路径。

| 你在 `$oin-mode` 后面说的话 | 选择的流程 | 哪些技能会参与 |
|---|---|---|
| 登录成功后，页面怎么知道当前用户是谁？ | [`investigation.md` · 调查与方案比较](oin-mode/playbooks/investigation.md) | 可用 `oin-how` 沿登录响应追踪到页面显示，解释现有行为 |
| 给个人中心增加登录功能 | [`feature.md` · 功能开发](oin-mode/playbooks/feature.md) | 用 `oin-architect` 明确接口和登录状态由谁管理。涉及公共接口变更时，再用 `oin-blast-radius` 检查调用方 |
| 修复退出后仍能读取个人资料的问题 | [`bug-fix.md` · 缺陷修复](oin-mode/playbooks/bug-fix.md) | 如果能在本地低成本复现，用 `oin-tdd` 先写出能暴露故障的测试，再修复和复测 |

具体到一次调用，总控会查阅[`$oin-mode` · 技能选择表](oin-mode/SKILL.md#技能选择表)，根据当前步骤找到对应的 `SKILL.md`，读完正文和必要的参考材料，按照指引处理问题，再把结果带回主流程。比如最初只打算改登录页，后来发现还得改共享接口，总控就会在修改前补做影响分析。

多项技能通常由同一个主代理执行。**调用技能不会自动启动多个 AI。** 只有获得委派授权且环境支持时，总控才会安排子代理分工，并核对它们交回的结果。

## 一个登录功能的七个步骤

下面接着第二条请求，看看总控怎样把「给个人中心接入登录」变成一项可以验收的改动。假如你只发了第一条请求，总控会在给出调查结果和建议后停下。

1. **确定怎样算完成。** 把需求写成能直接检查的行为。游客打开个人中心要先登录，登录成功后能看到自己的资料，退出后不能继续读取，帮助页始终可以公开访问。

2. **看清项目已经做了什么。** 总控可以用 `oin-how` 追踪页面入口、账号服务和资料接口，找出现有的登录检查。如果还需要决定登录后回到原页面还是统一去首页，就用 `oin-user` 和你讨论，必要时用 `oin-explore` 查找遗漏。

3. **判断改动有多大。** 解释一个现有函数通常按 Lite 处理。复用已有接口接入一个页面，可能按 Standard 处理。若发现多个应用共用一套登录状态，就要按 Deep 核对跨模块风险和恢复方案。总控会根据新证据调整深度，原有授权范围保持不变。

4. **设计方案，检查影响。** 总控用 `oin-architect` 明确谁负责保存和清除登录状态、资料请求失败时页面怎样响应。若要修改共享接口，再用 `oin-blast-radius` 查清其他页面是否依赖原来的返回结果。超出原范围的改动先提出建议。

5. **分步实现。** 在获准范围内，先让用户能从个人中心进入登录页，登录成功后返回并看到自己的资料。再处理密码错误、登录过期、退出和请求失败。每一步确认关键行为后，再推进依赖它的工作。

6. **主动找反例。** 开头提到的后退按钮就是一个验收用例。退出后如果又看到旧资料，要查清是页面显示了缓存内容，还是服务仍然返回个人数据。两种现象可能需要不同的修复。需要专门挑战设计时，可用 `oin-interrogate` 复核遗漏的路径。

7. **按最初目标交付。** 总控逐项说明哪些行为通过、哪些失败、哪些没有执行或无法判定。如果只跑过模拟测试，还没连上真实账号服务，就明确列出尚未验证的登录链路。允许本地修改和测试，也不会自动提交或部署。

## 工作流程速查

上面的七步描述总控怎样推进一次任务。下面的 [`workflows.md` · 15 个工作流程](oin-mode/workflows.md)展示了不同任务各自的处理方法。 它们由总控选用，不能当作独立技能输入。点击流程名可以查看完整步骤。

| 你的需求 | 总控选用的流程 | 它会重点做什么 |
|---|---|---|
| 弄清现状，决定选哪条路线 | [`investigation.md` · 调查与方案比较](oin-mode/playbooks/investigation.md) | 追踪真实实现，用相同标准比较候选，说明什么证据会改变建议 |
| 让代码更好维护 | [`refactoring.md` · 重构](oin-mode/playbooks/refactoring.md) | 先记录对外行为，再检查改动是否改变返回值、错误或副作用 |
| 修复原本应该正常的行为 | [`bug-fix.md` · 缺陷修复](oin-mode/playbooks/bug-fix.md) | 复现问题，定位根因，修复后重放失败用例并检查正常路径 |
| 增加新功能 | [`feature.md` · 功能开发](oin-mode/playbooks/feature.md) | 明确数据由谁管理，沿用户实际操作验证新功能和兼容性 |
| 用一次小实验解决争议 | [`prototype.md` · 原型验证](oin-mode/playbooks/prototype.md) | 先约定什么结果会改变选择，获准后做最小实验 |
| 解决一次性能回退 | [`perf-issue.md` · 单次性能优化](oin-mode/playbooks/perf-issue.md) | 记录原始表现，定位瓶颈，用相同负载复测 |
| 围绕目标持续调优 | [`hillclimb.md` · 持续优化](oin-mode/playbooks/hillclimb.md) | 约定指标和预算，逐轮比较，只保留通过回归且收益超过波动的改动 |
| 手头只有日志或采样文件 | [`trace-forensics.md` · 历史证据分析](oin-mode/playbooks/trace-forensics.md) | 还原事件顺序，指出缺失信号，不接入运行中的系统 |
| 已有材料不够，需要观察运行现场 | [`runtime-forensics.md` · 现场观测](oin-mode/playbooks/runtime-forensics.md) | 确认授权和恢复方式，控制采样干扰，结束后核对现场 |
| 大改动想分阶段做 | [`multi-phase-plan.md` · 多阶段计划](oin-mode/playbooks/multi-phase-plan.md) | 拆出依赖、验收点和回退办法，只要计划时到此为止 |
| 希望在约定范围内持续推进 | [`autonomous-run.md` · 自主执行](oin-mode/playbooks/autonomous-run.md) | 先定成功条件、资源预算和停止条件，遇阻说明原因 |
| 现在需要停手 | [`pause-safely.md` · 安全暂停](oin-mode/playbooks/pause-safely.md) | 停止新增动作，说明哪些操作仍在进行或结果未知 |
| 换会话后接着做 | [`session-pickup.md` · 会话恢复](oin-mode/playbooks/session-pickup.md) | 对照交接记录和实际文件，找到可以安全继续的位置 |
| 把重复操作整理成技能 | [`authoring-a-skill.md` · 编写与修改技能](oin-mode/playbooks/authoring-a-skill.md) | 查找已有入口，核对新指引的适用范围、引用和验证方式 |
| 想知道新版技能是否更好 | [`eval.md` · 对照评估](oin-mode/playbooks/eval.md) | 固定任务和判据，比较两个版本的真实产物、错误和副作用 |

## 工程质量怎么保障

### 10 项工程原则

[`principles.md` · 工程原则](oin-mode/principles.md)帮助总控判断一个解决办法是否可靠。以订单导出为例，下表列出了每条原则会促使它多问的一个问题。

| 原则 | 放到订单案例里怎么理解 |
|---|---|
| [`attack-the-premise.md` · 检验共同前提](oin-mode/principles/attack-the-premise.md) | 两种改写入逻辑的办法都没解决重复，数据会不会在写入前就重复了？ |
| [`subtract-before-you-add.md` · 添加前先做减法](oin-mode/principles/subtract-before-you-add.md) | 如果同一批数据被写了两次，能否去掉多余调用，省掉新的去重逻辑？ |
| [`model-the-domain.md` · 用数据结构表达业务规则](oin-mode/principles/model-the-domain.md) | 一笔订单能包含多条明细，数据结构能保留这种关系吗？ |
| [`boundary-discipline.md` · 在系统边界处理输入与错误](oin-mode/principles/boundary-discipline.md) | 外部接口返回缺失明细 ID 的记录时，在哪一步识别并报告？ |
| [`type-system-discipline.md` · 用类型系统约束错误](oin-mode/principles/type-system-discipline.md) | 订单 ID 和明细 ID 都是数字，能否让编译器发现传错参数？ |
| [`prove-it-works.md` · 证明结果有效](oin-mode/principles/prove-it-works.md) | 打开实际导出文件后，每条预期明细都恰好出现一次吗？ |
| [`fix-root-causes.md` · 修复根因](oin-mode/principles/fix-root-causes.md) | 首次产生重复的代码在哪里，为什么恰好在翻页时发生？ |
| [`sequence-verifiable-units.md` · 按可验证单元安排工作](oin-mode/principles/sequence-verifiable-units.md) | 能否先单独验证分页，再验证文件写入，最后检查完整导出？ |
| [`explain-the-number.md` · 解释测量结果](oin-mode/principles/explain-the-number.md) | 导出变快了，是查询更快，还是漏掉了一页数据？ |
| [`encode-lessons-in-structure.md` · 将重复教训固化到工程结构中](oin-mode/principles/encode-lessons-in-structure.md) | 能否增加一个跨页用例，让同类错误下次自动被测试发现？ |

### 12 条强制执行规则

[`$oin-mode` · 总控原文](oin-mode/SKILL.md#强制执行规则)按触发条件列出 12 条要求。日常使用时，可以按下面六种情况理解。只有命中相应条件才执行，同一项有效检查可以复用。

| 什么时候 | 用户能感受到的区别 |
|---|---|
| 收到消息、准备行动（1、2） | 先核对目标、范围和权限。你问进度不会被理解为批准下一阶段。 |
| 要求暂停、选用技能或流程（3、4） | 要求停手就停止新增动作。选用指引时读全必要正文，避免只看名称就执行。 |
| 方案有争议、准备写代码（5、6） | 能用小实验判别时先定判据，在获准范围内验证。写代码前先厘清数据、状态和责任归属。 |
| 排查故障、报告性能（7、8） | 用证据检验原因。比较速度时还要检查结果正确性、工作量和测量波动。 |
| 撰写交付内容、处理长任务（9、10） | 按你的要求说明结论，长任务保留决定、依据和未决项。禁止写文件时在回复中交接。 |
| 连接设备、准备交付（11、12） | 操作设备前确认目标、授权、独占和恢复条件。交付前逐项核验，编译成功只能证明构建通过。 |

你可以随时收窄范围。比如说「先停下修改，只告诉我查到了什么」。允许修改本地代码不包含提交、推送、触发远端 CI 或发布。详见[`permissions.md` · 操作权限](oin-mode/references/permissions.md)。

## 技能速查

需要专门做某件事时，可以单独选用下表中的技能。点击技能名查阅原文，或在 Codex 里选择技能后发送右侧示例。

### 核心管理

| 技能 | 什么时候用 | 示例请求 |
|---|---|---|
| [`$oin-mode`](oin-mode/SKILL.md) | 组织一次完整的任务 | 检查登录超时的原因，先给出修复方案。 |
| [`$oin-setup`](oin-setup/SKILL.md) | 查看可选设置 | 有哪些设置可以调整？ |

### 通用能力

这些能力可以用在不同技术栈中。无论是服务端接口、桌面工具还是移动应用，都可以从需求、代码、验证或文档入手。

#### 需求与讨论

| 技能 | 什么时候用 | 示例请求 |
|---|---|---|
| [`$oin-user`](requirements/oin-user/SKILL.md) | 讨论并确认需求 | 先和我讨论批量删除的规则，暂时不实施。 |
| [`$oin-explore`](requirements/oin-explore/SKILL.md) | 发现遗漏和替代方向 | 这个同步方案遇到断网或多设备编辑会怎样？ |
| [`$oin-sharpen`](requirements/oin-sharpen/SKILL.md) | 把想法整理成提示词 | 把下面的迁移要求改写成一条可执行的提示词。 |

#### 通用软件工程

| 技能 | 什么时候用 | 示例请求 |
|---|---|---|
| [`$oin-architect`](engineering/oin-architect/SKILL.md) | 设计模块、接口和状态归属 | 比较集中管理和各页面独立管理登录状态的影响。 |
| [`$oin-figure-it-out`](engineering/oin-figure-it-out/SKILL.md) | 组织复杂迁移和改造 | 把旧接口迁移拆成可独立验证的阶段，先给计划。 |
| [`$oin-blast-radius`](engineering/oin-blast-radius/SKILL.md) | 评估改动影响和回退方式 | 删除这个字段会影响哪些调用方，怎样安全回退？ |
| [`$oin-interrogate`](engineering/oin-interrogate/SKILL.md) | 主动寻找反例并复核缺陷 | 只读检查这次改动有没有遗漏取消请求的路径。 |
| [`$oin-tdd`](engineering/oin-tdd/SKILL.md) | 用失败测试复现问题，再验证修复 | 先写测试复现空列表崩溃，再修复并复测。 |
| [`$oin-benchmark-checklist`](engineering/oin-benchmark-checklist/SKILL.md) | 判断性能对比是否可靠 | 检查这两份压测报告的负载和成功率是否可比。 |
| [`$oin-create-verification-skill`](engineering/oin-create-verification-skill/SKILL.md) | 把项目验证步骤做成可复用技能 | 根据现有测试流程设计一个项目验证技能，先给方案。 |

#### 理解与教学

| 技能 | 什么时候用 | 示例请求 |
|---|---|---|
| [`$oin-how`](learning/oin-how/SKILL.md) | 追踪代码现在怎样运行 | 从搜索框输入追到结果显示，标出关键函数。 |
| [`$oin-why`](learning/oin-why/SKILL.md) | 追溯过去为什么这样设计 | 从提交记录查明当时为何引入本地缓存。 |
| [`$oin-teach`](learning/oin-teach/SKILL.md) | 结合实例解释概念 | 用搜索框讲清防抖和节流的区别。 |

#### 工程治理

| 技能 | 什么时候用 | 示例请求 |
|---|---|---|
| [`$oin-show-me-your-work`](quality/oin-show-me-your-work/SKILL.md) | 记录长任务的决策和证据 | 在回复里整理这次迁移的决定、验证结果和待办。 |
| [`$oin-reflect`](quality/oin-reflect/SKILL.md) | 复盘当前对话，改进技能 | 找出这次协作中值得保留的经验，先给修改建议。 |
| [`$oin-correct`](quality/oin-correct/SKILL.md) | 防止同类工程错误再次发生 | 多次出现漏处理错误码的问题，怎样用自动检查预防？ |

#### 文档与表达

| 技能 | 什么时候用 | 示例请求 |
|---|---|---|
| [`$oin-technical-writing`](writing/oin-technical-writing/SKILL.md) | 编写工程文档和变更说明 | 按实际改动写一份升级说明，保留兼容性限制。 |
| [`$oin-unslop`](writing/oin-unslop/SKILL.md) | 删去套话，保留技术信息 | 润色这段发布说明，保留所有数字、例外和风险。 |

### 领域专项

当前提供嵌入式工程专项技能。Android、iOS 等项目也可以使用上面的通用能力，目前没有独立的 Android 或 iOS 专项技能。后续扩展领域时，仍可沿用同一个总控入口。

#### 嵌入式工程

| 技能 | 什么时候用 | 示例请求 |
|---|---|---|
| [`$oin-firmware-architect`](embedded/oin-firmware-architect/SKILL.md) | 设计固件结构和资源分配 | 检查启动顺序和缓冲区的内存预算。 |
| [`$oin-debug`](embedded/oin-debug/SKILL.md) | 定位复位、卡死和丢帧 | 根据已有日志分析复位原因，不连接设备。 |
| [`$oin-review`](embedded/oin-review/SKILL.md) | 只读审查固件和驱动 | 检查断连时驱动是否会过早释放缓冲区。 |
| [`$oin-verification`](embedded/oin-verification/SKILL.md) | 安排构建、仿真和板级验收 | 只做本地构建，列出还需要实板确认的行为。 |
| [`$oin-c-cpp`](embedded/oin-c-cpp/SKILL.md) | 检查类型、对象寿命和未定义行为 | 这个函数返回的指针什么时候会失效？ |
| [`$oin-hardware`](embedded/oin-hardware/SKILL.md) | 核对硬件连接和寄存器配置 | 对照原理图和配置检查串口引脚。 |
| [`$oin-rtos`](embedded/oin-rtos/SKILL.md) | 分析中断、竞态和调度 | 为什么高优先级任务一直等不到锁？ |
| [`$oin-memory`](embedded/oin-memory/SKILL.md) | 分析内存、缓存和缓冲区归还 | 沿收发路径检查哪些缓冲区还在使用中。 |

## 安装说明

用 Codex 打开 OIN 项目根目录，在对话框中发送：

> 请将当前 OIN 安装到 Codex 用户级全局技能目录，跳过私有配置，覆盖前先确认，安装后验证技能能否加载。

在其他项目中新开 Codex 会话，输入 `$`，能选到 `oin-mode` 即可开始使用。回复偏好可[单独设置](#可选设置)。
