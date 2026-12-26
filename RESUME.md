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

## CampusHub — 校园综合服务平台（Django 课程项目）

**技术栈：** Python 3.13、Django 5.2、SQLite / MySQL、Pillow、服务端模板、手写 CSS

**项目链接：** https://github.com/Cwzsw-all/campushub

**项目简介：**  
基于 Django 5.2 的校园服务平台，包含院系与师生档案管理、服务建议板（带办理状态流转与历史留痕）、校园视角（图片发布、评论、点赞与收藏）四个模块，可本地一键运行。

**核心工作：**

- 设计四个 Django 应用（`core` / `accounts` / `suggestions` / `campusview`）及数据模型，使用迁移管理表结构变更。
- 实现建议工单状态机 `待处理 → 处理中 → 已办结`：非法跳转在视图层拒绝，每次流转写入 `SuggestionAction`，办结必须填写处理结果。
- 封装 `staff_required` 权限装饰器（未登录跳登录、非管理员返回 403），并支持「建议管理员」用户组参与办理。
- 用 `transaction.atomic()` 包裹跨表写入、捕获 `IntegrityError` 返回友好提示；`PhotoReaction` 通过数据库唯一约束防止重复点赞/收藏；院系删除使用 `PROTECT` 防止误删关联档案。
- 照片列表使用条件聚合 `Count(filter=Q(...))` 与批量查询，避免模板内 N+1 查询。
- 将数据库连接、密钥、调试开关改为环境变量驱动，默认 SQLite 开箱即用，可切换 MySQL。

**项目成果：**

- 仓库公开 78 个文件（源码 + 截图 + README），`manage.py check` 无告警，全新 SQLite 库迁移成功，五个主要页面在本地开发服务器实测返回 200 并完成截图。

---

## 星盒 STARBOX（Starship Graybox）— Unity 太空舰队射击 / 空间站经营原型（个人项目）

**技术栈：** Unity 2022.3（内置渲染管线）、C#、OnGUI、ShaderLab、JSON 数据驱动、WebGL、Git

**项目链接：** https://github.com/Cwzsw-all/starship-graybox

**项目简介：**  
从纯灰盒（图元拼接）起步的太空舰队射击与空间站经营原型，逐步迭代为包含多舰型、武器与敌舰 AI、僚机编队指挥、空间站建造、行星探索、剧情分支、存档、键位重绑定与移动端触控适配的可玩版本。

**核心工作：**

- 编写 110 个运行时 C# 脚本（约 2.4 万行），覆盖飞行控制、武器与弹道对象池、敌舰 AI 与波次、3 槽僚机编队指挥、经济与改造、空间站建造、行星分层渲染与扫描知识、三幕剧情与决策卡、存档与输入重绑定。
- 编写 25 个编辑器管线脚本（约 4,500 行），实现程序化场景搭建、资产导入后处理、WebGL 打包、舰型与行星资源装配。
- 编写 7 个自定义 Shader（行星表面 / 云层 / 环 / 大气、星云、Bloom、SkySphere），并用 18 个 JSON 文件做数据驱动配置。
- 完成 WebGL 与移动端适配：虚拟摇杆与触摸层、强制横屏、CJK 字体打包、触摸命中校准、指针锁；通过浏览器注入原生 `TouchEvent` 复现并修复「恒开火」「菜单空白」等缺陷。
- 采用报告驱动开发：每个阶段输出基线、验收或复盘文档，记录问题、根因、修复与可复现命令。

**项目成果：**

- 公开仓库收录 333 个文件：源码、7 个 Shader、18 个数据配置、14 份设计 / 验收 / 复盘文档、12 张实机截图与设计 / 概念图；已完成软件著作权申请材料准备（材料本身不公开）。

---

## 英文简历版（可选）

**debao AI Workbench — Personal AI Workbench (Personal Project)**  
*Node.js, SSE, OpenAI-compatible gateway, QQ bridge, multi-agent orchestration, Three.js, Windows ops*

- Built a local-first AI workbench integrating multi-provider gateway, web panel, QQ bot, mobile remote dashboard, tool routing, knowledge base and watchdog/backup.
- Designed a file-driven multi-agent orchestrator with role contracts, approval gates, bounded rework rounds and stale-result protection; produced a verified Three.js 3D scene via planner → coder → reviewer → fix → verifier.
- Debugged a web-search routing failure caused by knowledge-base shortcut hijacking and Chinese query tokenization; added intent detection, planner override and query rewriting, verified with regression cases.
- Benchmarked and retired local 4B/9B LLMs on a CPU-only laptop, migrated chat/vision to gateway, freed ~20GB disk, and retained voice wake/ASR components.

**CampusHub — Django Campus Service Platform (Course Project)**  
*Python, Django 5.2, SQLite/MySQL, Pillow, server-side templates*

- Built four Django apps covering department & profile management, a suggestion board with a strict pending → processing → done state machine and action history, and a campus photo feed with likes/favorites.
- Added a `staff_required` permission decorator, atomic cross-table writes with `IntegrityError` handling, DB unique constraints for reactions, `PROTECT` foreign keys, and aggregate queries to avoid N+1.

**STARBOX / Starship Graybox — Unity Space Fleet Shooter & Station Builder Prototype (Personal Project)**  
*Unity 2022.3, C#, OnGUI, ShaderLab, JSON-driven data, WebGL*

- Developed 110 runtime C# scripts (~24k lines) and 25 editor pipeline scripts (~4.5k lines) covering flight, weapons with projectile pooling, enemy AI and waves, 3-slot wingman command, economy/refit, station building, planet exploration, branching story, save system and key rebinding.
- Wrote 7 custom shaders (planet surface/cloud/ring/atmosphere, nebula, bloom, sky sphere), drove content with 18 JSON data files, and adapted the build to WebGL/mobile touch input; documented each milestone with design, acceptance and postmortem reports.

---

## 面试可讲点

1. 为什么多代理要用状态机和产物契约，而不是让模型自由聊天？
2. 如何防止代理误判“已验证通过”？如何校验旧结果？
3. 搜索路由为什么会被本地知识库劫持？怎么设计兜底与回归用例？
4. 本地模型什么情况下值得保留？如何用数据做退役决策？
5. 个人项目涉及账号/密钥/设备时，如何做安全边界与脱敏？
6. 建议板的工单状态机为什么放在视图层校验而不是只靠前端？如何保证流转历史可追溯？
7. Unity 项目里为什么坚持 OnGUI + 内置管线？WebGL 移动端适配踩过哪些坑（CJK 字体、触摸命中、强制横屏）？
8. 一个 2.4 万行的单人项目如何用「报告驱动」控制复杂度、避免回归？
