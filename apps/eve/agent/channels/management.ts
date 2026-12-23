import { timingSafeEqual } from 'node:crypto';
import { defineChannel, DELETE, GET, PATCH, POST, PUT } from 'eve/channels';
import { createAgent, listAgents, removeAgent } from '../profiles';
import {
  createWorkflow,
  legacyWorkflowDraft,
  listWorkflows,
  removeWorkflow,
  saveWorkflowDraft,
  updateWorkflowName,
  validWorkflowDraft,
  workflowDraft,
} from '../workflow-draft';
import {
  attachWorkflowSession,
  createWorkflowRun,
  latestWorkflowRun,
  manualAgentId,
  readWorkflowOutcome,
  settleWorkflowRun,
} from '../workflow-runs';

function authorized(request: Request) {
  const token = process.env.EVE_MANAGEMENT_TOKEN;
  if (!token) return false;
  const actual = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${token}`);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

const path = '/eve/v1/management/:tenant/agents';
const runsPath = '/eve/v1/management/:tenant/workflow-runs/latest';
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const workflowsPath = '/eve/v1/management/:tenant/workflows';
function draftRoute(path: string) {
  return PUT(path, async (request, { params }) => {
    if (!authorized(request)) return new Response(null, { status: 401 });
    if (!uuid.test(params.id)) return new Response(null, { status: 404 });
    const reader = request.body?.getReader();
    if (!reader) return new Response(null, { status: 400 });
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 32768) {
        await reader.cancel();
        return new Response(null, { status: 413 });
      }
      chunks.push(value);
    }
    let draft;
    try {
      draft = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return new Response(null, { status: 400 });
    }
    if (
      !validWorkflowDraft(draft?.draft) ||
      typeof draft.revision !== 'string' ||
      !uuid.test(draft.revision)
    )
      return new Response(null, { status: 400 });
    const { nodes, edges } = draft.draft;
    const saved = await saveWorkflowDraft(
      params.tenant,
      {
        nodes: nodes.map(({ id, kind, value, x, y }: Record<string, unknown>) => ({
          id,
          kind,
          value,
          x,
          y,
        })),
        edges: edges.map(({ source, target }: Record<string, unknown>) => ({ source, target })),
      },
      params.id,
      draft.revision,
    );
    if (saved) return Response.json(saved);
    return new Response(null, {
      status: (await workflowDraft(params.tenant, params.id)) ? 409 : 404,
    });
  });
}

function runRoutes(path: string) {
  return [
    POST(path, async (request, { params, from }) => {
      if (!authorized(request)) return new Response(null, { status: 401 });
      if (!params.id) return new Response(null, { status: 410 });
      if (!uuid.test(params.id)) return new Response(null, { status: 404 });
      const { tenant } = params;
      const snapshot = await workflowDraft(tenant, params.id);
      if (!snapshot) return new Response(null, { status: 404 });
      const agentId = manualAgentId(snapshot.draft);
      if (!agentId) return new Response(null, { status: 400 });
      const admission = await createWorkflowRun(tenant, agentId, snapshot.draft, params.id);
      if (admission.status === 400 || admission.status === 404)
        return new Response(null, { status: admission.status });
      const { run } = admission;
      if (admission.status === 200) return Response.json(run, { status: 202 });
      try {
        const delivery = await from(run.id).send(
          'Reply with a short greeting to confirm this workflow works.',
          {
            auth: {
              authenticator: 'workflow-run',
              principalId: agentId,
              principalType: 'service',
              attributes: {},
            },
            idempotencyKey: run.id,
          },
        );
        await attachWorkflowSession(tenant, run.id, delivery.sessionId);
        return Response.json(run, { status: 202 });
      } catch {
        // A start can fail after Eve accepts it. The history route checks the durable address.
        return Response.json(run, { status: 202 });
      }
    }),
    GET(path, async (request, { params, attachSession, resolveSession }) => {
      if (!authorized(request)) return new Response(null, { status: 401 });
      const { tenant } = params;
      if (params.id && (!uuid.test(params.id) || !(await workflowDraft(tenant, params.id))))
        return new Response(null, { status: 404 });
      const run = await latestWorkflowRun(tenant, params.id ?? null);
      if (!run) return Response.json(null);
      const { sessionId, ...result } = run;
      if (result.status === 'running') {
        const session = sessionId ? attachSession(sessionId) : await resolveSession(run.id);
        const outcome = session
          ? await readWorkflowOutcome(session, AbortSignal.timeout(5000))
          : Date.now() - run.createdAt.getTime() >= 60_000
            ? { status: 'failed' as const, output: '' }
            : undefined;
        if (outcome) {
          await settleWorkflowRun(tenant, run.id, outcome.status, outcome.output);
          return Response.json({ ...result, ...outcome });
        }
      }
      return Response.json(result);
    }),
  ];
}

export default defineChannel({
  routes: [
    GET(workflowsPath, async (request, { params }) => {
      if (!authorized(request)) return new Response(null, { status: 401 });
      return Response.json(await listWorkflows(params.tenant));
    }),
    POST(workflowsPath, async (request, { params }) => {
      if (!authorized(request)) return new Response(null, { status: 401 });
      const input = await request.json().catch(() => null);
      if (
        !input ||
        typeof input.name !== 'string' ||
        !input.name.trim() ||
        input.name.length > 200 ||
        (input.copyFrom !== undefined &&
          (typeof input.copyFrom !== 'string' || !uuid.test(input.copyFrom)))
      )
        return new Response(null, { status: 400 });
      const draft = input.copyFrom ? await workflowDraft(params.tenant, input.copyFrom) : undefined;
      if (input.copyFrom && !draft) return new Response(null, { status: 404 });
      return Response.json(await createWorkflow(params.tenant, input.name.trim(), draft?.draft), {
        status: 201,
      });
    }),
    PATCH(`${workflowsPath}/:id`, async (request, { params }) => {
      if (!authorized(request)) return new Response(null, { status: 401 });
      if (!uuid.test(params.id)) return new Response(null, { status: 404 });
      const input = await request.json().catch(() => null);
      if (!input || typeof input.name !== 'string' || !input.name.trim() || input.name.length > 200)
        return new Response(null, { status: 400 });
      const workflow = await updateWorkflowName(params.tenant, params.id, input.name.trim());
      return workflow ? Response.json(workflow) : new Response(null, { status: 404 });
    }),
    DELETE(`${workflowsPath}/:id`, async (request, { params }) => {
      if (!authorized(request)) return new Response(null, { status: 401 });
      if (!uuid.test(params.id)) return new Response(null, { status: 404 });
      return new Response(null, {
        status: (await removeWorkflow(params.tenant, params.id)) ? 204 : 404,
      });
    }),
    GET(`${workflowsPath}/:id/draft`, async (request, { params }) => {
      if (!authorized(request)) return new Response(null, { status: 401 });
      if (!uuid.test(params.id)) return new Response(null, { status: 404 });
      const draft = await workflowDraft(params.tenant, params.id);
      return draft ? Response.json(draft) : new Response(null, { status: 404 });
    }),
    draftRoute(`${workflowsPath}/:id/draft`),
    ...runRoutes(runsPath),
    ...runRoutes(`${workflowsPath}/:id/latest-run`),
    GET('/eve/v1/management/:tenant/workflow-draft', async (request, { params }) => {
      if (!authorized(request)) return new Response(null, { status: 401 });
      return Response.json(await legacyWorkflowDraft(params.tenant));
    }),
    PUT(
      '/eve/v1/management/:tenant/workflow-draft',
      (request) => new Response(null, { status: authorized(request) ? 410 : 401 }),
    ),
    GET(path, async (request, { params }) => {
      if (!authorized(request)) return new Response(null, { status: 401 });
      return Response.json(await listAgents(params.tenant));
    }),
    POST(path, async (request, { params }) => {
      if (!authorized(request)) return new Response(null, { status: 401 });
      const input = await request.json().catch(() => null);
      const agent = input && (await createAgent(params.tenant, input));
      if (!agent) return new Response(null, { status: 400 });
      return Response.json(agent, { status: 201, headers: { 'cache-control': 'no-store' } });
    }),
    DELETE(`${path}/:id`, async (request, { params }) => {
      if (!authorized(request)) return new Response(null, { status: 401 });
      return new Response(null, {
        status: (await removeAgent(params.tenant, params.id)) ? 204 : 404,
      });
    }),
  ],
});
