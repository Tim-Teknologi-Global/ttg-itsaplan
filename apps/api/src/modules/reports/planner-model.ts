import { t } from 'elysia';
import { authorQuery } from './model';

export const plannerQuery = t.Composite([
  authorQuery,
  t.Object({
    teamId: t.Optional(t.Numeric()),
    assigneeIds: t.Optional(t.String({ maxLength: 4000 })),
  }),
]);
const plannerIssue = t.Object({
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
  stateType: t.String(),
  stateColor: t.String(),
  typeColor: t.Nullable(t.String()),
  typeName: t.Nullable(t.String()),
  priority: t.Nullable(t.String()),
  typeIcon: t.Nullable(t.String()),
  completed: t.Boolean(),
  startDate: t.Nullable(t.String()),
  dueDate: t.Nullable(t.String()),
});
export const PlannerDiscoveryResponse = t.Object({
  items: t.Array(plannerIssue),
  total: t.Number(),
  page: t.Number(),
  pageSize: t.Number(),
});
export const PlannerPeopleResponse = t.Array(t.Object({ id: t.String(), name: t.String() }));
export const PlannerResponse = t.Object({
  items: t.Array(plannerIssue),
  busy: t.Array(
    t.Object({
      assigneeId: t.String(),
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
      canEdit: t.Boolean(),
      canCreate: t.Boolean(),
    }),
  ),
  assignees: t.Array(
    t.Object({
      id: t.String(),
      name: t.String(),
      projectIds: t.Array(t.Number()),
      assignableProjectIds: t.Array(t.Number()),
      image: t.Nullable(t.String()),
    }),
  ),
});
