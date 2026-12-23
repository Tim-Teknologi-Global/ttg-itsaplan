import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createEveWorkflow,
  deleteEveWorkflow,
  getEveWorkflowDraft,
  getEveWorkflowRun,
  listEveWorkflows,
  renameEveWorkflow,
  saveEveWorkflowDraft,
  startEveWorkflowRun,
  type EveWorkflowSnapshot,
} from '@/lib/api/endpoints/eveWorkflowDraft';

export function useEveWorkflows(teamId: number) {
  const client = useQueryClient();
  const queryKey = ['eveWorkflows', teamId];
  const workflows = useQuery({ queryKey, queryFn: () => listEveWorkflows(teamId) });
  const onSuccess = () => client.invalidateQueries({ queryKey });
  const create = useMutation({
    mutationFn: ({ name, copyFrom }: { name: string; copyFrom?: string }) =>
      createEveWorkflow(teamId, name, copyFrom),
    onSuccess,
  });
  const rename = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => renameEveWorkflow(teamId, id, name),
    onSuccess,
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteEveWorkflow(teamId, id),
    onSuccess,
  });
  return { workflows, create, rename, remove };
}

export function useEveWorkflowDraft(teamId: number, id: string) {
  const client = useQueryClient();
  const queryKey = ['eveWorkflowDraft', teamId, id];
  const draft = useQuery({ queryKey, queryFn: () => getEveWorkflowDraft(teamId, id) });
  const save = useMutation({
    mutationFn: (snapshot: EveWorkflowSnapshot) => saveEveWorkflowDraft(teamId, id, snapshot),
    onSuccess: async (saved) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, saved);
      void client.invalidateQueries({ queryKey: ['eveWorkflows', teamId] });
    },
  });
  return { draft, save };
}

export function useEveWorkflowRun(teamId: number, id: string) {
  const client = useQueryClient();
  const queryKey = ['eveWorkflowRun', teamId, id];
  const run = useQuery({ queryKey, queryFn: () => getEveWorkflowRun(teamId, id) });
  const start = useMutation({
    mutationFn: () => startEveWorkflowRun(teamId, id),
    onSuccess: async (value) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, value);
    },
  });
  return { run, start };
}
