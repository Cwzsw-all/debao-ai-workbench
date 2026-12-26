# 多代理调度器：角色关卡与产物契约

## 背景

“让多个 AI 角色协作”很容易停留在提示词层面：几个角色互相聊天，但没有产物、没有验收、没有失败处理。  
de宝 的多代理调度器把它做成一个**文件驱动的状态机**：

- 每个角色有明确的写目录和产物清单；
- 每个角色必须写 `result.json`，给出 `status`、`next`、证据；
- 调度器校验产物是否存在，读取 `next` 推进；
- 方案节点和最终节点必须 `await_confirm`；
- 返工有最大轮数；
- 等待结果时校验修改时间与角色，避免误采纳上一轮旧文件。

## 角色定义（示例）

```json
{
  "taskId": "pilot-001",
  "roles": [
    {
      "id": "planner",
      "prompt": "prompts/planner.md",
      "writeDirs": ["agents/planner"],
      "outputs": ["agents/planner/plan.md", "agents/planner/result.json"],
      "next": "await_confirm"
    },
    {
      "id": "coder_a",
      "prompt": "prompts/coder_a.md",
      "writeDirs": ["agents/coder_a"],
      "outputs": ["agents/coder_a/index.html", "agents/coder_a/notes.md", "agents/coder_a/result.json"],
      "next": "reviewer"
    },
    {
      "id": "reviewer",
      "prompt": "prompts/reviewer.md",
      "writeDirs": ["agents/reviewer"],
      "outputs": ["agents/reviewer/review.md", "agents/reviewer/result.json"],
      "next": "debao",
      "nextOnNeedsFix": "coder_a_round2"
    },
    {
      "id": "coder_a_round2",
      "prompt": "prompts/coder_a_round2.md",
      "writeDirs": ["agents/coder_a"],
      "outputs": ["agents/coder_a/index.html", "agents/coder_a/fix_round2.md", "agents/coder_a/result.json"],
      "next": "reviewer",
      "maxRounds": 2
    },
    {
      "id": "debao",
      "prompt": "prompts/debao.md",
      "writeDirs": ["verify"],
      "outputs": ["verify/report.md", "verify/result.json"],
      "next": "await_confirm"
    }
  ]
}
```

## 状态流转

```mermaid
stateDiagram-v2
    [*] --> planner
    planner --> await_confirm: plan 完成
    await_confirm --> coder_a: 人工确认
    coder_a --> reviewer
    reviewer --> debao: pass
    reviewer --> coder_a_round2: needs_fix
    coder_a_round2 --> reviewer: 返工完成
    reviewer --> await_confirm: blocked
    debao --> await_confirm: 验证完成
    await_confirm --> [*]: 验收交付
```

## 调度器实现要点

- `--task <id>` 或 `--task-dir <path>` 指定任务；
- `--worker print`：只打印下一个角色提示词，适合人工发送；
- `--worker command --worker-cmd <cmd>`：调用外部发送命令，自动推进；
- `--loop`：连续推进直到 `await_confirm` / `blocked` / `done`；
- `--dry-run`：只预演，不写状态；
- `--status` / `--json`：查看状态；
- `--confirm` / `--confirm-to`：人工确认关卡；
- `--timeout` / `--poll` / `--max-steps`：超时与轮询控制；
- 状态文件：`.orchestrator/state.json`、`events.jsonl`、`outbox/`、`lock.json`。

核心代码见 [`src/orchestrator.mjs`](../src/orchestrator.mjs)。

## 真实案例：pilot-001

任务：用豆包客户端本地工作模式，按角色分工完成一个最小可运行的 3D 建筑地形场景网页。

结果：

- planner 输出方案并停在 `await_confirm`；
- coder_a 首版 463 行；
- reviewer 第 1 轮判 `needs_fix`，发现阴影相机缺少 `updateProjectionMatrix()`、指针锁定 Promise 拒绝未捕获；
- coder_a_round2 修复 2 条重要问题和 6 条建议，代码收敛到 494 行；
- reviewer 复审 `pass`；
- debao 实跑验证：HTTP 200、0 未捕获异常、0 console.error、22 张截图、约 75 FPS、碰撞/跳跃/贴地/重载可复现；
- 最终复制到 `deliverables/`，任务结束。

演示仓库：[multi-agent-3d-scene](https://github.com/Cwzsw-all/multi-agent-3d-scene)。

## 经验

1. **契约优先**：先定义产物与 `next`，再写提示词。
2. **关卡必须有**：方案与交付必须人工确认，不能让代理自己“验收通过”。
3. **返工要有限制**：`maxRounds` 防止无限循环。
4. **证据要落文件**：命令输出、行号、截图、HTTP 状态都写进产物。
5. **旧结果防护**：等待新 `result.json` 时必须校验时间与角色，避免拿上一轮结果误推进。
