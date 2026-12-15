import { Elysia, t } from 'elysia';
import { authContext } from '#shared/auth-context';
import { guards } from '#shared/guards';
import { commonErrors } from '#shared/responses';
import {
  AuthorsResponse,
  authorQuery,
  reportParams,
  TimesheetResponse,
  timesheetQuery,
  exportQuery,
} from './model';
import { listAuthors, listTimesheet } from './service';
import { exportTimesheet } from './export';

export const reportRoutes = new Elysia({ name: 'reports', detail: { tags: ['Reports'] } })
  .use(authContext)
  .use(guards)
  .get(
    '/workspaces/:workspaceId/reports/timesheet',
    ({ params, query, request }) => listTimesheet(params.workspaceId, request.headers, query),
    {
      params: reportParams,
      query: timesheetQuery,
      workspaceManager: true,
      response: { 200: TimesheetResponse, ...commonErrors },
      detail: { summary: 'Get workspace timesheet' },
    },
  )
  .get(
    '/workspaces/:workspaceId/reports/timesheet/export',
    async ({ params, query, request, set }) => {
      const workbook = await exportTimesheet(params.workspaceId, request.headers, query);
      set.headers['content-type'] =
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      set.headers['content-disposition'] =
        `attachment; filename="timesheet-${query.from}-${query.to}.xlsx"`;
      return workbook;
    },
    {
      params: reportParams,
      query: exportQuery,
      workspaceManager: true,
      response: { 200: t.Any(), ...commonErrors },
      detail: { summary: 'Export workspace timesheet as Excel' },
    },
  )
  .get(
    '/workspaces/:workspaceId/reports/timesheet/authors',
    ({ params, query, request }) => listAuthors(params.workspaceId, request.headers, query),
    {
      params: reportParams,
      query: authorQuery,
      workspaceManager: true,
      response: { 200: AuthorsResponse, ...commonErrors },
      detail: { summary: 'List timesheet authors' },
    },
  );
