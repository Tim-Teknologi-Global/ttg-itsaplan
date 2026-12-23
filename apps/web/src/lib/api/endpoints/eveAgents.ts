import { request } from '../core/client';

export type EveAgent = { id: string; name: string; model: string };
export type EveAgentInput = Omit<EveAgent, 'id'> & {
  instructions: string;
  apiKey: string;
  baseUrl?: string;
  contextWindowTokens?: number;
};

const endpoint = (teamId: number) => `/teams/${teamId}/eve-agents`;

export const listEveAgents = (teamId: number) => request<EveAgent[]>(endpoint(teamId));

export const createEveAgent = (teamId: number, input: EveAgentInput) =>
  request<EveAgent & { token: string }>(endpoint(teamId), {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const removeEveAgent = (teamId: number, id: string) =>
  request<void>(`${endpoint(teamId)}/${id}`, { method: 'DELETE' });
