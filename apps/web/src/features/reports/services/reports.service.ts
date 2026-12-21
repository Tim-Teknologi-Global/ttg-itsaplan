import { useQuery } from '@tanstack/react-query';
import {
  getTimesheetEntries,
  getTimesheetTimeline,
  getTimesheetOptions,
  type EntryQuery,
  type TimelineQuery,
  type ReportFilters,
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
