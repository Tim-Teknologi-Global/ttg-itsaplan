import { db, plannerEvent, user } from '@repo/db';
import { and, asc, eq, gte, isNull, lte, or } from 'drizzle-orm';
import type { Static } from 'elysia';
import { listWorkspacePeople, seesWorkspace } from '#modules/workspaces/service';
import { HttpError } from '#shared/lib';
import type { PlannerEventInput } from './planner-events-model';
import { validateRange } from './service';

type EventInput = Static<typeof PlannerEventInput>;

function validateEventRange(from: string, to: string) {
  validateRange(from, to);
  if (from.startsWith('0000-')) throw new HttpError(400, 'Invalid date range');
}

function eventScope(workspaceId: number, selfUserId?: string) {
  return and(
    eq(plannerEvent.workspaceId, workspaceId),
    selfUserId ? eq(plannerEvent.userId, selfUserId) : undefined,
  );
}

export async function listPlannerEvents(
  workspaceId: number,
  from: string,
  to: string,
  selfUserId?: string,
) {
  validateEventRange(from, to);
  if (Date.parse(to) - Date.parse(from) >= 366 * 86_400_000)
    throw new HttpError(400, 'Limit the date range to 366 days');
  const [events, people] = await Promise.all([
    db
      .select({
        id: plannerEvent.id,
        type: plannerEvent.type,
        title: plannerEvent.title,
        startDate: plannerEvent.startDate,
        endDate: plannerEvent.endDate,
        minutesPerDay: plannerEvent.minutesPerDay,
        userId: plannerEvent.userId,
        userName: user.name,
      })
      .from(plannerEvent)
      .leftJoin(user, eq(user.id, plannerEvent.userId))
      .where(
        and(
          eq(plannerEvent.workspaceId, workspaceId),
          selfUserId
            ? or(eq(plannerEvent.userId, selfUserId), isNull(plannerEvent.userId))
            : undefined,
          lte(plannerEvent.startDate, to),
          gte(plannerEvent.endDate, from),
        ),
      )
      .orderBy(asc(plannerEvent.startDate), asc(plannerEvent.id)),
    selfUserId ? [] : listWorkspacePeople(workspaceId),
  ]);
  return { events, people: people.map(({ userId, name }) => ({ userId, name })) };
}

export async function savePlannerEvent(
  workspaceId: number,
  input: EventInput,
  selfUserId?: string,
  id?: number,
) {
  validateEventRange(input.startDate, input.endDate);
  if (selfUserId && input.userId !== selfUserId)
    throw new HttpError(403, 'You can only schedule your own events');
  if (input.userId === null && input.type !== 'holiday')
    throw new HttpError(400, 'Select a person for this event');
  if (input.userId && !(await seesWorkspace(workspaceId, input.userId)))
    throw new HttpError(404, 'Person not found in workspace');
  const title = input.type === 'sick_leave' ? '' : input.title.trim();
  const values = {
    ...input,
    title,
    minutesPerDay: input.type === 'note' ? null : input.minutesPerDay,
  };
  const [saved] =
    id === undefined
      ? await db
          .insert(plannerEvent)
          .values({ ...values, workspaceId })
          .returning({ id: plannerEvent.id })
      : await db
          .update(plannerEvent)
          .set(values)
          .where(and(eventScope(workspaceId, selfUserId), eq(plannerEvent.id, id)))
          .returning({ id: plannerEvent.id });
  if (!saved) throw new HttpError(404, 'Planner event not found');
  return saved;
}

export async function deletePlannerEvent(workspaceId: number, id: number, selfUserId?: string) {
  const [removed] = await db
    .delete(plannerEvent)
    .where(and(eventScope(workspaceId, selfUserId), eq(plannerEvent.id, id)))
    .returning({ id: plannerEvent.id });
  if (!removed) throw new HttpError(404, 'Planner event not found');
}
