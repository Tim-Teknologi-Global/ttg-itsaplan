import {
  db,
  issue,
  plannerEvent,
  project,
  projectColumn,
  team,
  teamWeeklyReportForecast,
  teamWeeklyReportSetting,
} from '@repo/db';
import { and, eq, gte, inArray, isNull, lte, notInArray, or, sql } from 'drizzle-orm';
import type { Static } from 'elysia';
import { plannerRoster } from '#modules/reports/planner-access';
import { plannerEventOccurrences } from '#modules/reports/planner-events';
import { HttpError } from '#shared/lib';
import type { weeklySettingsBody } from './manager-report-model';

type Settings = Static<typeof weeklySettingsBody>;
type Person = { id: string; name: string };
type Schedule = { capacityMinutes: number; standupMinutes: number; meetingMinutes: number };
type Allocation = { userId: string; projectId: number; projectName: string; minutes: number };
type DayPlan = { date: string; people: (Person & Schedule)[]; allocations: Allocation[] };
type Forecast = { days: DayPlan[]; settings: Settings };
const defaults: Settings = {
  dailyMinutes: 480,
  workDays: [1, 2, 3, 4, 5],
  standupMinutes: 0,
  meetingMinutes: 0,
  meetingDay: 5,
  targetPercent: 75,
  excludedIds: [],
  memberMinutes: {},
  availabilitySource: 'issues',
};
const dayMs = 86_400_000;
export const shiftReportDay = (date: string, days: number) =>
  new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);
const weekday = (date: string) => new Date(date).getUTCDay();
const dates = (from: string, to: string) =>
  Array.from({ length: (Date.parse(to) - Date.parse(from)) / dayMs + 1 }, (_, i) =>
    shiftReportDay(from, i),
  );

export function comparableWeek(from: string, to: string) {
  return weekday(from) === 1 && (to === shiftReportDay(from, 4) || to === shiftReportDay(from, 6));
}

export async function readWeeklySettings(teamId: number) {
  const [[row], roster] = await Promise.all([
    db
      .select({ settings: teamWeeklyReportSetting.settings })
      .from(teamWeeklyReportSetting)
      .where(eq(teamWeeklyReportSetting.teamId, teamId)),
    plannerRoster([teamId]),
  ]);
  const people = roster
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const stored = (row?.settings as Settings | undefined) ?? defaults;
  const ids = new Set(people.map(({ id }) => id));
  const settings: Settings = {
    ...stored,
    excludedIds: stored.excludedIds.filter((id) => ids.has(id)),
    memberMinutes: Object.fromEntries(
      Object.entries(stored.memberMinutes).filter(([id]) => ids.has(id)),
    ),
  };
  return { people, settings };
}

export async function storeWeeklySettings(teamId: number, settings: Settings) {
  const { people } = await readWeeklySettings(teamId);
  const ids = new Set(people.map(({ id }) => id));
  if ([...settings.excludedIds, ...Object.keys(settings.memberMinutes)].some((id) => !ids.has(id)))
    throw new HttpError(400, 'Settings must apply to current team members');
  await db.insert(teamWeeklyReportSetting).values({ teamId, settings }).onConflictDoUpdate({
    target: teamWeeklyReportSetting.teamId,
    set: { settings },
  });
  return { people, settings };
}

async function loadEvents(teamId: number, people: Person[], from: string, to: string) {
  const events = await db
    .select({
      userId: plannerEvent.userId,
      type: plannerEvent.type,
      startDate: plannerEvent.startDate,
      endDate: plannerEvent.endDate,
      minutesPerDay: plannerEvent.minutesPerDay,
      recurrence: plannerEvent.recurrence,
    })
    .from(plannerEvent)
    .innerJoin(team, eq(team.workspaceId, plannerEvent.workspaceId))
    .where(
      and(
        eq(team.id, teamId),
        or(isNull(plannerEvent.teamId), eq(plannerEvent.teamId, teamId)),
        or(
          isNull(plannerEvent.userId),
          inArray(
            plannerEvent.userId,
            people.map(({ id }) => id),
          ),
        ),
        inArray(plannerEvent.type, ['booking', 'day_off', 'sick_leave', 'vacation', 'holiday']),
        lte(plannerEvent.startDate, to),
        or(gte(plannerEvent.endDate, from), eq(plannerEvent.recurrence, 'yearly')),
      ),
    )
    .limit(10_001);
  if (events.length > 10_000) throw new HttpError(400, 'Report exceeds 10,000 Planner events');
  return events.flatMap((event) =>
    plannerEventOccurrences(event, from, to).map((occurrence) => ({ ...event, ...occurrence })),
  );
}

type PlannerEvent = Awaited<ReturnType<typeof loadEvents>>[number];

