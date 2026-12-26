# 简历项目描述（可直接使用）

## de宝 AI Workbench — 个人 AI 工作台（个人项目）

**技术栈：** Node.js（ESM）、HTTP/SSE、OpenAI 兼容网关、QQ 桥接、HTML/CSS/JS、Three.js、Windows 守护脚本、多代理调度

**项目链接：** https://github.com/Cwzsw-all/debao-ai-workbench

**项目简介：**  
从 0 搭建本地优先的个人 AI 工作台，聚合多家模型与工具，支持 Web 面板、QQ 机器人、手机远程看板、多代理任务调度、联网搜索、知识库与守护备份；后期完成本地大模型评测与退役迁移，统一走网关。

**核心工作：**

- 设计多模型网关与路由层，支持 OpenAI 兼容接口、SSE 流式输出、失败回退、预算与超时控制；将聊天、任务、看图、摄像头统一接入网关。
- 实现多代理调度器：以 `roles.json` 定义角色写目录/产物/关卡，以 `result.json` 的 `next` 自动推进；支持 `planner → coder → reviewer → fix → verifier`、`await_confirm` 人工确认、返工最大轮数与旧结果防护。
- 实现 QQ 桥接与远程看板：支持文字/图片理解、按未读消息动态挂载工具（从 80+ 收敛到 16 个）、Token 鉴权、Host 白名单、MJPEG 屏幕流与守护备份。
- 排查并修复联网搜索路由故障：定位本地知识库快捷匹配劫持联网意图、Bing 对中文长句只取首词的问题；增加联网意图识别、规划器兜底与查询改写，使“去网上查”正确走联网研究，同时保留本地知识库查询。
- 完成本地 4B/9B 模型基准测试与退役：基于纯 CPU 基准数据（短答约 13~14 tok/s、长提示冷启动约 25s、前缀缓存命中约 188ms）决定迁移到网关，释放约 20GB 磁盘；保留语音唤醒/ASR 组件。

**项目成果：**

- 3D 场景子项目由多代理流程真实产出：首版 463 行 → reviewer 发现阴影相机未更新投影矩阵等缺陷 → 返工修复 → 复审通过 → 真实浏览器验收（0 未捕获异常、0 console.error、22 张截图、约 75 FPS、碰撞/跳跃/贴地/重载验证）。
- 公开仓库包含架构文档、脱敏调度器代码、故障复盘与演示项目，可作为工程能力与文档能力的证明。

---

## 英文简历版（可选）

**debao AI Workbench — Personal AI Workbench (Personal Project)**  
*Node.js, SSE, OpenAI-compatible gateway, QQ bridge, multi-agent orchestration, Three.js, Windows ops*

- Built a local-first AI workbench integrating multi-provider gateway, web panel, QQ bot, mobile remote dashboard, tool routing, knowledge base and watchdog/backup.
- Designed a file-driven multi-agent orchestrator with role contracts, approval gates, bounded rework rounds and stale-result protection; produced a verified Three.js 3D scene via planner → coder → reviewer → fix → verifier.
- Debugged a web-search routing failure caused by knowledge-base shortcut hijacking and Chinese query tokenization; added intent detection, planner override and query rewriting, verified with regression cases.
- Benchmarked and retired local 4B/9B LLMs on a CPU-only laptop, migrated chat/vision to gateway, freed ~20GB disk, and retained voice wake/ASR components.

---

## 面试可讲点

1. 为什么多代理要用状态机和产物契约，而不是让模型自由聊天？
2. 如何防止代理误判“已验证通过”？如何校验旧结果？
3. 搜索路由为什么会被本地知识库劫持？怎么设计兜底与回归用例？
4. 本地模型什么情况下值得保留？如何用数据做退役决策？
5. 个人项目涉及账号/密钥/设备时，如何做安全边界与脱敏？
