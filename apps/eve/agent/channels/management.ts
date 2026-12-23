import { timingSafeEqual } from 'node:crypto';
import { defineChannel, DELETE, GET, POST, PUT } from 'eve/channels';
import { createAgent, listAgents, removeAgent } from '../profiles';
import { saveWorkflowDraft, validWorkflowDraft, workflowDraft } from '../workflow-draft';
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
export default defineChannel({
  routes: [
    POST(runsPath, async (request, { params, from }) => {
      if (!authorized(request)) return new Response(null, { status: 401 });
      const { tenant } = params;
      const draft = await workflowDraft(tenant);
      const agentId = manualAgentId(draft);
      if (!agentId) return new Response(null, { status: 400 });
      const run = await createWorkflowRun(tenant, agentId, draft);
      if (!run) return new Response(null, { status: 400 });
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
    GET(runsPath, async (request, { params, attachSession, resolveSession }) => {
      if (!authorized(request)) return new Response(null, { status: 401 });
      const { tenant } = params;
      const run = await latestWorkflowRun(tenant);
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
    GET('/eve/v1/management/:tenant/workflow-draft', async (request, { params }) => {
      if (!authorized(request)) return new Response(null, { status: 401 });
      return Response.json(await workflowDraft(params.tenant));
    }),
    PUT('/eve/v1/management/:tenant/workflow-draft', async (request, { params }) => {
      if (!authorized(request)) return new Response(null, { status: 401 });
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
      if (!validWorkflowDraft(draft)) return new Response(null, { status: 400 });
      const { nodes, edges } = draft;
      await saveWorkflowDraft(params.tenant, {
        nodes: nodes.map(({ id, kind, value, x, y }: Record<string, unknown>) => ({
          id,
          kind,
          value,
          x,
          y,
        })),
        edges: edges.map(({ source, target }: Record<string, unknown>) => ({ source, target })),
      });
      return new Response(null, { status: 204 });
    }),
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
