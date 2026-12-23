import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import connectPostgres from 'postgres';

const node = Bun.spawnSync(['node', '--version']);
assert.match(node.stdout.toString(), /^v26\./, 'Run the Eve proof with Node.js 26 on PATH');

const workspace = join(import.meta.dir, '../..');
const work = await mkdtemp(join(tmpdir(), 'eve-durability-'));
const database = `eve-fixture-${crypto.randomUUID()}`;
const effects = join(work, 'effects');
const alpha = crypto.randomUUID();
const beta = crypto.randomUUID();
const password = crypto.randomUUID();
let container: string | undefined;
let server: ReturnType<typeof Bun.spawn> | undefined;

function command(args: string[], env = process.env) {
  const result = Bun.spawnSync(args, { cwd: work, env, timeout: 120_000 });
  assert.equal(result.exitCode, 0, `${args[0]} failed: ${result.stderr.toString()}`);
  return result.stdout.toString().trim();
}

async function waitFor(check: () => Promise<boolean>) {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (await check()) return;
    await Bun.sleep(500);
  }
  throw new Error('Service did not become ready');
}

try {
  container = command([
    'docker',
    'run',
    '-d',
    '--rm',
    '--pull=never',
    '--name',
    database,
    '-e',
    `POSTGRES_PASSWORD=${password}`,
    '-p',
    '127.0.0.1::5432',
    'postgres:17-alpine',
  ]);
  await waitFor(async () => {
    const probe = Bun.spawn(
      ['docker', 'exec', database, 'pg_isready', '-U', 'postgres', '-h', '127.0.0.1'],
      {
        stdout: 'ignore',
        stderr: 'ignore',
      },
    );
    return (await probe.exited) === 0;
  });

  await cp(join(import.meta.dir, 'agent'), join(work, 'agent'), { recursive: true });
  await cp(join(workspace, 'package.json'), join(work, 'package.json'));
  await symlink(join(workspace, 'node_modules'), join(work, 'node_modules'));
  const postgres = command(['docker', 'port', database, '5432/tcp']);
  const env = {
    PATH: process.env.PATH,
    HOME: work,
    WORKFLOW_POSTGRES_URL: `postgres://postgres:${password}@${postgres}/postgres`,
    WORKFLOW_POSTGRES_WORKER_CONCURRENCY: '2',
    WORKFLOW_POSTGRES_JOB_LOCK_STALE_SECONDS: '10',
    EVE_MANAGEMENT_TOKEN: crypto.randomUUID(),
    APP_ENCRYPTION_KEY: crypto.randomUUID(),
    EVE_FIXTURE_ALPHA: alpha,
    EVE_FIXTURE_BETA: beta,
    EVE_FIXTURE_EFFECTS: effects,
  };
  const eve = join(work, 'node_modules/.bin/eve');
  command([join(work, 'node_modules/.bin/bootstrap')], env);
  command([eve, 'build'], env);

  const socket = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data() {} } });
  const port = String(socket.port);
  socket.stop();
  const base = `http://127.0.0.1:${port}/eve/v1`;
  async function start() {
    server = Bun.spawn(
      ['node', '--import', join(import.meta.dir, 'provider.mjs'), '.output/server/index.mjs'],
      {
        cwd: work,
        env: { ...env, PORT: port, HOST: '127.0.0.1' },
        stdout: 'inherit',
        stderr: 'inherit',
      },
    );
    await waitFor(async () => {
      assert.equal(server?.exitCode, null, 'Eve exited before readiness');
      const response = await fetch(`${base}/health`, { signal: AbortSignal.timeout(1_000) }).catch(
        () => null,
      );
      return response?.ok ?? false;
    });
  }

  function request(path: string, token: string, body?: object) {
    return fetch(`${base}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    });
  }

  async function post(path: string, token: string, body: object) {
    const response = await request(path, token, body);
    const text = await response.text();
    assert.equal(response.status, 202, `${path}: ${text}`);
    return JSON.parse(text);
  }

  async function factsUntil(session: string, token: string, target: string) {
    const response = await request(`/session/${session}/stream`, token);
    assert.equal(response.status, 200);
    const facts: { type: string; data: Record<string, unknown> }[] = [];
    let pending = '';
    for await (const chunk of response.body!.pipeThrough(new TextDecoderStream())) {
      const lines = (pending + chunk).split('\n');
      pending = lines.pop()!;
      for (const line of lines) {
        if (line) facts.push(...(JSON.parse(line).facts ?? []));
        if (facts.some(({ type }) => type === target)) return facts;
        if (facts.some(({ type }) => type === 'turn.settled')) {
          throw new Error(`Turn settled before ${target}`);
        }
      }
    }
    throw new Error(`Stream ended before ${target}`);
  }

  async function pause(token: string, modelId: string) {
    const { sessionId } = await post('/session', token, {
      message: 'Request the approved effect.',
    });
    const facts = await factsUntil(sessionId, token, 'turn.paused');
    assert.equal(facts.find(({ type }) => type === 'model.started')?.data.modelId, modelId);
    const interactionId = facts.find(({ type }) => type === 'interaction.opened')?.data
      .interactionId;
    const turnId = facts.find(({ type }) => type === 'turn.started')?.data.turnId;
    assert.equal(typeof interactionId, 'string');
    assert.equal(typeof turnId, 'string');
    const paused = facts.find(({ type }) => type === 'turn.paused')?.data;
    assert.equal(paused?.turnId, turnId);
    assert.deepEqual(paused?.awaiting, [{ interactionId }]);
    return { sessionId, interactionId, turnId };
  }

  await start();
  const { sessionId } = await post('/session', alpha, { message: 'Summarize the fixture issue.' });
  const reply = await factsUntil(sessionId, alpha, 'turn.settled');
  assert.equal(reply.find(({ type }) => type === 'content.completed')?.data.value, 'fixture-alpha');
  const approved = await pause(alpha, 'fixture-alpha');
  const denied = await pause(beta, 'fixture-beta');
  const cancelled = await pause(alpha, 'fixture-alpha');
  assert.equal(await Bun.file(effects).exists(), false);

  server!.kill('SIGKILL');
  await server!.exited;
  await start();

  const wrongReader = await request(`/session/${approved.sessionId}/stream`, beta);
  assert.equal(wrongReader.status, 404);
  await wrongReader.body?.cancel();
  const wrongApprover = await request(`/session/${approved.sessionId}`, beta, {
    answers: [{ interactionId: approved.interactionId, optionId: 'approve' }],
  });
  assert.equal(wrongApprover.status, 409);
  await wrongApprover.body?.cancel();
  assert.equal(await Bun.file(effects).exists(), false);
  for (const [session, token, optionId] of [
    [approved, alpha, 'approve'],
    [denied, beta, 'deny'],
  ] as const) {
    await post(`/session/${session.sessionId}`, token, {
      answers: [{ interactionId: session.interactionId, optionId }],
    });
    const facts = await factsUntil(session.sessionId, token, 'turn.settled');
    const settled = facts.find(({ type }) => type === 'turn.settled')?.data;
    assert.equal(settled?.turnId, session.turnId);
    assert.equal(settled?.outcome, 'completed');
    const interaction = facts.find(
      ({ type, data }) =>
        type === 'interaction.settled' && data.interactionId === session.interactionId,
    );
    assert.equal(interaction?.data.outcome, optionId === 'approve' ? 'accepted' : 'declined');
  }
  await post(`/session/${cancelled.sessionId}/cancel`, alpha, { turnId: cancelled.turnId });
  const facts = await factsUntil(cancelled.sessionId, alpha, 'turn.settled');
  assert.equal(facts.find(({ type }) => type === 'turn.settled')?.data.outcome, 'cancelled');
  assert.equal(await readFile(effects, 'utf8'), `${approved.sessionId}\n`);
  console.log('Eve resumed the same build: one approved effect, none on denial or cancellation.');
  server!.kill('SIGKILL');
  await server!.exited;
  await rm(join(work, 'agent'), { recursive: true });
  await cp(join(workspace, 'agent'), join(work, 'agent'), { recursive: true });
  command([process.execPath, '--no-env-file', join(workspace, 'migrate.ts')], env);
  command([eve, 'build'], env);
  await start();
  const admin = env.EVE_MANAGEMENT_TOKEN;
  const path = '/management/team-1/agents';
  const other = '/management/team-2/agents';
  const settings = {
    name: 'Test',
    instructions: 'Reply politely.',
    model: 'gpt-4.1-mini',
    apiKey: 'dummy',
  };
  assert.equal(
    (await request(path, admin, { ...settings, baseUrl: 'http://127.0.0.1/v1' })).status,
    400,
  );
  const draftPath = '/management/team-1/workflow-draft';
  const draft = {
    nodes: [{ id: 'trigger', kind: 'trigger', value: 'manual', x: 1, y: 2 }],
    edges: [],
  };
  const putDraft = (path: string, body: unknown) =>
    fetch(`${base}${path}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${admin}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  for (const contextWindowTokens of [0, 1.5, '64000']) {
    assert.equal((await request(path, admin, { ...settings, contextWindowTokens })).status, 400);
  }
  const created = await request(path, admin, settings);
  assert.equal(created.status, 201);
  const { id, token } = (await created.json()) as { id: string; token: string };
  assert.equal((await request(path, token)).status, 401);
  assert.deepEqual(await (await request(path, admin)).json(), [
    { id, name: settings.name, model: settings.model },
  ]);
  assert.deepEqual(await (await request(other, admin)).json(), []);
  assert.equal((await request('/session', admin, {})).status, 401);
  const greeting = await post('/session', token, { message: 'Hi' });
  const answer = await factsUntil(greeting.sessionId, token, 'turn.settled');
  assert.equal(answer.find(({ type }) => type === 'content.completed')?.data.value, 'Hi!');
  const legacyRunPath = '/management/team-1/workflow-runs/latest';
  const runnableDraft = {
    nodes: [...draft.nodes, { id: 'agent', kind: 'agent', value: id, x: 200, y: 2 }],
    edges: [{ source: 'trigger', target: 'agent' }],
  };
  const sql = connectPostgres(env.WORKFLOW_POSTGRES_URL);
  try {
    await sql`insert into eve.workflow_draft (tenant, draft) values ('team-1', ${sql.json(runnableDraft)})`;
    await sql`insert into eve.workflow_run (id, tenant, agent_id, draft, status, output)
      values (${crypto.randomUUID()}, 'team-1', ${id}, ${sql.json(runnableDraft)}, 'completed', 'Imported reply')`;
  } finally {
    await sql.end();
  }

  const workflows = '/management/team-1/workflows';
  command([process.execPath, '--no-env-file', join(workspace, 'migrate.ts')], env);
  command([process.execPath, '--no-env-file', join(workspace, 'migrate.ts')], env);
  const [imported] = (await (await request(workflows, admin)).json()) as { id: string }[];
  assert.ok(imported.id);
  const importedPath = `${workflows}/${imported.id}`;
  const snapshotPath = `${importedPath}/draft`;
  const snapshot = (await (await request(snapshotPath, admin)).json()) as {
    draft: typeof runnableDraft;
    revision: string;
  };
  assert.deepEqual(snapshot.draft, runnableDraft);
  const runPath = `${importedPath}/latest-run`;
  assert.equal(
    ((await (await request(runPath, admin)).json()) as { output: string }).output,
    'Imported reply',
  );
  assert.equal((await request(legacyRunPath, admin, {})).status, 410);
  assert.equal((await putDraft(draftPath, draft)).status, 410);
  assert.deepEqual(await (await request(draftPath, admin)).json(), runnableDraft);
  assert.equal(
    (
      await putDraft(snapshotPath, {
        ...snapshot,
        draft: { ...runnableDraft, edges: [{ source: 'trigger', target: 'missing' }] },
      })
    ).status,
    400,
  );
  const saved = await putDraft(snapshotPath, {
    ...snapshot,
    draft: {
      ...runnableDraft,
      nodes: runnableDraft.nodes.map((node) => ({ ...node, x: node.x + 16 })),
    },
  });
  assert.equal(saved.status, 200);
  const next = await saved.json();
  assert.equal((await putDraft(snapshotPath, snapshot)).status, 409);
  assert.deepEqual(await (await request(snapshotPath, admin)).json(), next);
  assert.equal((await request(runPath, token, {})).status, 401);
  const starts = await Promise.all([request(runPath, admin, {}), request(runPath, admin, {})]);
  assert.deepEqual(
    starts.map((response) => response.status),
    [202, 202],
  );
  const [first, second] = await Promise.all(starts.map((response) => response.json()));
  assert.deepEqual(first, second);
  server!.kill('SIGKILL');
  await server!.exited;
  await start();
  await waitFor(async () => {
    const run = (await (await request(runPath, admin)).json()) as {
      status: string;
      output: string;
    };
    if (run.status === 'running') return false;
    assert.equal(run.status, 'completed');
    assert.equal(run.output, 'Hi!');
    return true;
  });
  const copied = await request(workflows, admin, { name: 'Copy', copyFrom: imported.id });
  assert.equal(copied.status, 201);
  const copy = (await copied.json()) as { id: string; updatedAt: string };
  assert.ok(copy.updatedAt);
  const copyPath = `${workflows}/${copy.id}`;
  assert.equal(await (await request(`${copyPath}/latest-run`, admin)).json(), null);
  assert.equal((await request(copyPath.replace('team-1', 'team-2') + '/draft', admin)).status, 404);
  assert.equal((await request(`${copyPath}/latest-run`, admin, {})).status, 202);
  await waitFor(
    async () =>
      ((await (await request(`${copyPath}/latest-run`, admin)).json()) as { status: string })
        .status === 'completed',
  );
  for (const url of [importedPath, copyPath]) {
    const removed = await fetch(`${base}${url}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${admin}` },
    });
    assert.equal(removed.status, 204);
  }
  command([process.execPath, '--no-env-file', join(workspace, 'migrate.ts')], env);
  assert.deepEqual(await (await request(workflows, admin)).json(), []);
  console.log(
    'Named workflows preserved the legacy draft and run, isolated copies, and stayed deleted after migration.',
  );
  const revoke = (prefix: string) =>
    fetch(`${base}${prefix}/${id}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${admin}` },
    });
  assert.equal((await revoke(other)).status, 404);
  assert.equal((await revoke(path)).status, 204);
  assert.equal((await request('/session', token, {})).status, 401);
  const alias = await request(path, admin, {
    ...settings,
    model: 'flash',
    contextWindowTokens: 64_000,
  });
  assert.equal(alias.status, 201);
  const aliasToken = ((await alias.json()) as { token: string }).token;
  const aliasGreeting = await post('/session', aliasToken, { message: 'Hi' });
  const aliasAnswer = await factsUntil(aliasGreeting.sessionId, aliasToken, 'turn.settled');
  assert.equal(aliasAnswer.find(({ type }) => type === 'content.completed')?.data.value, 'Hi!');
  console.log('Eve provisioning, scope, revocation and explicit context window passed.');
} finally {
  if (server) {
    server.kill('SIGKILL');
    await server.exited;
  }
  if (container) {
    Bun.spawnSync(['docker', 'rm', '-f', container], {
      stdout: 'ignore',
      stderr: 'ignore',
      timeout: 30_000,
    });
  }
  await rm(work, { recursive: true, force: true });
}
