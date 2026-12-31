import { API_URL, apiFailure, request } from '@/lib/api/core/client';

export type ReportRange = { from: string; to: string };
export type WeeklyInput = ReportRange & { projectIds?: number[]; notes?: string };
export type DevelopmentInput = ReportRange & { projectId: number };
export type Multiplier = { userId: string; multiplier: number };
export type UtilRow = {
  id: string;
  name: string;
  loggedMinutes: number;
  standupMinutes: number;
  meetingMinutes: number;
  capacityMinutes: number;
};
export type CompareRow = { name: string; plannedMinutes: number; actualMinutes: number };
export type AvailabilityRow = {
  id: string;
  name: string;
  capacityMinutes: number;
  availableMinutes: number;
  committedMinutes: number;
  overbookedMinutes: number;
};
export type WeeklySettings = {
  dailyMinutes: number;
  workDays: number[];
  standupMinutes: number;
  meetingMinutes: number;
  meetingDay: number;
  targetPercent: number;
  excludedIds: string[];
  memberMinutes: Record<string, number>;
  availabilitySource: 'issues' | 'bookings';
};
export type WeeklyReport = ReportRange & {
  teamName: string;
  preparedBy: string;
  totalMinutes: number;
  byProject: { id: number; name: string; minutes: number }[];
  byPerson: { id: string; name: string; minutes: number }[];
  targetPercent: number;
  utilization: UtilRow[];
  availability: { from: string; to: string; people: AvailabilityRow[] }[];
  unestimatedIssues: number;
  comparison: null | {
    savedAt: string;
    byPerson: CompareRow[];
    byProject: CompareRow[];
    byPersonProject: CompareRow[];
  };
};
export type DevelopmentReport = {
  projectName: string;
  rows: (Multiplier & {
    id: number;
    spentOn: string;
    userName: string;
    task: string;
    minutes: number;
    adjustedMinutes: number;
  })[];
  totalMinutes: number;
  adjustedMinutes: number;
};
const path = (teamId: number) => `/teams/${teamId}/reports/manager`;
const post = (input: object) => ({ method: 'POST', body: JSON.stringify(input) });
export const managerReportProjects = (teamId: number) =>
  request<{ projects: { id: number; name: string }[] }>(path(teamId));
export const weeklyReport = (teamId: number, input: WeeklyInput) =>
  request<WeeklyReport>(`${path(teamId)}/weekly`, post(input));
export const getWeeklySettings = (teamId: number) =>
  request<{ people: { id: string; name: string }[]; settings: WeeklySettings }>(
    `${path(teamId)}/weekly/settings`,
  );
export const putWeeklySettings = (teamId: number, settings: WeeklySettings) =>
  request<{ people: { id: string; name: string }[]; settings: WeeklySettings }>(
    `${path(teamId)}/weekly/settings`,
    { method: 'PUT', body: JSON.stringify(settings) },
  );
export const saveWeeklyBaseline = (teamId: number, from: string) =>
  request<{ savedAt: string }>(`${path(teamId)}/weekly/forecast`, post({ from }));
export const developmentReport = (teamId: number, input: DevelopmentInput) =>
  request<DevelopmentReport>(`${path(teamId)}/development`, post(input));
export const saveReportMultipliers = (
  teamId: number,
  projectId: number,
  multipliers: Multiplier[],
) =>
  request<void>(`${path(teamId)}/development/multipliers`, {
    method: 'PUT',
    body: JSON.stringify({ projectId, multipliers }),
  });
export async function downloadManagerReport(
  teamId: number,
  type: 'weekly' | 'development',
  input: WeeklyInput | DevelopmentInput,
) {
  const response = await fetch(`${API_URL}${path(teamId)}/${type}/export`, {
    ...post(input),
    credentials: 'include',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!response.ok) throw await apiFailure(response);
  return response.blob();
}
