import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deletePlannerEvent,
  getPlannerEvents,
  savePlannerEvent,
  type PlannerEventInput,
} from '@/lib/api/endpoints/reports';

export function usePlannerEvents(
  workspaceId: number,
  userId: string | undefined,
  canViewAll: boolean,
  from: string,
  to: string,
  enabled: boolean,
  filters: { teamId?: number; userIds?: string } = {},
) {
  return useQuery({
    queryKey: ['reports', workspaceId, 'planner', 'events', userId, canViewAll, from, to, filters],
    queryFn: () => getPlannerEvents(workspaceId, from, to, filters),
    enabled: enabled && !!userId,
  });
}

export function usePlannerEventActions(workspaceId: number, id?: number) {
  const client = useQueryClient();
  const onSuccess = () =>
    client.invalidateQueries({ queryKey: ['reports', workspaceId, 'planner', 'events'] });
  const save = useMutation({
    mutationFn: (input: PlannerEventInput) => savePlannerEvent(workspaceId, input, id),
    onSuccess,
  });
  const remove = useMutation({
    mutationFn: (eventId: number) => deletePlannerEvent(workspaceId, eventId),
    onSuccess,
  });
  return { save, remove };
}
