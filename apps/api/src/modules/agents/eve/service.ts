import { pinnedFetch } from '@repo/net';
import { HttpError } from '#shared/lib';
import type { createEveAgentBody, CreatedEveAgent, EveAgent } from './model';

async function send(
  teamId: number,
  method: 'GET' | 'POST' | 'DELETE',
  id?: string,
  body?: typeof createEveAgentBody.static,
) {
  const url = process.env.EVE_URL;
  const token = process.env.EVE_MANAGEMENT_TOKEN;
  if (!url || !token)
    throw new HttpError(503, 'Configure EVE_URL and EVE_MANAGEMENT_TOKEN on the planner API');
  const path = `/eve/v1/management/team-${teamId}/agents`;
  const response = await pinnedFetch(`${url.replace(/\/$/, '')}${path}${id ? `/${id}` : ''}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
    timeoutMs: 10_000,
    maxBytes: 1_048_576,
  }).catch(() => null);
  if (response?.status === 404 && method === 'DELETE')
    throw new HttpError(404, 'Eve agent not found');
  if (response?.status === 400) throw new HttpError(400, 'Invalid Eve agent settings');
  if (!response?.ok) throw new HttpError(502, 'Check the Eve service URL and management token');
  return response;
}

export async function listEveAgents(teamId: number): Promise<(typeof EveAgent.static)[]> {
  return (await send(teamId, 'GET')).json();
}

export async function createEveAgent(
  teamId: number,
  body: typeof createEveAgentBody.static,
): Promise<typeof CreatedEveAgent.static> {
  return (await send(teamId, 'POST', undefined, body)).json();
}

export async function removeEveAgent(teamId: number, id: string) {
  await send(teamId, 'DELETE', id);
}
