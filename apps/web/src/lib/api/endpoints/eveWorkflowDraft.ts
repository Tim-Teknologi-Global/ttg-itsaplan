import { request } from '../core/client';

export type WorkflowNodeKind = 'trigger' | 'agent' | 'model' | 'mcp';
export type EveWorkflowDraft = {
  nodes: { id: string; kind: WorkflowNodeKind; value: string; x: number; y: number }[];
  edges: { source: string; target: string }[];
};
export type EveWorkflowSnapshot = { draft: EveWorkflowDraft; revision: string };
export type EveWorkflow = { id: string; name: string; updatedAt: string };
export type EveWorkflowRun = {
  id: string;
  createdAt: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  output: string;
};

const collection = (teamId: number) => `/teams/${teamId}/eve-workflows`;
const workflow = (teamId: number, id: string) => `${collection(teamId)}/${encodeURIComponent(id)}`;
export const listEveWorkflows = (teamId: number) => request<EveWorkflow[]>(collection(teamId));
export const createEveWorkflow = (teamId: number, name: string, copyFrom?: string) =>
  request<EveWorkflow>(collection(teamId), {
    method: 'POST',
    body: JSON.stringify({ name, copyFrom }),
  });
export const renameEveWorkflow = (teamId: number, id: string, name: string) =>
  request<EveWorkflow>(workflow(teamId, id), { method: 'PATCH', body: JSON.stringify({ name }) });
export const deleteEveWorkflow = (teamId: number, id: string) =>
  request<void>(workflow(teamId, id), { method: 'DELETE' });
export const getEveWorkflowRun = (teamId: number, id: string) =>
  request<EveWorkflowRun | null>(`${workflow(teamId, id)}/latest-run`);
export const startEveWorkflowRun = (teamId: number, id: string) =>
  request<EveWorkflowRun>(`${workflow(teamId, id)}/latest-run`, { method: 'POST' });
export const getEveWorkflowDraft = (teamId: number, id: string) =>
  request<EveWorkflowSnapshot>(`${workflow(teamId, id)}/draft`);
export const saveEveWorkflowDraft = (teamId: number, id: string, snapshot: EveWorkflowSnapshot) =>
  request<EveWorkflowSnapshot>(`${workflow(teamId, id)}/draft`, {
    method: 'PUT',
    body: JSON.stringify(snapshot),
  });
