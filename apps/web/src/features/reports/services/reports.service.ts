import { useQuery } from '@tanstack/react-query';
import {
  getTimesheet,
  getTimesheetAuthors,
  type TimesheetQuery,
} from '@/lib/api/endpoints/reports';
import { qk } from '@/services/queryKeys';

export const useTimesheetQuery = (
  workspaceId: number,
  query: TimesheetQuery,
  canViewAll: boolean,
  enabled: boolean,
) =>
  useQuery({
    queryKey: qk.reportsTimesheet(workspaceId, query, canViewAll),
    queryFn: () => getTimesheet(workspaceId, query),
    enabled: enabled && workspaceId > 0,
    retry: false,
    placeholderData: undefined,
  });

export const useTimesheetAuthorsQuery = (
  workspaceId: number,
  from: string,
  to: string,
  enabled = true,
) =>
  useQuery({
    queryKey: qk.reportsAuthors(workspaceId, from, to),
    queryFn: () => getTimesheetAuthors(workspaceId, from, to),
    enabled: enabled && workspaceId > 0,
    retry: false,
  });
