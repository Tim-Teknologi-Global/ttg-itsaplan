import { API_URL, apiFailure, request } from '@/lib/api/core/client';

export const plannerEventTypes = [
  'booking',
  'placeholder',
  'note',
  'day_off',
  'sick_leave',
  'vacation',
  'holiday',
] as const;

export interface PlannerEventInput {
  teamId: number | null;
  recurrence: 'none' | 'yearly';
  userId: string | null;
  type: (typeof plannerEventTypes)[number];
  title: string;
  startDate: string;
  endDate: string;
  minutesPerDay: number | null;
}

export interface PlannerEvent extends Omit<PlannerEventInput, 'type'> {
  type: PlannerEventInput['type'] | 'unavailable';
  canEdit: boolean;
  seriesStartDate: string;
  seriesEndDate: string;
  id: number;
  userName: string | null;
}

export interface PlannerEvents {
  events: PlannerEvent[];
  people: { userId: string; name: string }[];
}

const plannerEventsPath = (workspaceId: number) =>
  `/workspaces/${workspaceId}/reports/planner/events`;

export const getPlannerPeople = (workspaceId: number) =>
  request<{ id: string; name: string }[]>(`/workspaces/${workspaceId}/reports/planner/people`);

export const getPlannerEvents = (
  workspaceId: number,
  from: string,
  to: string,
  query: { teamId?: number; userIds?: string } = {},
) => request<PlannerEvents>(`${plannerEventsPath(workspaceId)}?${params({ from, to, ...query })}`);

export const savePlannerEvent = (workspaceId: number, input: PlannerEventInput, id?: number) =>
  request<{ id: number }>(
    id === undefined ? plannerEventsPath(workspaceId) : `${plannerEventsPath(workspaceId)}/${id}`,
    {
      method: id === undefined ? 'POST' : 'PUT',
      body: JSON.stringify(input),
    },
  );

export const deletePlannerEvent = (workspaceId: number, id: number) =>
  request<void>(`${plannerEventsPath(workspaceId)}/${id}`, { method: 'DELETE' });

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
export async function downloadTimesheet(workspaceId: number, query: ReportFilters) {
  const search = params(query);
  const response = await fetch(
    `${API_URL}/workspaces/${workspaceId}/reports/timesheet/export?${search}`,
    { credentials: 'include', cache: 'no-store' },
  );
  if (!response.ok) throw await apiFailure(response);
  return response.blob();
}

export type ReportFilters = Pick<TimesheetQuery, 'from' | 'to' | 'userId'> & {
  userIds?: string;
  teamIds?: string;
  projectIds?: string;
  initiativeIds?: string;
  issueIds?: string;
  weekdaysOnly?: 'true';
  cycleIds?: string;
};
export type ReportOption = {
  id: string;
  label: string;
  projectRef?: string;
  sequenceNumber?: number;
};
export type ReportOptions = Record<
  'users' | 'teams' | 'projects' | 'initiatives' | 'issues',
  ReportOption[]
> & { cycles: { id: string; label: string; teamId: number; projectId: number }[] };
export type TimesheetSettings = {
  filters: ReportFilters;
  preset?: string;
  mode: 'timeline' | 'detailed';
  bucket: 'day' | 'week' | 'month';
  timelineGrouping: string;
  detailedGrouping: string;
  sort: { key: EntrySort; direction: 'asc' | 'desc' };
};
export type TimesheetTemplate = { id: number; name: string; filters: TimesheetSettings };
export const getTimesheetTemplates = (workspaceId: number) =>
  request<TimesheetTemplate[]>(`/workspaces/${workspaceId}/reports/timesheet/templates`);
export const saveTimesheetTemplate = (
  workspaceId: number,
  body: Pick<TimesheetTemplate, 'name' | 'filters'>,
  id?: number,
) =>
  request<TimesheetTemplate>(
    `/workspaces/${workspaceId}/reports/timesheet/templates${id === undefined ? '' : `/${id}`}`,
    {
      method: id === undefined ? 'POST' : 'PUT',
      body: JSON.stringify(body),
    },
  );
