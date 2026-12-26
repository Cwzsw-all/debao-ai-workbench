#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BASE_DIR = path.dirname(fileURLToPath(import.meta.url));
const ORCH_DIR = '.orchestrator';

function usage() {
  console.log(`
自动推进角色调度器（读取 result.json 的 next，按 roles.json 关卡推进）

用法：
  node orchestrator.mjs --task <taskId> [选项]
  node orchestrator.mjs --task-dir <任务根目录> [选项]

选项：
  --task <id>            任务 ID（默认目录：debao-commander/tasks/<id>）
  --task-dir <path>      直接指定任务根目录
  --worker print|command 派发方式。print=打印提示词供人工发送（默认）；command=执行 --worker-cmd
  --worker-cmd <cmd>     command 模式下执行的命令，可读取环境变量：
                         ORCH_TASK_ID / ORCH_TASK_ROOT / ORCH_ROLE / ORCH_ROLE_NAME
                         ORCH_PROMPT_FILE / ORCH_RESULT_FILE / ORCH_SEQ / ORCH_ROUND
  --loop                 command 模式下连续推进，直到 await_confirm / blocked / done
  --timeout <秒>         等待角色 result.json 的超时，默认 1800
  --poll <毫秒>          轮询 result.json 的间隔，默认 1500
  --max-steps <n>        单次运行最多推进步数，默认 50
  --confirm              在 await_confirm 关卡确认，进入建议的下一角色
  --confirm-to <role>    确认后指定下一角色（如重试 reviewer）
  --status               只显示当前调度状态
  --json                 与 --status 一起使用，输出 JSON
  --dry-run              只预演下一步，不写状态、不派发
  --reset                重置调度状态（不删除已有产物）
  -h, --help             显示帮助
`);
}

function parseArgs(argv) {
  const opts = {
    task: null, taskDir: null, worker: 'print', workerCmd: null, loop: false,
    timeout: 1800, poll: 1500, maxSteps: 50, confirm: false, confirmTo: null,
    status: false, json: false, dryRun: false, reset: false, help: false
  };
  const valueFlags = new Set(['task', 'task-dir', 'worker', 'worker-cmd', 'timeout', 'poll', 'max-steps', 'confirm-to']);
  const boolFlags = new Set(['loop', 'confirm', 'status', 'json', 'dry-run', 'reset', 'help']);
  const keyMap = {
    'task-dir': 'taskDir', 'worker-cmd': 'workerCmd', 'max-steps': 'maxSteps',
    'confirm-to': 'confirmTo', 'dry-run': 'dryRun'
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h') { opts.help = true; continue; }
    if (!arg.startsWith('--')) throw new Error(`无法识别的参数：${arg}`);
    let key = arg.slice(2);
    let value = null;
    const eq = key.indexOf('=');
    if (eq >= 0) { value = key.slice(eq + 1); key = key.slice(0, eq); }
    if (valueFlags.has(key)) {
      if (value == null) {
        i += 1;
        if (i >= argv.length) throw new Error(`参数 --${key} 缺少值`);
        value = argv[i];
      }
      opts[keyMap[key] || key] = value;
    } else if (boolFlags.has(key)) {
      opts[keyMap[key] || key] = true;
    } else {
      throw new Error(`无法识别的参数：--${key}`);
    }
  }
  opts.timeout = Number(opts.timeout);
  opts.poll = Number(opts.poll);
  opts.maxSteps = Number(opts.maxSteps);
  if (!Number.isFinite(opts.timeout) || opts.timeout <= 0) throw new Error('--timeout 必须是正数');
  if (!Number.isFinite(opts.poll) || opts.poll < 50) throw new Error('--poll 必须 >= 50');
  if (!Number.isFinite(opts.maxSteps) || opts.maxSteps < 1) throw new Error('--max-steps 必须是正整数');
  if (!['print', 'command'].includes(opts.worker)) throw new Error('--worker 只能是 print 或 command');
  if (opts.worker === 'command' && !opts.workerCmd) throw new Error('--worker command 必须同时提供 --worker-cmd');
  return opts;
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function nowIso() {
  return new Date().toISOString();
}

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function atomicWrite(file, text) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, text, 'utf8');
  try {
    fs.renameSync(tmp, file);
  } catch {
    fs.writeFileSync(file, text, 'utf8');
    try { fs.unlinkSync(tmp); } catch {}
  }
}

