import { Elysia } from 'elysia';
import { authContext } from '#shared/auth-context';
import { guards } from '#shared/guards';
import { commonErrors } from '#shared/responses';
import {
  AuthorsResponse,
  authorQuery,
  reportParams,
  TimesheetResponse,
  timesheetQuery,
} from './model';
import { listAuthors, listTimesheet } from './service';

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
