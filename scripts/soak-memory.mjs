#!/usr/bin/env bun
import http from 'node:http';
import { execFile, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const ROOT = resolve(import.meta.dir, '..');
const num = (name, fallback) => (process.env[name] ? Number(process.env[name]) : fallback);
const PROMPT_COUNT = num('SOAK_PROMPTS', 20);
const TASK_COUNT = num('SOAK_TASKS', 1);
const PROMPT_DELAY_MS = num('SOAK_PROMPT_DELAY_MS', 0);
const SAMPLE_MS = num('SOAK_SAMPLE_MS', 5000);
const PROMPT_CHARS = num('SOAK_PROMPT_CHARS', 4000);
const RESPONSE_CHARS = num('SOAK_RESPONSE_CHARS', 4000);
const IDLE_WAIT_MS = num('SOAK_IDLE_WAIT_MS', 0);
const KEEP = process.env.SOAK_KEEP === '1';
const BUN = process.env.SOAK_BUN || process.execPath;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const listen = (server) =>
  new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });

const writeSse = async (res, payload) => {
  if (!res.write(payload)) {
    await new Promise((resolve) => res.once('drain', resolve));
  }
};

const renderText = (round, chars) => {
  const sentence = `Soak reply ${round}: lorem ipsum dolor sit amet consectetur adipiscing elit. `;
  let text = '';
  while (text.length < chars) {
    text += sentence;
  }
  return text.slice(0, chars);
};

const startStubProvider = async () => {
  let requests = 0;
  const sockets = new Set();
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'GET' && url.pathname === '/v1/models') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ object: 'list', data: [{ id: 'soak-model', object: 'model', created: 1, owned_by: 'stub' }] }));
      return;
    }
    if (req.method !== 'POST' || url.pathname !== '/v1/chat/completions') {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'not found' }));
      return;
    }
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
    }
    requests += 1;
    const body = raw ? JSON.parse(raw) : {};
    const round = requests;
    const text = renderText(round, RESPONSE_CHARS);
    const promptTokens = Math.round(raw.length / 4);
    const completionTokens = Math.round(text.length / 4);
    const usage = { prompt_tokens: promptTokens, completion_tokens: completionTokens, total_tokens: promptTokens + completionTokens };

    if (!body.stream) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          id: `chatcmpl-stub-${round}`,
          object: 'chat.completion',
          created: Math.floor(Date.now() / 1000),
          model: body.model || 'soak-model',
          choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }],
          usage,
        }),
      );
      return;
    }

    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    const base = {
      id: `chatcmpl-stub-${round}`,
      object: 'chat.completion.chunk',
      created: Math.floor(Date.now() / 1000),
      model: body.model || 'soak-model',
    };
    const chunkSize = 400;
    for (let offset = 0; offset < text.length; offset += chunkSize) {
      const delta = { content: text.slice(offset, offset + chunkSize) };
      if (offset === 0) {
        delta.role = 'assistant';
      }
      await writeSse(res, `data: ${JSON.stringify({ ...base, choices: [{ index: 0, delta, finish_reason: null }] })}\n\n`);
    }
    await writeSse(res, `data: ${JSON.stringify({ ...base, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`);
    if (body.stream_options?.include_usage) {
      await writeSse(res, `data: ${JSON.stringify({ ...base, choices: [], usage })}\n\n`);
    }
    await writeSse(res, 'data: [DONE]\n\n');
    res.end();
  });
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });
  const port = await listen(server);
  return {
    port,
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) {
          socket.destroy();
        }
        server.close(() => resolve());
      }),
    getRequests: () => requests,
  };
};

const getFreePort = async () => {
  const server = http.createServer();
  const port = await listen(server);
  await new Promise((resolve) => server.close(resolve));
  return port;
};

const waitForHealth = async (port, timeoutMs) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (res.ok) {
        return;
      }
    } catch {
      // server not up yet
    }
    await sleep(250);
  }
  throw new Error(`Server did not become healthy within ${timeoutMs}ms`);
};

