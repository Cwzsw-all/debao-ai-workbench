# 多代理不是聊天：用角色关卡和产物契约跑通一个 3D 场景

> 建议发布平台：掘金 / 知乎  
> 标签：AI Agent、多代理、工程化、Three.js、代码审查

## 问题

很多“多代理”项目只是几个角色互相聊天：  
planner 说一堆，coder 写一点，reviewer 夸两句，最后没人知道到底交付了什么。

我想要的是：**能推进、能验收、能返工、能回滚**的流程。

## 设计：文件驱动的状态机

每个角色有明确的写目录和产物：

| 角色 | 产物 | next |
|---|---|---|
| planner | `plan.md` + `result.json` | `await_confirm` |
| coder_a | `index.html` + `notes.md` + `result.json` | `reviewer` |
| reviewer | `review.md` + `result.json` | `pass→debao` / `needs_fix→coder_a_round2` |
| coder_a_round2 | 修复后的 `index.html` + `fix_round2.md` + `result.json` | `reviewer` |
| debao | `verify/report.md` + `verify/result.json` | `await_confirm` |

调度器做四件事：

1. 校验角色产物是否存在；
2. 读取 `result.json` 的 `next`；
3. 处理关卡（`await_confirm`）与返工上限（`maxRounds`）；
4. 等待结果时校验修改时间与角色，避免误采纳旧文件。

## 真实跑一遍：pilot-001

任务：用豆包客户端本地工作模式，按角色分工完成一个最小可运行的 3D 建筑地形场景网页。

过程：

1. **planner**：输出 202 行方案（地形、9 栋建筑、树石 InstancedMesh、天空、雾、阴影、指针锁定、AABB 碰撞、HUD），停在 `await_confirm`。
2. **coder_a**：首版 463 行，静态检查通过，但明确声明“未浏览器实跑”。
3. **reviewer 第 1 轮**：判 `needs_fix`，发现两个重要问题：
   - 阴影相机缺少 `updateProjectionMatrix()`，画面实际没有阴影；
   - 指针锁定 Promise 拒绝未捕获，Esc 后可能产生未捕获错误。
4. **coder_a_round2**：修复 2 条重要问题 + 6 条建议，代码收敛到 494 行。
5. **reviewer 复审**：`pass`。
6. **debao 验证**：
   - 本地 HTTP 服务只监听 `127.0.0.1`；
   - `index.html` 与 `three.module.js` 均 HTTP 200；
   - 未捕获异常 0、`console.error` 0；
   - 22 张截图，约 75 FPS；
   - W/方向键约 6.0 m/s，Shift 约 11.1 m/s，空格跳跃 +0.93m，R 回到出生点；
   - 贴地误差 ≤1.5cm，AABB 在 `x=-7.6` 挡住建筑；
   - 两次刷新截图 MD5 一致（固定种子可复现）。
7. **await_confirm**：人工确认后复制到 `deliverables/`。

## 为什么这样有效

- **契约优先**：先定义产物和 `next`，再写提示词；
- **关卡必须有**：方案和最终交付必须人工确认；
- **返工有限制**：避免无限循环；
- **证据落文件**：命令输出、行号、截图、HTTP 状态都写入产物；
- **验证角色独立**：reviewer 不能改代码，verifier 不能改实现。

## 代码与演示

- 调度器代码：`debao-ai-workbench/src/orchestrator.mjs`
- 3D 场景演示：`multi-agent-3d-scene`

如果你也在做多代理，建议先别追求“角色多”，先把**产物契约、关卡、返工上限、验证证据**这四件事做扎实。
