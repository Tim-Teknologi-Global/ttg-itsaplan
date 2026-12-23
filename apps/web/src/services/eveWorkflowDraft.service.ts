import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getEveWorkflowDraft,
  saveEveWorkflowDraft,
  type EveWorkflowDraft,
} from '@/lib/api/endpoints/eveWorkflowDraft';

export function useEveWorkflowDraft(teamId: number) {
  const client = useQueryClient();
  const queryKey = ['eveWorkflowDraft', teamId];
  const draft = useQuery({ queryKey, queryFn: () => getEveWorkflowDraft(teamId) });
  const save = useMutation({
    mutationFn: (value: EveWorkflowDraft) => saveEveWorkflowDraft(teamId, value),
    onSuccess: (_result, value) => client.setQueryData(queryKey, value),
  });
  return { draft, save };
}
