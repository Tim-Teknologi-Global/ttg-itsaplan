import { API_URL, apiFailure, request } from '@/lib/api/core/client';

export interface TimesheetItem {
  userId: string;
  userName: string;
  issueId: number;
  projectRef: string;
  sequenceNumber: number;
  title: string;
  days: Record<string, number>;
  totalMinutes: number;
}
export interface Timesheet {
  items: TimesheetItem[];
  total: number;
  page: number;
  pageSize: number;
  from: string;
  to: string;
  projectIds: number[];
  authors: {
    userId: string;
    userName: string;
    days: Record<string, number>;
    totalMinutes: number;
  }[];
  days: Record<string, number>;
  totalMinutes: number;
}
export interface TimesheetQuery {
  from: string;
  to: string;
  userId?: string;
  page?: number;
  pageSize?: number;
}
const params = (query: object) =>
  new URLSearchParams(
    Object.entries(query)
      .filter(([, value]) => value != null)
      .map(([key, value]) => [key, String(value)]),
  );
export const getTimesheet = (workspaceId: number, query: TimesheetQuery) =>
  request<Timesheet>(`/workspaces/${workspaceId}/reports/timesheet?${params(query)}`);
export async function downloadTimesheet(
  workspaceId: number,
  query: Pick<TimesheetQuery, 'from' | 'to' | 'userId'>,
) {
  const search = params(query);
  const response = await fetch(
    `${API_URL}/workspaces/${workspaceId}/reports/timesheet/export?${search}`,
    { credentials: 'include', cache: 'no-store' },
  );
  if (!response.ok) throw await apiFailure(response);
  return response.blob();
}

export interface PlannerIssue {
  id: number;
  projectId: number;
  projectRef: string;
  projectName: string;
  identifier: string;
  sequenceNumber: number;
  title: string;
  assigneeId: string | null;
  assigneeName: string | null;
  status: string;
  completed: boolean;
  startDate: string | null;
  dueDate: string | null;
}

export type PlannerProject = {
  id: number;
  ref: string;
  name: string;
  canRead: boolean;
  canCreate: boolean;
};

export const getPlanner = (workspaceId: number, from: string, to: string) =>
  request<{
    items: PlannerIssue[];
    projectIds: number[];
    projects: PlannerProject[];
    assignees: { id: string; name: string; projectIds: number[] }[];
  }>(`/workspaces/${workspaceId}/reports/planner?${params({ from, to })}`);

export async function downloadPlanner(
  workspaceId: number,
  query: {
    from: string;
    to: string;
    projectId?: string;
    assignee?: string;
    q?: string;
  },
) {
  const response = await fetch(
    `${API_URL}/workspaces/${workspaceId}/reports/planner/export?${params(query)}`,
    {
      credentials: 'include',
      cache: 'no-store',
    },
  );
  if (!response.ok) throw await apiFailure(response);
  return response.blob();
}

export const getTimesheetAuthors = (workspaceId: number, from: string, to: string) =>
  request<{ userId: string; userName: string }[]>(
    `/workspaces/${workspaceId}/reports/timesheet/authors?${params({ from, to })}`,
  );
