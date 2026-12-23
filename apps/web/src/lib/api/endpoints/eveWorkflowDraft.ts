import { request } from '../core/client';

export type WorkflowNodeKind = 'trigger' | 'agent' | 'model' | 'mcp';
export type EveWorkflowDraft = {
  nodes: { id: string; kind: WorkflowNodeKind; value: string; x: number; y: number }[];
  edges: { source: string; target: string }[];
};

export type EveWorkflowRun = {
  id: string;
  createdAt: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  output: string;
};

const runEndpoint = (teamId: number) => `/teams/${teamId}/eve-workflow-run`;
export const getEveWorkflowRun = (teamId: number) =>
  request<EveWorkflowRun | null>(runEndpoint(teamId));
export const startEveWorkflowRun = (teamId: number) =>
  request<EveWorkflowRun>(runEndpoint(teamId), { method: 'POST' });

const endpoint = (teamId: number) => `/teams/${teamId}/eve-workflow-draft`;
export const getEveWorkflowDraft = (teamId: number) => request<EveWorkflowDraft>(endpoint(teamId));
export const saveEveWorkflowDraft = (teamId: number, draft: EveWorkflowDraft) =>
  request<void>(endpoint(teamId), { method: 'PUT', body: JSON.stringify(draft) });
