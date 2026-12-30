import { Elysia, t } from 'elysia';
import { authContext } from '#shared/auth-context';
import { requireUser } from '#shared/access';
import { HttpError } from '#shared/lib';
import { noContent } from '#shared/http';
import { isMcpRequest, boundProjectIds } from '#shared/mcp-request';
import { assertWorkspaceOpen } from '#shared/workspace-locks';
import { getWorkspaceRole, seesWorkspace } from '#modules/workspaces/service';
import { commonErrors } from '#shared/responses';
import {
  AuthorsResponse,
  authorQuery,
  reportParams,
  TimesheetResponse,
  timesheetQuery,
  exportQuery,
  reportEntriesQuery,
  ReportEntriesResponse,
  ReportTimelineResponse,
  ReportOptionsResponse,
  reportTimelineQuery,
  plannerExportQuery,
  plannerDiscoveryQuery,
  TimesheetTemplate,
  TimesheetTemplates,
  TimesheetTemplateInput,
  timesheetTemplateParams,
} from './model';
import { reportEntries, reportOptions, reportTimeline } from './worklog-report';
import { listAuthors, listTimesheet } from './service';
import { exportTimesheet } from './export';
import {
  deleteTimesheetTemplate,
  listTimesheetTemplates,
  saveTimesheetTemplate,
} from './timesheet-templates';
import {
  plannerQuery,
  PlannerDiscoveryResponse,
  PlannerPeopleResponse,
  PlannerResponse,
} from './planner-model';
import { plannerDiscovery, plannerIssues, plannerExport } from './planner';
import { plannerPeople } from './planner-access';
import {
  PlannerEventInput,
  PlannerEventsResponse,
  plannerEventParams,
  plannerEventsQuery,
} from './planner-events-model';
import { listPlannerEvents, savePlannerEvent, deletePlannerEvent } from './planner-events';

const savedEvent = t.Object({ id: t.Number() });

