# de宝 AI Workbench

> 一个本地优先的个人 AI 工作台：多模型网关、QQ 桥接、Web 面板、多代理任务调度、联网搜索与工具调用。
> 本仓库是脱敏后的作品集与技术文档，不包含密钥、QQ 配置、聊天记录或生产数据。

![Node.js](https://img.shields.io/badge/Node.js-ESM-339933?logo=node.js&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-r160-000000?logo=three.js&logoColor=white)
![Windows](https://img.shields.io/badge/Windows-10%2F11-0078D4?logo=windows&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green)

## 项目简介

de宝 是我长期迭代的个人 AI 工作台，目标不是“再做一个聊天框”，而是把**模型、工具、记忆、任务、设备**接到一个可控的本地系统里：

- **多模型网关**：聚合多家免费/云端模型，支持 OpenAI 兼容接口、流式输出、失败回退与预算控制。
- **QQ 桥接**：把 QQ 私聊/群聊接入 AI，支持文字、图片/视频帧理解、工具调用和按话题裁剪工具列表。
- **Web 面板**：对话、任务型工具路由、图片/摄像头理解、模型状态与健康检查。
- **多代理调度器**：`planner → coder → reviewer → fix → verifier` 的角色关卡与产物契约，自动推进任务。
- **工程化运维**：守护进程、手机远程看板、Token 鉴权、Host 白名单、灵魂备份与回滚。
- **搜索与路由治理**：修复“本地知识库劫持联网意图”和搜索引擎中文长句分词问题。

> 说明：由于项目涉及个人账号、密钥、聊天记录和设备控制，本仓库只公开架构文档、脱敏代码样例与工程案例；完整系统在本地私有运行。

## 核心能力

| 模块 | 作用 | 关键技术 |
|---|---|---|
| Gateway | 统一模型入口、路由、回退、研究/知识库接口 | Node.js、OpenAI-compatible、SSE、预算控制 |
| Panel | 对话、任务路由、图片/摄像头、健康检查 | 原生 HTML/CSS/JS、SSE、工具循环 |
| QQ Bridge | QQ 消息接入、工具裁剪、远程看板 | Node.js、按需工具集、Token/Host 校验 |
| Orchestrator | 多角色任务自动推进、关卡审批、返工上限 | 文件契约、状态机、事件日志 |
| Guard | 守护面板/网关、定时备份 | Windows 进程管理、单实例锁 |
| Local Model Ops | 本地模型评测、部署、退役与迁移 | llama.cpp / LM Studio、基准测试 |

## 架构总览

```mermaid
flowchart TD
    U[用户] --> P[Web 面板]
    U --> Q[QQ / 手机看板]
    P --> G[de宝 网关]
    Q --> B[QQ 桥接]
    B --> G
    G --> M1[免费模型池]
    G --> M2[豆包 / 云端模型]
    G --> R[联网研究 / 搜索层]
    G --> K[本地知识库 / 记忆]
    G --> T[工具与 MCP]
    O[多代理调度器] --> W[Worker / 子代理]
    W --> A[任务目录产物]
    GD[Guard 守护] --> P
    GD --> G
```

更详细的组件说明见 [docs/architecture.md](docs/architecture.md)。

## 工程案例

- [多代理调度器：角色关卡与产物契约](docs/multi-agent-orchestrator.md)  
  如何用 `roles.json` + `result.json` 把“多个 AI 角色协作”做成可推进、可验证、可回滚的状态机。
- [搜索路由排障：知识库劫持与中文查询优化](docs/search-routing-case-study.md)  
  一次真实故障的根因分析：为什么用户说“去网上查”，系统却走了本地知识库，以及为什么 Bing 会返回免费小游戏。
- [本地大模型退役记](docs/local-model-retirement.md)  
  从本地 4B/9B 到网关优先：基准数据、迁移过程、成本取舍与经验。
- [安全与隐私边界](docs/security-and-privacy.md)  
  本地服务、Token、Host 白名单、审批、密钥隔离与公开脱敏原则。

## 相关项目

- [multi-agent-3d-scene](https://github.com/Cwzsw-all/multi-agent-3d-scene)：由上述多代理流程实际产出的最小可运行 3D 地形场景，包含规划、实现、审查、返工和真实浏览器验收记录。
- [campushub](https://github.com/Cwzsw-all/campushub)：Django 5.2 校园综合服务平台（院系与师生档案、服务建议板工单流转、校园相册点赞收藏），含权限边界、事务与状态机设计。
- [starship-graybox](https://github.com/Cwzsw-all/starship-graybox)：Unity 2022.3 太空舰队射击 / 空间站经营原型「星盒 STARBOX」，110 个运行时 C# 脚本、自定义 Shader、数据驱动配置与 14 份设计与验收文档。

## 技术栈

- Node.js（ESM）、原生 HTTP/SSE、文件状态机
- HTML / CSS / JavaScript
- Three.js r160
- Windows 服务/守护脚本、进程管理
- 模型接入：OpenAI 兼容网关、免费模型、豆包官方 API（规划）
- 工程方法：角色关卡、产物契约、真实浏览器验证、日志与审计

## 工程亮点

1. **把“多代理”做成状态机而不是提示词聊天**  
   每个角色只能写自己的目录，必须产出 `result.json`；调度器校验产物、读取 `next`、执行关卡；返工有最大轮数；等待结果时校验修改时间与角色，避免误采纳旧结果。
2. **工具按需挂载**  
   QQ 主人私聊从“每轮挂 80+ 工具”收敛到按未读消息关键词 + 常用工具动态挂载（实测 16 个），减少工具选错和上下文浪费。
3. **真实浏览器验收**  
   3D 场景项目由 verifier 角色实际启动本地服务器、收集 HTTP 状态/控制台错误/截图/帧率/碰撞/跳跃/重载数据，而不是只看代码。
4. **本地模型理性退役**  
   用基准数据而不是感觉决策：保留语音唤醒/ASR，聊天与视觉统一迁移到网关，释放约 20GB 磁盘。
5. **安全默认值**  
   本地服务只监听 `127.0.0.1`；远程看板使用 Token + Host 白名单；高风险操作需要审批；公开文档全量脱敏。

## 目录

```text
.
├─ README.md
├─ RESUME.md                    # 可直接用于简历的项目描述
├─ src/
│  └─ orchestrator.mjs          # 多代理调度器脱敏代码
├─ docs/                        # 架构与工程案例
├─ articles/                    # 可发布到技术社区的文章草稿
└─ examples/                    # roles.json 等脱敏配置示例
```

## 本地运行（示例）

本仓库主要是文档与样例，不包含完整生产配置。调度器示例：

```bash
node src/orchestrator.mjs --task-dir examples/task-demo --dry-run
```

完整 3D 场景演示请前往 [multi-agent-3d-scene](https://github.com/Cwzsw-all/multi-agent-3d-scene)。

## License

MIT。第三方组件（如 Three.js）遵循其各自许可证。