function buildSchedule(
  people: Person[],
  settings: Settings,
  events: PlannerEvent[],
  from: string,
  to: string,
) {
  const result = new Map<string, (Person & Schedule & { bookingMinutes: number })[]>();
  for (const date of dates(from, to)) {
    const active = events.filter((event) => event.startDate <= date && event.endDate >= date);
    const byPerson = new Map<string | null, PlannerEvent[]>();
    for (const event of active) {
      const existing = byPerson.get(event.userId);
      if (existing) existing.push(event);
      else byPerson.set(event.userId, [event]);
    }
    result.set(
      date,
      people.map((person) => {
        const dailyMinutes = Object.hasOwn(settings.memberMinutes, person.id)
          ? settings.memberMinutes[person.id]
          : settings.dailyMinutes;
        const duration = settings.workDays.includes(weekday(date)) ? dailyMinutes : 0;
        let leave = 0;
        let bookingMinutes = 0;
        for (const event of [...(byPerson.get(null) ?? []), ...(byPerson.get(person.id) ?? [])]) {
          if (event.type === 'booking')
            bookingMinutes += duration ? (event.minutesPerDay ?? duration) : 0;
          else leave += event.minutesPerDay ?? duration;
        }
        const capacityMinutes = Math.max(0, duration - leave);
        const standupMinutes = Math.min(capacityMinutes, settings.standupMinutes);
        const meetingMinutes =
          weekday(date) === settings.meetingDay
            ? Math.min(capacityMinutes - standupMinutes, settings.meetingMinutes)
            : 0;
        return { ...person, capacityMinutes, standupMinutes, meetingMinutes, bookingMinutes };
      }),
    );
  }
  return result;
}

function workingDays(from: string, to: string, workDays: number[]) {
  const length = (Date.parse(to) - Date.parse(from)) / dayMs + 1;
  if (length <= 0) return 0;
  const start = weekday(from);
  let count = Math.floor(length / 7) * workDays.length;
  for (let i = 0; i < length % 7; i++) if (workDays.includes((start + i) % 7)) count++;
  return count;
}

async function loadAllocations(
  teamId: number,
  people: Person[],
  settings: Settings,
  from: string,
  to: string,
) {
  const start = sql<string>`coalesce(${issue.startDate}, ${issue.dueDate})`;
  const end = sql<string>`coalesce(${issue.dueDate}, ${issue.startDate})`;
  const issues = await db
    .select({
      userId: issue.assigneeUserId,
      projectId: project.id,
      projectName: project.name,
      minutes: issue.estimateMinutes,
      from: start,
      to: end,
    })
    .from(issue)
    .innerJoin(project, eq(issue.projectId, project.id))
    .innerJoin(projectColumn, eq(issue.columnId, projectColumn.id))
    .where(
      and(
        eq(project.teamId, teamId),
        isNull(project.archivedAt),
        isNull(issue.archivedAt),
        inArray(
          issue.assigneeUserId,
          people.map(({ id }) => id),
        ),
        notInArray(projectColumn.stateType, ['completed', 'canceled']),
        lte(start, to),
        gte(end, from),
      ),
    )
    .limit(10_001);
  if (issues.length > 10_000) throw new HttpError(400, 'Report exceeds 10,000 scheduled issues');
  const byDay = new Map<string, Map<string, Allocation>>();
  let unestimatedIssues = 0;
  for (const item of issues) {
    if (
      !item.userId ||
      !workingDays(
        item.from > from ? item.from : from,
        item.to < to ? item.to : to,
        settings.workDays,
      )
    )
      continue;
    if (item.minutes == null) {
      unestimatedIssues++;
      continue;
    }
    const days = workingDays(item.from, item.to, settings.workDays);
    const perDay = Math.floor(item.minutes / days);
    const remainder = item.minutes % days;
    const first = item.from > from ? item.from : from;
    let dayIndex = workingDays(item.from, shiftReportDay(first, -1), settings.workDays);
    for (const date of dates(first, item.to < to ? item.to : to)) {
      if (!settings.workDays.includes(weekday(date))) continue;
      const minutes = perDay + Number(dayIndex++ < remainder);
      if (!minutes) continue;
      const allocations = byDay.get(date) ?? new Map<string, Allocation>();
      const key = JSON.stringify([item.userId, item.projectId]);
      const row = allocations.get(key);
      if (row) row.minutes += minutes;
      else
        allocations.set(key, {
          userId: item.userId,
          projectId: item.projectId,
          projectName: item.projectName,
          minutes,
        });
      byDay.set(date, allocations);
    }
  }
  return { byDay, unestimatedIssues };
}

