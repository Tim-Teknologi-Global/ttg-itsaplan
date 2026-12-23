import { Elysia, t } from 'elysia';
import { teamParams } from '#modules/teams/model';
import { authContext } from '#shared/auth-context';
import { guards } from '#shared/guards';
import { noContent } from '#shared/http';
import { commonErrors, errors } from '#shared/responses';
import {
  createEveAgentBody,
  createWorkflowBody,
  renameWorkflowBody,
  workflowParams,
  CreatedEveAgent,
  EveAgent,
  eveAgentParams,
  EveWorkflow,
  EveWorkflowDraft,
  EveWorkflowRun,
} from './model';
import {
  createEveAgent,
  createWorkflow,
  deleteWorkflow,
  getWorkflowDraft,
  latestWorkflowRun,
  startWorkflowRun,
  listEveAgents,
  listWorkflows,
  removeEveAgent,
  saveWorkflowDraft,
  updateWorkflow,
} from './service';

const failures = { ...commonErrors, ...errors(502, 503) };
export const eveRoutes = new Elysia({ name: 'eve-agents', detail: { tags: ['Eve Agents'] } })
  .use(authContext)
  .use(guards)
  .get('/teams/:teamId/eve-workflows', ({ membership }) => listWorkflows(membership.teamId), {
    teamOwner: true,
    params: teamParams,
    response: { 200: t.Array(EveWorkflow), ...failures },
    detail: { summary: 'List Autofactory workflows' },
  })
  .post(
    '/teams/:teamId/eve-workflows',
    async ({ membership, body, set }) => {
      const result = await createWorkflow(membership.teamId, body);
      set.status = 201;
      return result;
    },
    {
      teamOwner: true,
      params: teamParams,
      body: createWorkflowBody,
      response: { 201: EveWorkflow, ...failures },
      detail: { summary: 'Create an Autofactory workflow' },
    },
  )
  .patch(
    '/teams/:teamId/eve-workflows/:workflowId',
    ({ membership, params, body }) =>
      updateWorkflow(membership.teamId, params.workflowId, body.name),
    {
      teamOwner: true,
      params: workflowParams,
      body: renameWorkflowBody,
      response: { 200: EveWorkflow, ...failures },
      detail: { summary: 'Rename an Autofactory workflow' },
    },
  )
  .delete(
    '/teams/:teamId/eve-workflows/:workflowId',
    async ({ membership, params }) => {
      await deleteWorkflow(membership.teamId, params.workflowId);
      return noContent();
    },
    {
      teamOwner: true,
      params: workflowParams,
      response: { 204: t.Void(), ...failures },
      detail: { summary: 'Delete an Autofactory workflow' },
    },
  )
  .get(
    '/teams/:teamId/eve-workflows/:workflowId/draft',
    ({ membership, params }) => getWorkflowDraft(membership.teamId, params.workflowId),
    {
      teamOwner: true,
      params: workflowParams,
      response: { 200: EveWorkflowDraft, ...failures },
      detail: { summary: 'Read workflow draft' },
    },
  )
  .put(
    '/teams/:teamId/eve-workflows/:workflowId/draft',
    async ({ membership, params, body }) => {
      await saveWorkflowDraft(membership.teamId, params.workflowId, body);
      return noContent();
    },
    {
      teamOwner: true,
      params: workflowParams,
      body: EveWorkflowDraft,
      response: { 204: t.Void(), ...failures },
      detail: { summary: 'Save workflow draft' },
    },
  )
  .get(
    '/teams/:teamId/eve-workflows/:workflowId/latest-run',
    ({ membership, params }) => latestWorkflowRun(membership.teamId, params.workflowId),
    {
      teamOwner: true,
      params: workflowParams,
      response: { 200: t.Nullable(EveWorkflowRun), ...failures },
      detail: { summary: 'Read latest workflow run' },
    },
  )
  .post(
    '/teams/:teamId/eve-workflows/:workflowId/latest-run',
    async ({ membership, params, set }) => {
      const result = await startWorkflowRun(membership.teamId, params.workflowId);
      set.status = 202;
      return result;
    },
    {
      teamOwner: true,
      params: workflowParams,
      response: { 202: EveWorkflowRun, ...failures },
      detail: { summary: 'Test workflow draft' },
    },
  )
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
    ({ membership }) => getWorkflowDraft(membership.teamId, ''),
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
      await saveWorkflowDraft(membership.teamId, '', body);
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