function statePaths(taskDir) {
  const dir = path.join(taskDir, ORCH_DIR);
  return {
    dir,
    state: path.join(dir, 'state.json'),
    events: path.join(dir, 'events.jsonl'),
    outbox: path.join(dir, 'outbox'),
    lock: path.join(dir, 'lock.json')
  };
}

function readText(file) {
  return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
}

function loadTask(taskDir) {
  const rolesFile = path.join(taskDir, 'roles.json');
  if (!fs.existsSync(rolesFile)) throw new Error(`找不到 roles.json：${rolesFile}`);
  const cfg = JSON.parse(readText(rolesFile));
  if (!Array.isArray(cfg.roles) || cfg.roles.length === 0) throw new Error('roles.json 中没有 roles 数组');
  const roleMap = new Map();
  for (const role of cfg.roles) {
    if (!role.id) throw new Error('roles.json 存在缺少 id 的角色');
    if (roleMap.has(role.id)) throw new Error(`roles.json 角色 id 重复：${role.id}`);
    roleMap.set(role.id, role);
  }
  return { cfg, roles: cfg.roles, roleMap, taskId: cfg.taskId || path.basename(taskDir) };
}

function initialState(task, taskDir) {
  const ts = nowIso();
  return {
    version: 1,
    taskId: task.taskId,
    taskRoot: taskDir,
    status: 'ready',
    currentRole: task.roles[0].id,
    rounds: {},
    seq: 0,
    history: [],
    pending: null,
    awaitConfirm: null,
    lastError: null,
    createdAt: ts,
    updatedAt: ts
  };
}

function loadState(paths) {
  if (!fs.existsSync(paths.state)) return null;
  return JSON.parse(readText(paths.state));
}

function saveState(paths, state) {
  state.updatedAt = nowIso();
  ensureDir(paths.dir);
  atomicWrite(paths.state, JSON.stringify(state, null, 2) + '\n');
}

