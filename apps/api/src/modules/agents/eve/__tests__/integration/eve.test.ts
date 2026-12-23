import { afterEach, beforeEach, expect, it } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';

const original = {
  NODE_ENV: process.env.NODE_ENV,
  EVE_URL: process.env.EVE_URL,
  EVE_MANAGEMENT_TOKEN: process.env.EVE_MANAGEMENT_TOKEN,
};
const input = {
  name: 'Assistant',
  model: 'gpt-4.1-mini',
  instructions: 'Say hi',
  apiKey: 'fixture',
  baseUrl: 'https://provider.example.com/v1',
  contextWindowTokens: 64_000,
};

beforeEach(async () => {
  await resetDb();
  delete process.env.EVE_URL;
  delete process.env.EVE_MANAGEMENT_TOKEN;
});

afterEach(() => {
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function setup() {
  const owner = authedApi((await signUpTestUser()).cookie);
  const project = await createProject(owner, { key: 'EVE', name: 'Demo' });
  const teamId = project.data!.teamId;
  return { owner, teamId, agents: owner.teams({ teamId })['eve-agents'] };
}

it('limits Eve management to owners and rejects invalid profiles before dispatch', async () => {
  const { owner, teamId, agents } = await setup();
  const member = await addProjectMember(owner, 'EVE');
  const denied = member.teams({ teamId })['eve-agents'];
  expect((await denied.get()).status).toBe(403);
  expect((await denied.post(input)).status).toBe(403);
  const deniedDraft = member.teams({ teamId })['eve-workflow-draft'];
  expect((await deniedDraft.get()).status).toBe(403);
  expect((await deniedDraft.put({ nodes: [], edges: [] })).status).toBe(403);
  const deniedRun = member.teams({ teamId })['eve-workflow-run'];
  expect((await deniedRun.get()).status).toBe(403);
  expect((await deniedRun.post()).status).toBe(403);
  const workflows = member.teams({ teamId })['eve-workflows'];
  const workflow = workflows({ workflowId: crypto.randomUUID() });
  expect((await workflows.get()).status).toBe(403);
  expect((await workflows.post({ name: 'Example' })).status).toBe(403);
  expect(
    (await workflow.draft.put({ draft: { nodes: [], edges: [] }, revision: crypto.randomUUID() }))
      .status,
  ).toBe(403);
  expect((await workflow['latest-run'].post()).status).toBe(403);
  expect((await denied({ id: crypto.randomUUID() }).delete()).status).toBe(403);
  expect((await agents.get()).status).toBe(503);
  for (const invalid of [{ name: ' ' }, { instructions: '' }, { apiKey: '' }, { model: '../x' }]) {
    expect((await agents.post({ ...input, ...invalid })).status).toBe(400);
  }
});

it('scopes management requests to the authenticated team and returns the runner token once', async () => {
  const { owner, teamId, agents } = await setup();
  const runClient = owner.teams({ teamId })['eve-workflow-run'];
  const snapshot = { draft: { nodes: [], edges: [] }, revision: crypto.randomUUID() };
  const run = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    status: 'running',
    output: '',
  };
  const workflow = {
    id: crypto.randomUUID(),
    name: 'Example',
    updatedAt: new Date().toISOString(),
  };
  const workflows = owner.teams({ teamId })['eve-workflows'];
  const instance = workflows({ workflowId: workflow.id });
  const profile = { id: crypto.randomUUID(), name: input.name, model: input.model };
  const requests: string[] = [];
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(req) {
      requests.push(`${req.method} ${new URL(req.url).pathname}`);
      if (req.headers.get('authorization') !== 'Bearer fixture-admin')
        return new Response(null, { status: 401 });
      const path = new URL(req.url).pathname;
      if (path.endsWith('/workflows') && req.method === 'GET') return Response.json([workflow]);
      if (path.endsWith('/workflows') && req.method === 'POST')
        return Response.json(workflow, { status: 201 });
      if (path.endsWith('/draft') && req.method === 'PUT') {
        const body = await req.json();
        return body.revision === snapshot.revision
          ? Response.json(snapshot)
          : new Response(null, { status: 409 });
      }
      if (path.endsWith('/workflow-runs/latest') || path.endsWith('/latest-run'))
        return req.method === 'GET' ? Response.json(run) : Response.json(run, { status: 202 });
      if (req.method === 'DELETE') return new Response(null, { status: 204 });
      if (req.method === 'GET') return Response.json([profile]);
      const body = await req.json();
      if (
        body.apiKey !== input.apiKey ||
        body.baseUrl !== input.baseUrl ||
        body.contextWindowTokens !== input.contextWindowTokens
      )
        return new Response(null, { status: 400 });
      return Response.json({ ...profile, token: 'session-token' }, { status: 201 });
    },
  });
  try {
    process.env.NODE_ENV = 'development';
    process.env.EVE_URL = server.url.origin;
    process.env.EVE_MANAGEMENT_TOKEN = 'fixture-admin';
    const created = await agents.post(input);
    expect(created.status).toBe(201);
    expect(created.data).toEqual({ ...profile, token: 'session-token' });
    expect((await agents.get()).data).toEqual([profile]);
    expect((await agents({ id: profile.id }).delete()).status).toBe(204);
    const path = `/eve/v1/management/team-${teamId}/agents`;
    expect((await runClient.post()).status).toBe(410);
    expect((await owner.teams({ teamId })['eve-workflow-draft'].put(snapshot.draft)).status).toBe(
      410,
    );
    const latest = await runClient.get();
    expect(latest.status).toBe(200);
    expect(JSON.stringify(latest.data)).toBe(JSON.stringify(run));
    expect((await workflows.get()).status).toBe(200);
    expect((await workflows.post({ name: workflow.name })).status).toBe(201);
    expect((await instance.draft.put(snapshot)).status).toBe(200);
    expect((await instance.draft.put({ ...snapshot, revision: crypto.randomUUID() })).status).toBe(
      409,
    );
    expect((await instance['latest-run'].post()).status).toBe(202);
    const runPath = `/eve/v1/management/team-${teamId}/workflow-runs/latest`;
    const workflowPath = `/eve/v1/management/team-${teamId}/workflows`;
    expect(requests).toEqual([
      `POST ${path}`,
      `GET ${path}`,
      `DELETE ${path}/${profile.id}`,
      `GET ${runPath}`,
      `GET ${workflowPath}`,
      `POST ${workflowPath}`,
      `PUT ${workflowPath}/${workflow.id}/draft`,
      `PUT ${workflowPath}/${workflow.id}/draft`,
      `POST ${workflowPath}/${workflow.id}/latest-run`,
    ]);
    process.env.EVE_MANAGEMENT_TOKEN = 'wrong';
    expect((await agents.get()).status).toBe(502);
  } finally {
    await server.stop(true);
  }
});