const main = async () => {
  const tmpRoot = mkdtempSync(join(tmpdir(), 'aider-desk-soak-'));
  const dataDir = join(tmpRoot, 'data');
  const projectDir = join(tmpRoot, 'project');
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(projectDir, { recursive: true });
  writeFileSync(join(projectDir, 'README.md'), '# Soak project\n');
  const serverLogPath = join(tmpRoot, 'server.log');
  writeFileSync(serverLogPath, '');

  const stub = await startStubProvider();
  const serverPort = await getFreePort();
  const startedAt = Date.now();

  const child = spawn(BUN, ['--conditions=module-sync', join(ROOT, 'out/server/runner-lite.js')], {
    cwd: ROOT,
    env: {
      ...process.env,
      AIDER_DESK_DATA_DIR: dataDir,
      AIDER_DESK_PORT: String(serverPort),
      AIDER_DESK_DIAGNOSTICS: 'true',
      AIDER_DESK_LITE: 'true',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const diagnosticsLines = [];
  const capture = (stream) => {
    stream.setEncoding('utf8');
    let buffer = '';
    stream.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        appendFileSync(serverLogPath, line + '\n');
        if (line.includes('[Diagnostics]')) {
          diagnosticsLines.push(line);
        }
      }
    });
  };
  capture(child.stdout);
  capture(child.stderr);
  child.on('exit', (code, signal) => {
    if (code !== 0 && signal !== 'SIGTERM') {
      console.error(`[soak] server exited unexpectedly code=${code} signal=${signal}`);
    }
  });

  const api = async (method, path, body) => {
    const res = await fetch(`http://127.0.0.1:${serverPort}/api${path}`, {
      method,
      headers: body ? { 'content-type': 'application/json', accept: 'application/json' } : { accept: 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    if (!res.ok) {
      throw new Error(`${method} ${path} -> ${res.status}: ${typeof data === 'string' ? data.slice(0, 500) : JSON.stringify(data).slice(0, 500)}`);
    }
    return data;
  };

  const readRssMb = async () => {
    const { stdout } = await execFileAsync('ps', ['-o', 'rss=', '-p', String(child.pid)]);
    return Math.round(Number(stdout.trim()) / 1024);
  };

  const snapshots = [];
  const sample = async (label) => {
    const rssMb = await readRssMb();
    let mem = null;
    try {
      mem = await api('GET', '/system/memory');
    } catch {
      mem = null;
    }
    const snapshot = {
      label,
      elapsedMs: Date.now() - startedAt,
      rssMb,
      heapUsedMb: mem?.heapUsedMb ?? 0,
      heapTotalMb: mem?.heapTotalMb ?? 0,
      externalMb: mem?.externalMb ?? 0,
      arrayBuffersMb: mem?.arrayBuffersMb ?? 0,
      counters: mem?.counters ?? {},
    };
    snapshots.push(snapshot);
    console.log(
      `[soak] ${label} t=${(snapshot.elapsedMs / 1000).toFixed(1)}s rss=${snapshot.rssMb}MB heapUsed=${snapshot.heapUsedMb}MB heapTotal=${snapshot.heapTotalMb}MB external=${snapshot.externalMb}MB counters=${JSON.stringify(snapshot.counters)}`,
    );
    return snapshot;
  };

  const snapshotAfterGc = async (label) => {
    const before = diagnosticsLines.length;
    child.kill('SIGUSR2');
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const line = diagnosticsLines.slice(before).find((entry) => entry.includes('Memory snapshot (SIGUSR2)'));
      if (line) {
        const parsed = JSON.parse(line.slice(line.indexOf('{')));
        const after = parsed.after;
        console.log(
          `[soak] ${label} (post-GC) rss=${after.rssMb}MB heapUsed=${after.heapUsedMb}MB heapTotal=${after.heapTotalMb}MB external=${after.externalMb}MB counters=${JSON.stringify(after.counters)}`,
        );
        return after;
      }
      await sleep(50);
    }
    return null;
  };

  let sampler;
  try {
    await waitForHealth(serverPort, 90000);
    console.log(`[soak] server ready on :${serverPort} pid=${child.pid} (startup ${Date.now() - startedAt}ms)`);

    await api('POST', '/providers', [
      {
        id: 'stub',
        name: 'Stub',
        provider: { name: 'openai-compatible', apiKey: 'stub-key', baseUrl: `http://127.0.0.1:${stub.port}/v1` },
      },
    ]);
    await api('POST', '/project/add-open', { projectDir });
    await sleep(1000);

    sampler = setInterval(() => {
      void sample('tick').catch(() => undefined);
    }, SAMPLE_MS);
    await sample('start');
    const gcStart = await snapshotAfterGc('start');

    const taskIds = [];
    for (let t = 0; t < TASK_COUNT; t += 1) {
      const task = await api('POST', '/project/tasks/new', { projectDir, model: 'stub/soak-model', name: `soak-${t}` });
      const taskId = task?.id ?? task?.taskId;
      if (!taskId) {
        throw new Error(`create task response did not include an id: ${JSON.stringify(task).slice(0, 500)}`);
      }
      taskIds.push(taskId);
      console.log(`[soak] task ${t} created: ${taskId}`);
      for (let p = 0; p < PROMPT_COUNT; p += 1) {
        const prompt = `Soak round ${t}.${p}: ${'x'.repeat(PROMPT_CHARS)}`;
        await api('POST', '/run-prompt', { projectDir, taskId, prompt, executionMode: 'wait_for_finish' });
        if (PROMPT_DELAY_MS > 0) {
          await sleep(PROMPT_DELAY_MS);
        }
      }
      await sample(`after-task-${t}`);
    }

    if (IDLE_WAIT_MS > 0) {
      await sleep(IDLE_WAIT_MS);
      await sample('after-idle');
      await snapshotAfterGc('after-idle');
      if (taskIds.length > 0) {
        await api('POST', '/run-prompt', { projectDir, taskId: taskIds[0], prompt: 'Soak resume after idle unload', executionMode: 'wait_for_finish' });
        await sample('after-resume');
      }
    }

    await sample('end');
    const gcEnd = await snapshotAfterGc('end');
    clearInterval(sampler);
    sampler = undefined;

    const beforeSignal = diagnosticsLines.length;
    child.kill('SIGUSR2');
    await sleep(500);
    const signalLines = diagnosticsLines.slice(beforeSignal).filter((line) => line.includes('SIGUSR2'));

    const first = snapshots[0];
    const last = snapshots[snapshots.length - 1];
    const totalPrompts = PROMPT_COUNT * TASK_COUNT;
    console.log('\n[soak] summary');
    console.log(`  prompts: ${totalPrompts} (tasks: ${TASK_COUNT}), stub requests: ${stub.getRequests()}`);
    console.log(`  rss: ${first.rssMb}MB -> ${last.rssMb}MB (delta ${last.rssMb - first.rssMb}MB, ${((last.rssMb - first.rssMb) / totalPrompts).toFixed(2)}MB/prompt)`);
    console.log(`  heapUsed: ${first.heapUsedMb}MB -> ${last.heapUsedMb}MB (delta ${last.heapUsedMb - first.heapUsedMb}MB)`);
    console.log(`  counters: ${JSON.stringify(first.counters)} -> ${JSON.stringify(last.counters)}`);
    if (gcStart && gcEnd) {
      console.log(
        `  post-GC: rss ${gcStart.rssMb}MB -> ${gcEnd.rssMb}MB (delta ${gcEnd.rssMb - gcStart.rssMb}MB, ${((gcEnd.rssMb - gcStart.rssMb) / totalPrompts).toFixed(3)}MB/prompt), heapUsed ${gcStart.heapUsedMb}MB -> ${gcEnd.heapUsedMb}MB (delta ${gcEnd.heapUsedMb - gcStart.heapUsedMb}MB), external ${gcStart.externalMb}MB -> ${gcEnd.externalMb}MB`,
      );
    }
    if (signalLines.length > 0) {
      console.log('  SIGUSR2 snapshot:');
      for (const line of signalLines) {
        console.log(`    ${line}`);
      }
    } else {
      console.log('  SIGUSR2 snapshot: (no diagnostics line captured; check server log)');
    }
    console.log(`  server log: ${serverLogPath}`);
  } finally {
    if (sampler) {
      clearInterval(sampler);
    }
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await Promise.race([new Promise((resolve) => child.once('exit', resolve)), sleep(5000)]);
      if (child.exitCode === null) {
        child.kill('SIGKILL');
      }
    }
    await Promise.race([stub.close(), sleep(1000)]);
    if (KEEP) {
      console.log(`[soak] kept temp dir: ${tmpRoot}`);
    } else {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  }
};

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('[soak] failed:', error);
    process.exit(1);
  });
