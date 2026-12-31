import { db, plannerEvent, user } from '@repo/db';
import { and, asc, eq, gte, isNull, lte, or, inArray } from 'drizzle-orm';
import type { Static } from 'elysia';
import { listWorkspacePeople, seesWorkspace } from '#modules/workspaces/service';
import { HttpError } from '#shared/lib';
import { plannerRoster, plannerTeams } from './planner-access';
import type { PlannerEventInput } from './planner-events-model';
import { validateRange } from './service';

type EventInput = Static<typeof PlannerEventInput>;

function validateEventRange(from: string, to: string) {
  validateRange(from, to);
  if (from.startsWith('0000-')) throw new HttpError(400, 'Invalid date range');
}

export function plannerEventOccurrences(
  event: Pick<typeof plannerEvent.$inferSelect, 'startDate' | 'endDate' | 'recurrence'>,
  from: string,
  to: string,
) {
  const { startDate, endDate } = event;
  if (event.recurrence === 'none') return [{ startDate, endDate }];
  const duration = Date.parse(endDate) - Date.parse(startDate);
  const dates: { startDate: string; endDate: string }[] = [];
  const firstYear = Math.max(Number(startDate.slice(0, 4)), Number(from.slice(0, 4)) - 1);
  for (let year = firstYear; year <= Number(to.slice(0, 4)); year++) {
    const start = `${String(year).padStart(4, '0')}${startDate.slice(4)}`;
    const day = new Date(start);
    if (day.toISOString().slice(0, 10) !== start) continue;
    const end = new Date(day.getTime() + duration).toISOString().slice(0, 10);
    if (start <= to && end >= from) dates.push({ startDate: start, endDate: end });
  }
  return dates;
}

export async function listPlannerEvents(
  workspaceId: number,
  from: string,
  to: string,
  currentUserId: string,
  canViewAll: boolean,
  query: { teamId?: number; userIds?: string } = {},
) {
  validateEventRange(from, to);
  if (Date.parse(to) - Date.parse(from) >= 366 * 86400000)
    throw new HttpError(400, 'Limit the date range to 366 days');
  const ids = query.userIds?.split(',').filter(Boolean);
  const teams = await plannerTeams(workspaceId, currentUserId, query.teamId);
  const scoped = query.teamId !== undefined || !!ids?.length;
  const roster = scoped ? await plannerRoster(teams, ids) : [];
  const visibleIds = roster.map((person) => person.id);
  const relevantTeams = ids?.length ? roster.map((person) => person.teamId) : teams;
  const rows = await db
    .select({ event: plannerEvent, userName: user.name })
    .from(plannerEvent)
    .leftJoin(user, eq(user.id, plannerEvent.userId))
    .where(
      and(
        eq(plannerEvent.workspaceId, workspaceId),
        lte(plannerEvent.startDate, to),
        or(gte(plannerEvent.endDate, from), eq(plannerEvent.recurrence, 'yearly')),
        or(isNull(plannerEvent.teamId), inArray(plannerEvent.teamId, relevantTeams)),
        !scoped && canViewAll
          ? undefined
          : or(
              isNull(plannerEvent.userId),
              scoped
                ? inArray(plannerEvent.userId, visibleIds)
                : eq(plannerEvent.userId, currentUserId),
            ),
      ),
    )
    .orderBy(asc(plannerEvent.startDate), asc(plannerEvent.id));
  const events = rows.flatMap(({ event, userName }) =>
    plannerEventOccurrences(event, from, to).map((occurrence) => {
      const { createdBy, ...fields } = event;
      const own = event.userId === currentUserId;
      const redacted = event.userId !== null && !own && !canViewAll;
      return {
        ...fields,
        ...occurrence,
        userName,
        type: redacted ? ('unavailable' as const) : event.type,
        title: redacted ? '' : event.title,
        minutesPerDay: redacted ? null : event.minutesPerDay,
        recurrence: redacted ? ('none' as const) : event.recurrence,
        canEdit: own || canViewAll || (event.userId === null && createdBy === currentUserId),
        seriesStartDate: redacted ? occurrence.startDate : event.startDate,
        seriesEndDate: redacted ? occurrence.endDate : event.endDate,
      };
    }),
  );
  const people = !canViewAll
    ? []
    : scoped
      ? roster.map(({ id, name }) => ({ userId: id, name }))
      : await listWorkspacePeople(workspaceId);
  return {
    events,
    people: [...new Map(people.map(({ userId, name }) => [userId, { userId, name }])).values()],
  };
}

async function editableEvent(
  workspaceId: number,
  id: number,
  currentUserId: string,
  canViewAll: boolean,
) {
  const teams = await plannerTeams(workspaceId, currentUserId);
  return and(
    eq(plannerEvent.workspaceId, workspaceId),
    eq(plannerEvent.id, id),
    or(isNull(plannerEvent.teamId), inArray(plannerEvent.teamId, teams)),
    canViewAll
      ? undefined
      : or(
          eq(plannerEvent.userId, currentUserId),
          and(isNull(plannerEvent.userId), eq(plannerEvent.createdBy, currentUserId)),
        ),
  );
}

export async function savePlannerEvent(
  workspaceId: number,
  input: EventInput,
  currentUserId: string,
  canViewAll: boolean,
  id?: number,
) {
  validateEventRange(input.startDate, input.endDate);
  const teamId = input.teamId ?? null;
  const recurrence = input.recurrence ?? 'none';
  const shareable = input.type === 'holiday' || input.type === 'booking';
  if (
    recurrence === 'yearly' &&
    (!shareable || Date.parse(input.endDate) - Date.parse(input.startDate) >= 365 * 86400000)
  )
    throw new HttpError(400, 'Only holidays and bookings shorter than a year can repeat');
  if (input.userId === null && !shareable)
    throw new HttpError(400, 'Select a person for this event');
  // Members coordinate team holidays and bookings without waiting for admin approval.
  if (input.userId === null && teamId === null && (!canViewAll || input.type !== 'holiday'))
    throw new HttpError(403, 'Shared events require a team');
  if (input.userId && input.userId !== currentUserId && !canViewAll)
    throw new HttpError(403, 'You can only schedule your own events');
  if (teamId !== null) {
    const teams = await plannerTeams(workspaceId, currentUserId, teamId);
    if (input.userId && !(await plannerRoster(teams, [input.userId])).length)
      throw new HttpError(404, 'Person not found in team');
  } else if (input.userId && !(await seesWorkspace(workspaceId, input.userId)))
    throw new HttpError(404, 'Person not found in workspace');
  const values = {
    ...input,
    teamId,
    recurrence,
    title: input.type === 'sick_leave' ? '' : input.title.trim(),
    minutesPerDay: input.type === 'note' ? null : input.minutesPerDay,
  };
  const [saved] =
    id === undefined
      ? await db
          .insert(plannerEvent)
          .values({ ...values, workspaceId, createdBy: currentUserId })
          .returning({ id: plannerEvent.id })
      : await db
          .update(plannerEvent)
          .set(values)
          .where(await editableEvent(workspaceId, id, currentUserId, canViewAll))
          .returning({ id: plannerEvent.id });
  if (!saved) throw new HttpError(404, 'Planner event not found');
  return saved;
}

export async function deletePlannerEvent(
  workspaceId: number,
  id: number,
  currentUserId: string,
  canViewAll: boolean,
) {
  const [removed] = await db
    .delete(plannerEvent)
    .where(await editableEvent(workspaceId, id, currentUserId, canViewAll))
    .returning({ id: plannerEvent.id });
  if (!removed) throw new HttpError(404, 'Planner event not found');
}
