import { Elysia, t } from 'elysia';
import { teamParams } from '#modules/teams/model';
import { authContext } from '#shared/auth-context';
import { guards } from '#shared/guards';
import { noContent } from '#shared/http';
import { commonErrors, errors } from '#shared/responses';
import {
  createEveAgentBody,
  CreatedEveAgent,
  EveAgent,
  eveAgentParams,
  EveWorkflowDraft,
  EveWorkflowRun,
} from './model';
import {
  createEveAgent,
  getWorkflowDraft,
  latestWorkflowRun,
  startWorkflowRun,
  listEveAgents,
  removeEveAgent,
  saveWorkflowDraft,
} from './service';

const failures = { ...commonErrors, ...errors(502, 503) };
export const eveRoutes = new Elysia({ name: 'eve-agents', detail: { tags: ['Eve Agents'] } })
  .use(authContext)
  .use(guards)
  .get(
    '/teams/:teamId/eve-workflow-run',
    ({ membership }) => latestWorkflowRun(membership.teamId),
    {
      teamOwner: true,
      params: teamParams,
      response: { 200: t.Nullable(EveWorkflowRun), ...failures },
      detail: { summary: 'Read the latest Autofactory workflow test run' },
    },
  )
  .post(
    '/teams/:teamId/eve-workflow-run',
    async ({ membership, set }) => {
      const run = await startWorkflowRun(membership.teamId);
      set.status = 202;
      return run;
    },
    {
      teamOwner: true,
      params: teamParams,
      response: { 202: EveWorkflowRun, ...failures },
      detail: { summary: 'Test the saved Autofactory workflow draft' },
    },
  )
  .get(
    '/teams/:teamId/eve-workflow-draft',
    ({ membership }) => getWorkflowDraft(membership.teamId),
    {
      teamOwner: true,
      params: teamParams,
      response: { 200: EveWorkflowDraft, ...failures },
      detail: { summary: 'Read the team Autofactory workflow draft' },
    },
  )
  .put(
    '/teams/:teamId/eve-workflow-draft',
    async ({ membership, body }) => {
      await saveWorkflowDraft(membership.teamId, body);
      return noContent();
    },
    {
      teamOwner: true,
      params: teamParams,
      body: EveWorkflowDraft,
      response: { 204: t.Void(), ...failures },
      detail: { summary: 'Save the team Autofactory workflow draft' },
    },
  )
  .get('/teams/:teamId/eve-agents', ({ membership }) => listEveAgents(membership.teamId), {
    teamOwner: true,
    params: teamParams,
    response: { 200: t.Array(EveAgent), ...failures },
    detail: { summary: 'List Eve agents' },
  })
  .post(
    '/teams/:teamId/eve-agents',
    async ({ membership, body, set }) => {
      const result = await createEveAgent(membership.teamId, body);
      set.status = 201;
      set.headers['cache-control'] = 'no-store';
      return result;
    },
    {
      teamOwner: true,
      params: teamParams,
      body: createEveAgentBody,
      response: { 201: CreatedEveAgent, ...failures },
      detail: { summary: 'Create an Eve agent and issue its session token' },
    },
  )
  .delete(
    '/teams/:teamId/eve-agents/:id',
    async ({ membership, params }) => {
      await removeEveAgent(membership.teamId, params.id);
      return noContent();
    },
    {
      teamOwner: true,
      params: eveAgentParams,
      response: { 204: t.Void(), ...failures },
      detail: { summary: 'Remove an Eve agent and revoke its session token' },
    },
  );