export async function saveWeeklyForecast(teamId: number, from: string) {
  const today = new Date().toISOString().slice(0, 10);
  if (from.startsWith('0000-') || from > shiftReportDay(today, 366) || weekday(from) !== 1)
    throw new HttpError(400, 'Select a Monday within the next year');
  const to = shiftReportDay(from, 6);
  if (to < today) throw new HttpError(400, 'The selected week has ended');
  const { people, settings } = await readWeeklySettings(teamId);
  const excluded = new Set(settings.excludedIds);
  const included = people.filter(({ id }) => !excluded.has(id));
  const [events, allocations] = await Promise.all([
    loadEvents(teamId, included, from, to),
    loadAllocations(teamId, included, settings, from, to),
  ]);
  const schedule = buildSchedule(included, settings, events, from, to);
  const forecast: Forecast = {
    settings,
    days: [...schedule].map(([date, members]) => ({
      date,
      people: members.map(({ id, name, capacityMinutes, standupMinutes, meetingMinutes }) => ({
        id,
        name,
        capacityMinutes,
        standupMinutes,
        meetingMinutes,
      })),
      allocations: [...(allocations.byDay.get(date)?.values() ?? [])],
    })),
  };
  const [saved] = await db
    .insert(teamWeeklyReportForecast)
    .values({ teamId, weekStart: from, forecast })
    .onConflictDoNothing()
    .returning({ savedAt: teamWeeklyReportForecast.savedAt });
  if (!saved) throw new HttpError(409, 'A forecast is already saved for this week');
  return { savedAt: saved.savedAt.toISOString() };
}

export async function reportCapacity(teamId: number, from: string, to: string) {
  const { people, settings } = await readWeeklySettings(teamId);
  const excluded = new Set(settings.excludedIds);
  const included = people.filter(({ id }) => !excluded.has(id));
  const next = shiftReportDay(to, 7 - ((weekday(to) + 6) % 7));
  const end = shiftReportDay(next, 27);
  const [[saved], events, planned] = await Promise.all([
    comparableWeek(from, to)
      ? db
          .select({
            savedAt: teamWeeklyReportForecast.savedAt,
            forecast: teamWeeklyReportForecast.forecast,
          })
          .from(teamWeeklyReportForecast)
          .where(
            and(
              eq(teamWeeklyReportForecast.teamId, teamId),
              eq(teamWeeklyReportForecast.weekStart, from),
            ),
          )
      : [],
    loadEvents(teamId, included, from, end),
    settings.availabilitySource === 'issues'
      ? loadAllocations(teamId, included, settings, next, end)
      : null,
  ]);
  const calendar = buildSchedule(included, settings, events, from, end);
  const snapshot = saved ? (saved.forecast as Forecast) : null;
  const historical = snapshot
    ? snapshot.days.filter(({ date }) => date <= to)
    : dates(from, to).map((date) => ({ date, people: calendar.get(date)!, allocations: [] }));
  const utilization = new Map<string, Person & Schedule & { loggedMinutes: number }>();
  for (const day of historical)
    for (const row of day.people) {
      const person = utilization.get(row.id);
      if (person) {
        person.capacityMinutes += row.capacityMinutes;
        person.standupMinutes += row.standupMinutes;
        person.meetingMinutes += row.meetingMinutes;
      } else
        utilization.set(row.id, {
          id: row.id,
          name: row.name,
          loggedMinutes: 0,
          capacityMinutes: row.capacityMinutes,
          standupMinutes: row.standupMinutes,
          meetingMinutes: row.meetingMinutes,
        });
    }
  const availability = Array.from({ length: 4 }, (_, week) => {
    const from = shiftReportDay(next, 7 * week);
    const to = shiftReportDay(from, 6);
    const totals = new Map(
      included.map((person) => [
        person.id,
        {
          ...person,
          capacityMinutes: 0,
          committedMinutes: 0,
          availableMinutes: 0,
          overbookedMinutes: 0,
        },
      ]),
    );
    for (const date of dates(from, to)) {
      const issueMinutes = new Map<string, number>();
      for (const row of planned?.byDay.get(date)?.values() ?? [])
        issueMinutes.set(row.userId, (issueMinutes.get(row.userId) ?? 0) + row.minutes);
      for (const row of calendar.get(date)!) {
        const sum = totals.get(row.id)!;
        const committed =
          row.standupMinutes +
          row.meetingMinutes +
          (planned ? (issueMinutes.get(row.id) ?? 0) : row.bookingMinutes);
        sum.capacityMinutes += row.capacityMinutes;
        sum.committedMinutes += committed;
        sum.availableMinutes += Math.max(0, row.capacityMinutes - committed);
        sum.overbookedMinutes += Math.max(0, committed - row.capacityMinutes);
      }
    }
    return { from, to, people: [...totals.values()] };
  });
  return {
    utilization,
    availability,
    unestimatedIssues: planned?.unestimatedIssues ?? 0,
    settings: snapshot?.settings ?? settings,
    baseline: saved
      ? {
          savedAt: saved.savedAt.toISOString(),
          allocations: historical.flatMap(({ allocations }) => allocations),
        }
      : null,
  };
}