export const reportRoutes = new Elysia({ name: 'reports', detail: { tags: ['Reports'] } })
  .use(authContext)
  .macro({
    workspaceReportAccess: {
      beforeHandle({ request }) {
        if (isMcpRequest(request.headers) || boundProjectIds(request.headers))
          throw new HttpError(403, 'This report requires workspace access');
      },
    },
    reportAccess: {
      async resolve({ params, user }) {
        const current = requireUser(user);
        const workspaceId = Number((params as { workspaceId: number }).workspaceId);
        const role = await getWorkspaceRole(workspaceId, current.id);
        const canViewAll = role === 'owner' || role === 'admin';
        if (!canViewAll && !(await seesWorkspace(workspaceId, current.id)))
          throw new HttpError(404, 'Workspace not found');
        await assertWorkspaceOpen(workspaceId);
        return { selfUserId: canViewAll ? undefined : current.id };
      },
    },
  })
  .get(
    '/workspaces/:workspaceId/reports/planner',
    ({ params, query, user, request, selfUserId }) =>
      plannerIssues(params.workspaceId, requireUser(user).id, request.headers, query, selfUserId),
    {
      params: reportParams,
      query: plannerQuery,
      reportAccess: true,
      response: { 200: PlannerResponse, ...commonErrors },
      detail: { summary: 'Get workspace Planner issues' },
    },
  )
  .get(
    '/workspaces/:workspaceId/reports/planner/people',
    ({ params, user }) => plannerPeople(params.workspaceId, requireUser(user).id),
    {
      params: reportParams,
      reportAccess: true,
      workspaceReportAccess: true,
      response: { 200: PlannerPeopleResponse, ...commonErrors },
      detail: { summary: 'List workspace Planner people' },
    },
  )
  .get(
    '/workspaces/:workspaceId/reports/planner/events',
    ({ params, query, selfUserId, user, set }) => {
      set.headers['cache-control'] = 'private, no-store';
      return listPlannerEvents(
        params.workspaceId,
        query.from,
        query.to,
        requireUser(user).id,
        selfUserId === undefined,
        query,
      );
    },
    {
      params: reportParams,
      query: plannerEventsQuery,
      reportAccess: true,
      workspaceReportAccess: true,
      response: { 200: PlannerEventsResponse, ...commonErrors },
      detail: { summary: 'List workspace Planner events' },
    },
  )
  .post(
    '/workspaces/:workspaceId/reports/planner/events',
    async ({ params, body, selfUserId, user, set }) => {
      const event = await savePlannerEvent(
        params.workspaceId,
        body,
        requireUser(user).id,
        selfUserId === undefined,
      );
      set.status = 201;
      return event;
    },
    {
      params: reportParams,
      body: PlannerEventInput,
      reportAccess: true,
      workspaceReportAccess: true,
      response: { 201: savedEvent, ...commonErrors },
      detail: { summary: 'Create a Planner event' },
    },
  )
  .put(
    '/workspaces/:workspaceId/reports/planner/events/:eventId',
    ({ params, body, selfUserId, user }) =>
      savePlannerEvent(
        params.workspaceId,
        body,
        requireUser(user).id,
        selfUserId === undefined,
        params.eventId,
      ),
    {
      params: plannerEventParams,
      body: PlannerEventInput,
      reportAccess: true,
      workspaceReportAccess: true,
      response: { 200: savedEvent, ...commonErrors },
      detail: { summary: 'Update a Planner event' },
    },
  )
  .delete(
    '/workspaces/:workspaceId/reports/planner/events/:eventId',
    async ({ params, selfUserId, user }) => {
      await deletePlannerEvent(
        params.workspaceId,
        params.eventId,
        requireUser(user).id,
        selfUserId === undefined,
      );
      return noContent();
    },
    {
      params: plannerEventParams,
      reportAccess: true,
      workspaceReportAccess: true,
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Delete a Planner event' },
    },
  )
  .get(
    '/workspaces/:workspaceId/reports/planner/discovery',
    ({ params, query, user, request, selfUserId }) =>
      plannerDiscovery(
        params.workspaceId,
        requireUser(user).id,
        request.headers,
        query,
        selfUserId,
      ),
    {
      params: reportParams,
      query: plannerDiscoveryQuery,
      reportAccess: true,
      response: { 200: PlannerDiscoveryResponse, ...commonErrors },
      detail: { summary: 'Discover workspace Planner issues' },
    },
  )
  .get(
    '/workspaces/:workspaceId/reports/planner/export',
    async ({ params, query, request, set, user, selfUserId }) => {
      const workbook = await plannerExport(
        params.workspaceId,
        requireUser(user).id,
        request.headers,
        query,
        selfUserId,
      );
      set.headers['content-type'] =
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      set.headers['content-disposition'] =
        `attachment; filename="planner-${query.from}-${query.to}.xlsx"`;
      set.headers['cache-control'] = 'private, no-store';
      return workbook;
    },
    {
      params: reportParams,
      query: plannerExportQuery,
      reportAccess: true,
      response: { 200: t.Any(), ...commonErrors },
      detail: { summary: 'Export workspace Planner as Excel' },
    },
  )
  .get(
    '/workspaces/:workspaceId/reports/timesheet/templates',
    ({ params, user }) => listTimesheetTemplates(params.workspaceId, requireUser(user).id),
    {
      params: reportParams,
      reportAccess: true,
      workspaceReportAccess: true,
      response: { 200: TimesheetTemplates, ...commonErrors },
      detail: { summary: 'List private timesheet filter templates' },
    },
  )
  .post(
    '/workspaces/:workspaceId/reports/timesheet/templates',
    ({ params, body, user }) =>
      saveTimesheetTemplate(params.workspaceId, requireUser(user).id, body),
    {
      params: reportParams,
      body: TimesheetTemplateInput,
      reportAccess: true,
      workspaceReportAccess: true,
      response: { 200: TimesheetTemplate, ...commonErrors },
      detail: { summary: 'Create a private timesheet filter template' },
    },
  )
  .put(
    '/workspaces/:workspaceId/reports/timesheet/templates/:id',
    ({ params, body, user }) =>
      saveTimesheetTemplate(params.workspaceId, requireUser(user).id, body, params.id),
    {
      params: timesheetTemplateParams,
      body: TimesheetTemplateInput,
      reportAccess: true,
      workspaceReportAccess: true,
      response: { 200: TimesheetTemplate, ...commonErrors },
      detail: { summary: 'Update a private timesheet filter template' },
    },
  )
  .delete(
    '/workspaces/:workspaceId/reports/timesheet/templates/:id',
    async ({ params, user }) => {
      await deleteTimesheetTemplate(params.workspaceId, requireUser(user).id, params.id);
      return noContent();
    },
    {
      params: timesheetTemplateParams,
      reportAccess: true,
      workspaceReportAccess: true,
      response: { 204: t.Void(), ...commonErrors },
      detail: { summary: 'Delete a private timesheet filter template' },
    },
  )
  .get(
    '/workspaces/:workspaceId/reports/timesheet/entries',
    ({ params, query, request, selfUserId }) =>
      reportEntries(params.workspaceId, request.headers, query, selfUserId),
    {
      params: reportParams,
      query: reportEntriesQuery,
      reportAccess: true,
      response: { 200: ReportEntriesResponse, ...commonErrors },
      detail: { summary: 'List filtered worklogs' },
    },
  )
  .get(
    '/workspaces/:workspaceId/reports/timesheet/options',
    ({ params, query, request, selfUserId }) =>
      reportOptions(params.workspaceId, request.headers, query, selfUserId),
    {
      params: reportParams,
      query: exportQuery,
      reportAccess: true,
      response: { 200: ReportOptionsResponse, ...commonErrors },
      detail: { summary: 'List timesheet filter options' },
    },
  )
  .get(
    '/workspaces/:workspaceId/reports/timesheet/timeline',
    ({ params, query, request, selfUserId }) =>
      reportTimeline(params.workspaceId, request.headers, query, selfUserId),
    {
      params: reportParams,
      query: reportTimelineQuery,
      reportAccess: true,
      response: { 200: ReportTimelineResponse, ...commonErrors },
      detail: { summary: 'Get grouped worklog timeline' },
    },
  )
  .get(
    '/workspaces/:workspaceId/reports/timesheet',
    ({ params, query, request, selfUserId }) =>
      listTimesheet(params.workspaceId, request.headers, query, selfUserId),
    {
      params: reportParams,
      query: timesheetQuery,
      reportAccess: true,
      response: { 200: TimesheetResponse, ...commonErrors },
      detail: { summary: 'Get workspace timesheet' },
    },
  )
  .get(
    '/workspaces/:workspaceId/reports/timesheet/export',
    async ({ params, query, request, set, selfUserId }) => {
      const workbook = await exportTimesheet(
        params.workspaceId,
        request.headers,
        query,
        selfUserId,
      );
      set.headers['content-type'] =
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      set.headers['content-disposition'] =
        `attachment; filename="timesheet-${query.from}-${query.to}.xlsx"`;
      return workbook;
    },
    {
      params: reportParams,
      query: exportQuery,
      reportAccess: true,
      response: { 200: t.Any(), ...commonErrors },
      detail: { summary: 'Export workspace timesheet as Excel' },
    },
  )
  .get(
    '/workspaces/:workspaceId/reports/timesheet/authors',
    ({ params, query, request, selfUserId }) =>
      listAuthors(params.workspaceId, request.headers, query, selfUserId),
    {
      params: reportParams,
      query: authorQuery,
      reportAccess: true,
      response: { 200: AuthorsResponse, ...commonErrors },
      detail: { summary: 'List timesheet authors' },
    },
  );
