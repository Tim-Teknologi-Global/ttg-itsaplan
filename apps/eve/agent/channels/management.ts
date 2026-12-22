import { timingSafeEqual } from 'node:crypto';
import { defineChannel, DELETE, GET, POST } from 'eve/channels';
import { createAgent, listAgents, removeAgent } from '../profiles';

function authorized(request: Request) {
  const token = process.env.EVE_MANAGEMENT_TOKEN;
  if (!token) return false;
  const actual = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from(`Bearer ${token}`);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

const path = '/eve/v1/management/:tenant/agents';
export default defineChannel({
  routes: [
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
