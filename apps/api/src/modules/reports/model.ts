import { t } from 'elysia';
import { pageQueryFields } from '#shared/pagination';

export const reportParams = t.Object({ workspaceId: t.Numeric() });
export const timesheetQuery = t.Object({
  from: t.String(),
  to: t.String(),
  userId: t.Optional(t.String()),
  ...pageQueryFields,
});
export const authorQuery = t.Object({ from: t.String(), to: t.String() });
export const plannerExportQuery = t.Object({
  from: t.String(),
  to: t.String(),
  projectId: t.Optional(t.Numeric()),
  assignee: t.Optional(t.String()),
  q: t.Optional(t.String()),
});
export const exportQuery = t.Object({
  from: t.String(),
  to: t.String(),
  userId: t.Optional(t.String()),
});
const author = t.Object({ userId: t.String(), userName: t.String() });
const daily = t.Record(t.String(), t.Number());
const item = t.Object({
  userId: t.String(),
  userName: t.String(),
  issueId: t.Number(),
  projectRef: t.String(),
  sequenceNumber: t.Number(),
  title: t.String(),
  days: daily,
  totalMinutes: t.Number(),
});
export const TimesheetResponse = t.Object({
  items: t.Array(item),
  total: t.Number(),
  page: t.Number(),
  pageSize: t.Number(),
  from: t.String(),
  to: t.String(),
  projectIds: t.Array(t.Number()),
  authors: t.Array(t.Intersect([author, t.Object({ days: daily, totalMinutes: t.Number() })])),
  days: daily,
  totalMinutes: t.Number(),
});
export const AuthorsResponse = t.Array(author);
