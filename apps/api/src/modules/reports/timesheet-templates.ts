import { db, timesheetFilterTemplate } from '@repo/db';
import { and, asc, eq } from 'drizzle-orm';
import { HttpError } from '#shared/lib';

const scope = (workspaceId: number, userId: string) =>
  and(
    eq(timesheetFilterTemplate.workspaceId, workspaceId),
    eq(timesheetFilterTemplate.userId, userId),
  );

export async function listTimesheetTemplates(workspaceId: number, userId: string) {
  return db
    .select({
      id: timesheetFilterTemplate.id,
      name: timesheetFilterTemplate.name,
      filters: timesheetFilterTemplate.filters,
    })
    .from(timesheetFilterTemplate)
    .where(scope(workspaceId, userId))
    .orderBy(asc(timesheetFilterTemplate.name), asc(timesheetFilterTemplate.id));
}

export async function saveTimesheetTemplate(
  workspaceId: number,
  userId: string,
  input: { name: string; filters: Record<string, unknown> },
  id?: number,
) {
  const [saved] =
    id === undefined
      ? await db
          .insert(timesheetFilterTemplate)
          .values({ ...input, workspaceId, userId })
          .returning({
            id: timesheetFilterTemplate.id,
            name: timesheetFilterTemplate.name,
            filters: timesheetFilterTemplate.filters,
          })
      : await db
          .update(timesheetFilterTemplate)
          .set(input)
          .where(and(scope(workspaceId, userId), eq(timesheetFilterTemplate.id, id)))
          .returning({
            id: timesheetFilterTemplate.id,
            name: timesheetFilterTemplate.name,
            filters: timesheetFilterTemplate.filters,
          });
  if (!saved) throw new HttpError(404, 'Timesheet template not found');
  return saved;
}

export async function deleteTimesheetTemplate(workspaceId: number, userId: string, id: number) {
  const [removed] = await db
    .delete(timesheetFilterTemplate)
    .where(and(scope(workspaceId, userId), eq(timesheetFilterTemplate.id, id)))
    .returning({ id: timesheetFilterTemplate.id });
  if (!removed) throw new HttpError(404, 'Timesheet template not found');
}
