import { Elysia, t } from 'elysia';
import { authContext } from '#shared/auth-context';
import { requireUser } from '#shared/access';
import { HttpError } from '#shared/lib';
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
  plannerExportQuery,
} from './model';
import { listAuthors, listTimesheet } from './service';
import { exportTimesheet } from './export';
import { plannerQuery, PlannerResponse } from './planner-model';
import { plannerIssues, plannerExport } from './planner';

export const reportRoutes = new Elysia({ name: 'reports', detail: { tags: ['Reports'] } })
  .use(authContext)
  .macro({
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
