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
export const plannerDiscoveryQuery = t.Object({
  teamId: t.Optional(t.Numeric()),
  q: t.Optional(t.String({ maxLength: 200 })),
  projectIds: t.Optional(t.String({ maxLength: 4000 })),
  assigneeIds: t.Optional(t.String({ maxLength: 4000 })),
  schedule: t.Optional(t.Union([t.Literal('scheduled'), t.Literal('unscheduled')])),
  ...pageQueryFields,
});
export const plannerExportQuery = t.Object({
  teamId: t.Optional(t.Numeric()),
  from: t.String(),
  to: t.String(),
  projectId: t.Optional(t.Numeric()),
  assignee: t.Optional(t.String()),
  projectIds: t.Optional(t.String({ maxLength: 4000 })),
  assigneeIds: t.Optional(t.String({ maxLength: 4000 })),
  q: t.Optional(t.String()),
});
const filterFields = {
  from: t.String(),
  to: t.String(),
  userId: t.Optional(t.String()),
  userIds: t.Optional(t.String()),
  teamIds: t.Optional(t.String()),
  projectIds: t.Optional(t.String()),
  initiativeIds: t.Optional(t.String()),
  issueIds: t.Optional(t.String()),
  cycleIds: t.Optional(t.String({ maxLength: 4000 })),
  weekdaysOnly: t.Optional(t.Literal('true')),
};
const grouping = t.Optional(t.String({ maxLength: 32 }));
const bucket = t.Optional(t.Union([t.Literal('day'), t.Literal('week'), t.Literal('month')]));
export const exportQuery = t.Object({ ...filterFields, grouping, bucket });
export const TimesheetTemplateInput = t.Object({
  name: t.String({ minLength: 1, maxLength: 100, pattern: '\\S' }),
  filters: t.Object({
    filters: t.Object(filterFields),
    preset: t.Optional(
      t.UnionEnum([
        'today',
        'yesterday',
        'thisWeek',
        'lastWeek',
        'thisMonth',
        'lastMonth',
        'yearToDate',
      ]),
    ),
    mode: t.UnionEnum(['timeline', 'detailed']),
    bucket: t.UnionEnum(['day', 'week', 'month']),
    timelineGrouping: t.String({ maxLength: 32 }),
    detailedGrouping: t.String({ maxLength: 32 }),
    sort: t.Object({
      key: t.UnionEnum(['date', 'hours', 'user', 'project', 'issue']),
      direction: t.UnionEnum(['asc', 'desc']),
    }),
  }),
});
export const TimesheetTemplate = t.Object({
  id: t.Number(),
  name: t.String(),
  filters: t.Record(t.String(), t.Any()),
});
export const TimesheetTemplates = t.Array(TimesheetTemplate);
export const timesheetTemplateParams = t.Object({ workspaceId: t.Numeric(), id: t.Numeric() });
export const reportTimelineQuery = t.Object({
  ...filterFields,
  all: t.Optional(t.Literal('true')),
  ...pageQueryFields,
  grouping,
  bucket,
});
export const reportEntriesQuery = t.Object({
  ...filterFields,
  all: t.Optional(t.Literal('true')),
  ...pageQueryFields,
  grouping,
  sort: t.Optional(
    t.Union([
      t.Literal('date'),
      t.Literal('hours'),
      t.Literal('user'),
      t.Literal('project'),
      t.Literal('issue'),
    ]),
  ),
  direction: t.Optional(t.Union([t.Literal('asc'), t.Literal('desc')])),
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

const reportOption = t.Object({ id: t.String(), label: t.String() });
const groupPath = t.Array(
  t.Object({
    ...reportOption.properties,
    projectRef: t.Optional(t.String()),
    sequenceNumber: t.Optional(t.Number()),
  }),
);
const reportGroup = t.Object({ groups: groupPath, totalMinutes: t.Number(), days: daily });
const reportTotals = {
  total: t.Number(),
  page: t.Number(),
  pageSize: t.Number(),
  totalMinutes: t.Number(),
  projectIds: t.Array(t.Number()),
};
export const ReportTimelineResponse = t.Object({
  ...reportTotals,
  items: t.Array(reportGroup),
  groups: t.Array(reportGroup),
  days: daily,
});
export const ReportOptionsResponse = t.Object({
  users: t.Array(reportOption),
  teams: t.Array(reportOption),
  projects: t.Array(reportOption),
  initiatives: t.Array(reportOption),
  issues: t.Array(reportOption),
  cycles: t.Array(
    t.Object({ id: t.String(), label: t.String(), teamId: t.Number(), projectId: t.Number() }),
  ),
});
export const ReportEntriesResponse = t.Object({
  ...reportTotals,
  groups: t.Array(t.Object({ groups: groupPath, totalMinutes: t.Number(), count: t.Number() })),
  items: t.Array(
    t.Object({
      id: t.Number(),
      userId: t.String(),
      userName: t.String(),
      teamId: t.Number(),
      teamName: t.String(),
      projectId: t.Number(),
      projectName: t.String(),
      projectKey: t.String(),
      initiativeId: t.Nullable(t.Number()),
      initiativeName: t.Nullable(t.String()),
      issueId: t.Number(),
      projectRef: t.String(),
      sequenceNumber: t.Number(),
      title: t.String(),
      spentOn: t.String(),
      minutes: t.Number(),
      note: t.Nullable(t.String()),
    }),
  ),
});
