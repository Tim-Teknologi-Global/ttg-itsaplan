import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listEveAgents, removeEveAgent } from '@/lib/api/endpoints/eveAgents';

export function useEveAgents(teamId: number) {
  const client = useQueryClient();
  const queryKey = ['eve-agents', teamId];
  const agents = useQuery({ queryKey, queryFn: () => listEveAgents(teamId), retry: false });
  const remove = useMutation({
    mutationFn: (id: string) => removeEveAgent(teamId, id),
    onSuccess: () => client.invalidateQueries({ queryKey }),
  });
  return { agents, remove };
}
