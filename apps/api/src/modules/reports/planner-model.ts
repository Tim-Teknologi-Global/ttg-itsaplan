import { t } from 'elysia';
import { authorQuery } from './model';

export const plannerQuery = authorQuery;
export const PlannerResponse = t.Object({
  items: t.Array(
    t.Object({
      id: t.Number(),
      projectId: t.Number(),
      projectRef: t.String(),
      projectName: t.String(),
      identifier: t.String(),
      sequenceNumber: t.Number(),
      title: t.String(),
      assigneeId: t.Nullable(t.String()),
      assigneeName: t.Nullable(t.String()),
      status: t.String(),
      completed: t.Boolean(),
      startDate: t.Nullable(t.String()),
      dueDate: t.Nullable(t.String()),
    }),
  ),
  projectIds: t.Array(t.Number()),
  projects: t.Array(
    t.Object({
      id: t.Number(),
      ref: t.String(),
      name: t.String(),
      canRead: t.Boolean(),
      canCreate: t.Boolean(),
    }),
  ),
  assignees: t.Array(
    t.Object({ id: t.String(), name: t.String(), projectIds: t.Array(t.Number()) }),
  ),
});
