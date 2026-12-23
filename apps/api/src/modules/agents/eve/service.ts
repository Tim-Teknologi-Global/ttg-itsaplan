import { pinnedFetch } from '@repo/net';
import { HttpError } from '#shared/lib';
import type {
  createEveAgentBody,
  CreatedEveAgent,
  EveAgent,
  EveWorkflow,
  EveWorkflowDraft,
  EveWorkflowRun,
  EveWorkflowSnapshot,
} from './model';

async function send(
  teamId: number,
  method: 'GET' | 'POST' | 'DELETE' | 'PUT' | 'PATCH',
  resource: string,
  body?:
    | typeof createEveAgentBody.static
    | typeof EveWorkflowSnapshot.static
    | { name: string; copyFrom?: string },
) {
  const url = process.env.EVE_URL;
  const token = process.env.EVE_MANAGEMENT_TOKEN;
  if (!url || !token)
    throw new HttpError(503, 'Configure EVE_URL and EVE_MANAGEMENT_TOKEN on the planner API');
  const path = `/eve/v1/management/team-${teamId}/${resource}`;
  const response = await pinnedFetch(`${url.replace(/\/$/, '')}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
    timeoutMs: 10_000,
    maxBytes: 1_048_576,
  }).catch(() => null);
  if (response?.status === 409)
    throw new HttpError(409, 'The workflow draft changed. Reload the latest saved draft.');
  if (response?.status === 404) throw new HttpError(404, 'Autofactory workflow or agent not found');
  if (
    response?.status === 400 &&
    (resource === 'workflow-runs/latest' || resource.endsWith('/latest-run'))
  )
    throw new HttpError(400, 'Save a Manual Trigger connected to an agent owned by this team');
  if (response?.status === 400) throw new HttpError(400, 'Invalid Autofactory settings');
  if (!response?.ok) throw new HttpError(502, 'Check the Eve service URL and management token');
  return response;
}

export async function listEveAgents(teamId: number): Promise<(typeof EveAgent.static)[]> {
  return (await send(teamId, 'GET', 'agents')).json();
}

export async function createEveAgent(
  teamId: number,
  body: typeof createEveAgentBody.static,
): Promise<typeof CreatedEveAgent.static> {
  return (await send(teamId, 'POST', 'agents', body)).json();
}

export async function removeEveAgent(teamId: number, id: string) {
  await send(teamId, 'DELETE', `agents/${id}`);
}

export async function listWorkflows(teamId: number): Promise<(typeof EveWorkflow.static)[]> {
  return (await send(teamId, 'GET', 'workflows')).json();
}

export async function createWorkflow(teamId: number, body: { name: string; copyFrom?: string }) {
  return (await send(teamId, 'POST', 'workflows', body)).json();
}

export async function updateWorkflow(teamId: number, id: string, name: string) {
  return (await send(teamId, 'PATCH', `workflows/${id}`, { name })).json();
}

export async function deleteWorkflow(teamId: number, id: string) {
  await send(teamId, 'DELETE', `workflows/${id}`);
}

export async function getWorkflowDraft(
  teamId: number,
  id: string,
): Promise<typeof EveWorkflowSnapshot.static> {
  return (await send(teamId, 'GET', `workflows/${id}/draft`)).json();
}

export async function getLegacyWorkflowDraft(
  teamId: number,
): Promise<typeof EveWorkflowDraft.static> {
  return (await send(teamId, 'GET', 'workflow-draft')).json();
}

export async function saveWorkflowDraft(
  teamId: number,
  id: string,
  snapshot: typeof EveWorkflowSnapshot.static,
): Promise<typeof EveWorkflowSnapshot.static> {
  return (await send(teamId, 'PUT', `workflows/${id}/draft`, snapshot)).json();
}

export async function latestWorkflowRun(
  teamId: number,
  workflowId?: string,
): Promise<typeof EveWorkflowRun.static | null> {
  return (
    await send(
      teamId,
      'GET',
      workflowId ? `workflows/${workflowId}/latest-run` : 'workflow-runs/latest',
    )
  ).json();
}

export async function startWorkflowRun(
  teamId: number,
  workflowId: string,
): Promise<typeof EveWorkflowRun.static> {
  return (await send(teamId, 'POST', `workflows/${workflowId}/latest-run`)).json();
}
