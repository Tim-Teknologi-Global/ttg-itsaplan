import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/lib/auth-client';
import {
  getTimesheetEntries,
  getTimesheetTimeline,
  getTimesheetOptions,
  type EntryQuery,
  type TimelineQuery,
  type ReportFilters,
  type TimesheetSettings,
  getTimesheetTemplates,
  saveTimesheetTemplate,
  deleteTimesheetTemplate,
} from '@/lib/api/endpoints/reports';

export function useWorklogReport(
  workspaceId: number,
  canViewAll: boolean,
  mode: 'timeline' | 'detailed',
  entries: EntryQuery,
  timeline: TimelineQuery,
  enabled: boolean,
) {
  const key = ['reports', workspaceId, 'worklogs', canViewAll] as const;
  return {
    entries: useQuery({
      queryKey: [...key, 'entries', entries],
      queryFn: () => getTimesheetEntries(workspaceId, entries),
      enabled: enabled && mode === 'detailed',
    }),
    timeline: useQuery({
      queryKey: [...key, 'timeline', timeline],
      queryFn: () => getTimesheetTimeline(workspaceId, timeline),
      enabled: enabled && mode === 'timeline',
    }),
  };
}

export function useTimesheetTemplates(workspaceId: number) {
  const { data: session } = useSession();
  return useQuery({
    queryKey: ['reports', workspaceId, 'timesheet-templates', session?.user.id],
    queryFn: () => getTimesheetTemplates(workspaceId),
    enabled: !!session,
  });
}

export function useSaveTimesheetTemplate(workspaceId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      name,
      filters,
    }: {
      id?: number;
      name: string;
      filters: TimesheetSettings;
    }) => saveTimesheetTemplate(workspaceId, { name, filters }, id),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ['reports', workspaceId, 'timesheet-templates'] }),
  });
}

export function useDeleteTimesheetTemplate(workspaceId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteTimesheetTemplate(workspaceId, id),
    onSuccess: () =>
      qc.invalidateQueries({ queryKey: ['reports', workspaceId, 'timesheet-templates'] }),
  });
}

export const useWorklogOptions = (
  workspaceId: number,
  canViewAll: boolean,
  filters: ReportFilters,
  enabled: boolean,
) =>
  useQuery({
    queryKey: ['reports', workspaceId, 'worklogs', canViewAll, 'options', filters],
    queryFn: () => getTimesheetOptions(workspaceId, filters),
    enabled,
  });