export const deleteTimesheetTemplate = (workspaceId: number, id: number) =>
  request<void>(`/workspaces/${workspaceId}/reports/timesheet/templates/${id}`, {
    method: 'DELETE',
  });
export type ReportGroup = {
  groups: ReportOption[];
  totalMinutes: number;
  days?: Record<string, number>;
  count?: number;
};
export type ReportEntry = {
  id: number;
  userId: string;
  userName: string;
  teamId: number;
  teamName: string;
  projectId: number;
  projectName: string;
  initiativeId: number | null;
  initiativeName: string | null;
  issueId: number;
  projectRef: string;
  sequenceNumber: number;
  title: string;
  spentOn: string;
  minutes: number;
  note: string | null;
};
export type ReportWindow = ReportFilters & {
  all?: 'true';
  page?: number;
  pageSize?: number;
  grouping?: string;
};
export type EntrySort = 'date' | 'hours' | 'user' | 'project' | 'issue';
export type EntryQuery = ReportWindow & { sort?: EntrySort; direction?: 'asc' | 'desc' };
export type TimelineQuery = ReportWindow & { bucket?: 'day' | 'week' | 'month' };
export type ReportPage<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalMinutes: number;
  projectIds: number[];
  groups: ReportGroup[];
};
export type TimelineReport = ReportPage<ReportGroup> & { days: Record<string, number> };
export const getTimesheetEntries = (workspaceId: number, query: EntryQuery) =>
  request<ReportPage<ReportEntry>>(
    `/workspaces/${workspaceId}/reports/timesheet/entries?${params(query)}`,
  );
export const getTimesheetTimeline = (workspaceId: number, query: TimelineQuery) =>
  request<TimelineReport>(`/workspaces/${workspaceId}/reports/timesheet/timeline?${params(query)}`);
export const getTimesheetOptions = (workspaceId: number, query: ReportFilters) =>
  request<ReportOptions>(`/workspaces/${workspaceId}/reports/timesheet/options?${params(query)}`);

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
  stateType: string;
  stateColor: string;
  typeColor: string | null;
  typeName: string | null;
  priority: string | null;
  typeIcon: string | null;
  completed: boolean;
  startDate: string | null;
  dueDate: string | null;
}

export type PlannerProject = {
  id: number;
  ref: string;
  name: string;
  canRead: boolean;
  canEdit: boolean;
  canCreate: boolean;
};

export type PlannerDiscoveryQuery = {
  teamId?: number;
  q?: string;
  projectIds?: string;
  assigneeIds?: string;
  schedule?: 'scheduled' | 'unscheduled';
  page?: number;
  pageSize?: number;
};
export type PlannerDiscovery = {
  items: PlannerIssue[];
  total: number;
  page: number;
  pageSize: number;
};
export const getPlannerDiscovery = (workspaceId: number, query: PlannerDiscoveryQuery) =>
  request<PlannerDiscovery>(
    `/workspaces/${workspaceId}/reports/planner/discovery?${params(query)}`,
  );

export const getPlanner = (
  workspaceId: number,
  from: string,
  to: string,
  query: { teamId?: number; assigneeIds?: string } = {},
) =>
  request<{
    items: PlannerIssue[];
    busy: { assigneeId: string; startDate: string; dueDate: string }[];
    projectIds: number[];
    projects: PlannerProject[];
    assignees: {
      id: string;
      name: string;
      image: string | null;
      projectIds: number[];
      assignableProjectIds: number[];
    }[];
  }>(`/workspaces/${workspaceId}/reports/planner?${params({ from, to, ...query })}`);

export async function downloadPlanner(
  workspaceId: number,
  query: {
    from: string;
    to: string;
    teamId?: number;
    projectId?: string;
    projectIds?: string;
    assignee?: string;
    assigneeIds?: string;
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