function logEvent(paths, event) {
  try {
    ensureDir(paths.dir);
    fs.appendFileSync(paths.events, JSON.stringify({ at: nowIso(), ...event }) + '\n', 'utf8');
  } catch {}
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function acquireLock(taskDir, paths) {
  ensureDir(paths.dir);
  if (fs.existsSync(paths.lock)) {
    try {
      const info = JSON.parse(fs.readFileSync(paths.lock, 'utf8'));
      if (info.pid && info.pid !== process.pid && isAlive(info.pid)) {
        throw new Error(`已有调度进程在运行（pid=${info.pid}），请先结束它`);
      }
    } catch (err) {
      if (String(err.message).startsWith('已有调度进程')) throw err;
    }
  }
  fs.writeFileSync(paths.lock, JSON.stringify({ pid: process.pid, startedAt: nowIso() }, null, 2), 'utf8');
  return () => {
    try {
      const info = JSON.parse(fs.readFileSync(paths.lock, 'utf8'));
      if (info.pid === process.pid) fs.unlinkSync(paths.lock);
    } catch {}
  };
}

function fileInfo(file) {
  if (!fs.existsSync(file)) return null;
  const st = fs.statSync(file);
  const text = fs.readFileSync(file, 'utf8');
  return { mtimeMs: st.mtimeMs, size: st.size, hash: sha256(text), text };
}

function resultFileFor(role) {
  const outputs = role.outputs || [];
  const found = outputs.find((o) => path.basename(o) === 'result.json');
  return found || `agents/${role.id}/result.json`;
}

function readJsonFile(file) {
  try {
    return JSON.parse(readText(file));
  } catch {
    return null;
  }
}

function readResultIfReady(taskDir, role, pending) {
  const abs = path.join(taskDir, pending.resultFile);
  const info = fileInfo(abs);
  if (!info) return null;
  const changed = pending.baselineMtimeMs == null
    ? true
    : info.mtimeMs > pending.baselineMtimeMs;
  if (!changed) return null;
  const parsed = readJsonFile(abs);
  if (!parsed || parsed.role !== role.id) return null;
  return { parsed, info };
}

function buildPrompt(task, taskDir, role, seq, roundNo) {
  const promptPath = path.join(taskDir, role.prompt);
  if (!fs.existsSync(promptPath)) throw new Error(`找不到角色提示词：${role.prompt}`);
  const body = fs.readFileSync(promptPath, 'utf8').trim();
  const writeDirs = (role.writeDirs || []).map((d) => `- ${d}`).join('\n') || '- （未声明）';
  const outputs = (role.outputs || []).map((o) => `- ${o}`).join('\n');
  const roundLine = role.maxRounds != null ? `轮次：${roundNo} / ${role.maxRounds}` : `轮次：${roundNo}`;
  return [
    `# 自动调度指令：${role.name || role.id}（${role.id}）`,
    '',
    `任务根目录：${taskDir}`,
    `任务 ID：${task.taskId}`,
    `角色 ID：${role.id}`,
    `本轮序号：${seq}`,
    roundLine,
    '',
    '只允许写入：',
    writeDirs,
    '',
    '必须产出：',
    outputs,
    '',
    `完成后必须写 ${resultFileFor(role)}，其中 role=${role.id}，next 必须符合角色规则；`,
    '到达 await_confirm 必须停下等待确认，不能自行继续。',
    '',
    '---',
    '## 角色提示词正文',
    '',
    body,
    ''
  ].join('\n');
}

function dispatch(task, taskDir, state, role, paths) {
  const seq = state.seq + 1;
  state.seq = seq;
  const roundNo = (state.rounds[role.id] || 0) + 1;
  const promptText = buildPrompt(task, taskDir, role, seq, roundNo);
  ensureDir(paths.outbox);
  const promptFile = path.join(paths.outbox, `${String(seq).padStart(3, '0')}-${role.id}.md`);
  fs.writeFileSync(promptFile, promptText, 'utf8');

  const resultRel = resultFileFor(role);
  const base = fileInfo(path.join(taskDir, resultRel));
  state.status = 'waiting';
  state.rounds[role.id] = roundNo;
  state.pending = {
    role: role.id,
    seq,
    promptFile: path.relative(taskDir, promptFile).split(path.sep).join('/'),
    dispatchedAt: nowIso(),
    baselineMtimeMs: base ? base.mtimeMs : null,
    baselineHash: base ? base.hash : null,
    resultFile: resultRel
  };
  state.awaitConfirm = null;
  state.lastError = null;
  saveState(paths, state);
  logEvent(paths, { event: 'dispatch', role: role.id, seq, round: roundNo, promptFile: state.pending.promptFile });
  return { promptText, promptFile, roundNo, seq };
}

function processResult(task, taskDir, state, role, result, paths, meta = {}) {
  if (!result || typeof result !== 'object') throw new Error(`角色 ${role.id} 的 result.json 不是对象`);
  const verdict = result.verdict ?? null;
  const outputs = role.outputs || [];
  const missing = outputs.filter((rel) => !fs.existsSync(path.join(taskDir, rel)));
  if (missing.length > 0) throw new Error(`角色 ${role.id} 缺少产物：${missing.join(', ')}`);

  let expected;
  if (result.status === 'blocked' || result.status === 'failed' || verdict === 'blocked') {
    expected = 'await_confirm';
  } else if (role.nextOnNeedsFix) {
    if (verdict === 'pass') expected = role.next;
    else if (verdict === 'needs_fix') expected = role.nextOnNeedsFix;
    else throw new Error(`角色 ${role.id} 的 verdict 非法或缺失：${String(verdict)}`);
  } else {
    expected = role.next;
  }

  if (!result.next) throw new Error(`${resultFileFor(role)} 缺少 next 字段`);
  if (result.next !== expected) {
    throw new Error(`next 契约不符：result.next=${result.next}，按规则应为 ${expected}`);
  }
  const nextRole = expected === 'await_confirm' ? null : task.roleMap.get(expected);
  if (expected !== 'await_confirm' && !nextRole) {
    throw new Error(`next=${expected} 不在 roles.json 中`);
  }

  const seq = meta.seq ?? (state.seq + 1);
  if (meta.adopted) {
    state.seq = Math.max(state.seq, seq);
    if (role.maxRounds != null) state.rounds[role.id] = Math.max(state.rounds[role.id] || 0, 1);
  }
  state.history.push({
    seq,
    role: role.id,
    finishedAt: nowIso(),
    resultFile: resultFileFor(role),
    status: result.status || 'done',
    verdict,
    next: expected,
    adopted: !!meta.adopted,
    summary: typeof result.summary === 'string' ? result.summary.slice(0, 300) : undefined
  });
  state.pending = null;

  if (expected === 'await_confirm') {
    const idx = task.roles.findIndex((r) => r.id === role.id);
    let suggestedNext = null;
    if (result.status === 'blocked' || result.status === 'failed' || verdict === 'blocked') {
      suggestedNext = role.id;
    } else if (idx >= 0 && idx + 1 < task.roles.length) {
      suggestedNext = task.roles[idx + 1].id;
    }
    state.status = 'await_confirm';
    state.currentRole = role.id;
    state.awaitConfirm = {
      fromRole: role.id,
      reason: result.status === 'blocked' || result.status === 'failed' || verdict === 'blocked' ? 'blocked' : 'gate',
      verdict,
      suggestedNext
    };
    saveState(paths, state);
    logEvent(paths, { event: 'await_confirm', role: role.id, suggestedNext });
    return { next: expected, status: 'await_confirm' };
  }

  if (nextRole.maxRounds != null) {
    const used = state.rounds[nextRole.id] || 0;
    if (used >= nextRole.maxRounds) {
      state.status = 'blocked';
      state.currentRole = role.id;
      state.awaitConfirm = { fromRole: role.id, reason: 'maxRounds', verdict, suggestedNext: null };
      state.lastError = `角色 ${nextRole.id} 已用满最大轮次 ${nextRole.maxRounds}，需人工介入`;
      saveState(paths, state);
      logEvent(paths, { event: 'blocked', role: role.id, next: expected, reason: 'maxRounds' });
      return { next: expected, status: 'blocked' };
    }
  }

  state.currentRole = nextRole.id;
  state.status = 'ready';
  state.awaitConfirm = null;
  state.lastError = null;
  saveState(paths, state);
  logEvent(paths, { event: 'advance', from: role.id, to: nextRole.id });
  return { next: nextRole.id, status: 'ready' };
}

function waitForResult(taskDir, role, pending, opts, paths) {
  const abs = path.join(taskDir, pending.resultFile);
  const deadline = Date.now() + opts.timeout * 1000;
  let lastHash = null;
  console.log(`[wait] 等待角色 ${role.id} 更新 ${pending.resultFile}（超时 ${opts.timeout}s）...`);
  while (Date.now() < deadline) {
    const ready = readResultIfReady(taskDir, role, pending);
    if (ready) {
      if (ready.info.hash === lastHash) return ready.parsed;
      lastHash = ready.info.hash;
    } else {
      lastHash = null;
    }
    sleep(opts.poll);
  }
  throw new Error(`等待角色 ${role.id} 的 result.json 超时（${opts.timeout}s）：${abs}`);
}

function runWorkerCommand(task, taskDir, role, pending, opts, paths) {
  const env = {
    ...process.env,
    ORCH_TASK_ID: task.taskId,
    ORCH_TASK_ROOT: taskDir,
    ORCH_ROLE: role.id,
    ORCH_ROLE_NAME: role.name || role.id,
    ORCH_PROMPT_FILE: path.join(taskDir, pending.promptFile),
    ORCH_RESULT_FILE: path.join(taskDir, pending.resultFile),
    ORCH_SEQ: String(pending.seq),
    ORCH_ROUND: String(pending.round || 1)
  };
  console.log(`[dispatch] 执行 worker 命令：${opts.workerCmd}`);
  const res = spawnSync(opts.workerCmd, {
    cwd: taskDir,
    env,
    shell: true,
    stdio: 'inherit',
    windowsHide: true,
    timeout: opts.timeout * 1000
  });
  if (res.error) throw new Error(`worker 命令启动失败：${res.error.message}`);
  if (res.status !== 0) throw new Error(`worker 命令退出码 ${res.status}`);
}

function handleConfirm(task, state, opts, paths) {
  if (state.status !== 'await_confirm' && state.status !== 'blocked') {
    throw new Error(`当前状态是 ${state.status}，不在 await_confirm/blocked，不能确认`);
  }
  if (state.status === 'blocked' && !opts.confirmTo) {
    throw new Error('blocked 状态必须用 --confirm-to <role> 明确指定要恢复的角色');
  }
  const target = opts.confirmTo || state.awaitConfirm?.suggestedNext || null;
  if (!target) {
    state.status = 'done';
    state.awaitConfirm = null;
    state.pending = null;
    saveState(paths, state);
    logEvent(paths, { event: 'confirm', to: 'done' });
    console.log('[confirm] 确认通过，任务完成（done）');
    return;
  }
  const nextRole = task.roleMap.get(target);
  if (!nextRole) throw new Error(`确认目标角色不存在：${target}`);
  if (nextRole.maxRounds != null && (state.rounds[nextRole.id] || 0) >= nextRole.maxRounds) {
    throw new Error(`角色 ${nextRole.id} 已用满最大轮次 ${nextRole.maxRounds}`);
  }
  state.currentRole = target;
  state.status = 'ready';
  state.awaitConfirm = null;
  state.pending = null;
  state.lastError = null;
  saveState(paths, state);
  logEvent(paths, { event: 'confirm', to: target });
  console.log(`[confirm] 确认通过，下一角色：${target}`);
}

function printStatus(task, state, asJson = false) {
  if (asJson) {
    console.log(JSON.stringify(state, null, 2));
    return;
  }
  console.log(`任务：${task.taskId}`);
  console.log(`状态：${state.status}`);
  console.log(`当前角色：${state.currentRole}`);
  console.log(`轮次：${JSON.stringify(state.rounds)}`);
  console.log(`历史：${state.history.length} 条`);
  for (const h of state.history.slice(-5)) {
    console.log(`  - #${h.seq} ${h.role} status=${h.status}${h.verdict ? ` verdict=${h.verdict}` : ''} next=${h.next}${h.adopted ? ' (adopted)' : ''}`);
  }
  if (state.pending) {
    const role = task.roleMap.get(state.pending.role);
    console.log(`等待中：${state.pending.role} → ${state.pending.resultFile}（提示词 ${state.pending.promptFile}）`);
    if (role) {
      const ready = readResultIfReady(state.taskRoot, role, state.pending);
      console.log(`result 就绪：${ready ? '是' : '否'}`);
    }
  }
  if (state.awaitConfirm) {
    console.log(`等待确认：来自 ${state.awaitConfirm.fromRole}，原因 ${state.awaitConfirm.reason}，建议下一角色 ${state.awaitConfirm.suggestedNext || '（结束）'}`);
  }
  if (state.lastError) console.log(`最后错误：${state.lastError}`);
}

function printDryRun(task, taskDir, state) {
  console.log(`[dry-run] 任务：${task.taskId}`);
  console.log(`[dry-run] 状态：${state.status}，当前角色：${state.currentRole}`);
  if (state.status === 'ready') {
    const role = task.roleMap.get(state.currentRole);
    if (!role) throw new Error(`当前角色不存在：${state.currentRole}`);
    const resultRel = resultFileFor(role);
    const abs = path.join(taskDir, resultRel);
    const parsed = fs.existsSync(abs) ? readJsonFile(abs) : null;
    if (parsed && parsed.role === role.id) {
      console.log(`[dry-run] 检测到已有 ${resultRel}（role=${parsed.role}），下次运行会直接采纳并推进`);
    } else {
      console.log(`[dry-run] 将派发角色：${role.id}（${role.name || role.id}）`);
      console.log(`[dry-run] 提示词：${role.prompt}`);
      console.log(`[dry-run] 写入范围：${(role.writeDirs || []).join(', ')}`);
      console.log(`[dry-run] 必须产出：${(role.outputs || []).join(', ')}`);
    }
  } else if (state.status === 'waiting' && state.pending) {
    const role = task.roleMap.get(state.pending.role);
    const ready = role ? readResultIfReady(taskDir, role, state.pending) : null;
    console.log(`[dry-run] 等待角色 ${state.pending.role} 更新 ${state.pending.resultFile}；当前${ready ? '已就绪' : '未就绪'}`);
  } else if (state.status === 'await_confirm' && state.awaitConfirm) {
    console.log(`[dry-run] 等待确认：来自 ${state.awaitConfirm.fromRole}；确认后建议 ${state.awaitConfirm.suggestedNext || '（结束）'}`);
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    usage();
    return;
  }
  if (!opts.task && !opts.taskDir) {
    usage();
    throw new Error('缺少 --task 或 --task-dir');
  }
  const taskDir = opts.taskDir
    ? path.resolve(opts.taskDir)
    : path.resolve(BASE_DIR, 'tasks', opts.task);
  const task = loadTask(taskDir);
  const paths = statePaths(taskDir);

  let state = loadState(paths);
  if (!state || opts.reset) {
    state = initialState(task, taskDir);
    if (opts.reset) {
      saveState(paths, state);
      logEvent(paths, { event: 'reset' });
    }
  }
  if (!task.roleMap.has(state.currentRole)) {
    throw new Error(`状态中的 currentRole=${state.currentRole} 不在 roles.json 中`);
  }

  if (opts.status) {
    printStatus(task, state, opts.json);
    return;
  }
  if (opts.dryRun) {
    printDryRun(task, taskDir, state);
    return;
  }

  const release = acquireLock(taskDir, paths);
  try {
    state = loadState(paths) || state;
    if (opts.confirm || opts.confirmTo) {
      handleConfirm(task, state, opts, paths);
    }

    let steps = 0;
    while (true) {
      steps += 1;
      if (steps > opts.maxSteps) throw new Error(`超过最大推进步数 ${opts.maxSteps}`);
      if (['await_confirm', 'done', 'blocked', 'failed'].includes(state.status)) break;

      if (state.status === 'ready') {
        const role = task.roleMap.get(state.currentRole);
        if (!role) throw new Error(`当前角色不存在：${state.currentRole}`);
        const resultRel = resultFileFor(role);
        const abs = path.join(taskDir, resultRel);
        const existing = fs.existsSync(abs) ? readJsonFile(abs) : null;

        // 仅在该角色从未完成过时采纳已有 result.json；返工/复审必须等待新结果，避免误采纳上一轮旧文件
        const roleSeen = state.history.some((h) => h.role === role.id);
        if (existing && existing.role === role.id && !roleSeen) {
          const seq = state.seq + 1;
          state.seq = seq;
          const r = processResult(task, taskDir, state, role, existing, paths, { adopted: true, seq });
          console.log(`[adopt] 采纳已有 ${resultRel}：${role.id} → ${r.next}（${r.status}）`);
          continue;
        }

        const info = dispatch(task, taskDir, state, role, paths);
        if (opts.worker === 'print') {
          console.log(`\n[dispatch] 角色 ${role.id}（第 ${info.roundNo} 轮）提示词已写入：${info.promptFile}`);
          console.log('--- 提示词开始 ---');
          console.log(info.promptText);
          console.log('--- 提示词结束 ---');
          console.log('\n把提示词交给 Worker 执行；完成后重新运行本脚本，会自动读取 result.json 并推进。');
          break;
        }

        state.pending.round = info.roundNo;
        saveState(paths, state);
        runWorkerCommand(task, taskDir, role, state.pending, opts, paths);
        const pending = state.pending;
        const parsed = waitForResult(taskDir, role, pending, opts, paths);
        const r = processResult(task, taskDir, state, role, parsed, paths, { seq: pending.seq });
        console.log(`[result] ${role.id} → ${r.next}（${r.status}）`);
        if (!opts.loop) break;
        continue;
      }

      if (state.status === 'waiting') {
        if (!state.pending) throw new Error('状态为 waiting 但缺少 pending 信息');
        const role = task.roleMap.get(state.pending.role);
        if (!role) throw new Error(`pending 角色不存在：${state.pending.role}`);
        const ready = readResultIfReady(taskDir, role, state.pending);
        if (ready) {
          const pending = state.pending;
          const r = processResult(task, taskDir, state, role, ready.parsed, paths, { seq: pending.seq });
          console.log(`[result] ${role.id} → ${r.next}（${r.status}）`);
          continue;
        }
        if (opts.worker === 'print') {
          console.log(`[waiting] 等待角色 ${role.id} 写入 ${state.pending.resultFile}；完成后重新运行本脚本。`);
          break;
        }
        const pending = state.pending;
        const parsed = waitForResult(taskDir, role, pending, opts, paths);
        const r = processResult(task, taskDir, state, role, parsed, paths, { seq: pending.seq });
        console.log(`[result] ${role.id} → ${r.next}（${r.status}）`);
        if (!opts.loop) break;
        continue;
      }

      throw new Error(`未知状态：${state.status}`);
    }

    printStatus(task, state);
  } catch (err) {
    try {
      state.status = 'failed';
      state.lastError = err.message;
      saveState(paths, state);
      logEvent(paths, { event: 'error', message: err.message });
    } catch {}
    throw err;
  } finally {
    release();
  }
}

try {
  main();
} catch (err) {
  console.error(`[orchestrator] 错误：${err.message}`);
  process.exit(1);
}
