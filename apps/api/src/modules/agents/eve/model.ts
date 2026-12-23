import { t } from 'elysia';

export const eveAgentParams = t.Object({ teamId: t.Numeric(), id: t.String({ format: 'uuid' }) });
export const createEveAgentBody = t.Object({
  name: t.String({ minLength: 1, maxLength: 80, pattern: '\\S' }),
  model: t.String({ pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$' }),
  baseUrl: t.Optional(t.String({ minLength: 1, maxLength: 2048 })),
  contextWindowTokens: t.Optional(t.Integer({ minimum: 1, maximum: 2_147_483_647 })),
  instructions: t.String({ minLength: 1, maxLength: 8000, pattern: '\\S' }),
  apiKey: t.String({ minLength: 1, maxLength: 4096, pattern: '^\\S+$' }),
});
export const EveAgent = t.Object({ id: t.String(), name: t.String(), model: t.String() });
export const CreatedEveAgent = t.Object({ ...EveAgent.properties, token: t.String() });

export const EveWorkflow = t.Object({
  id: t.String({ format: 'uuid' }),
  name: t.String(),
  updatedAt: t.String(),
});
const workflowName = t.String({ minLength: 1, maxLength: 200, pattern: '\\S' });
export const createWorkflowBody = t.Object({
  name: workflowName,
  copyFrom: t.Optional(t.String({ format: 'uuid' })),
});
export const renameWorkflowBody = t.Object({ name: workflowName });
export const workflowParams = t.Object({
  teamId: t.Numeric(),
  workflowId: t.String({ format: 'uuid' }),
});
export const EveWorkflowRun = t.Object({
  id: t.String(),
  createdAt: t.String(),
  status: t.Union([
    t.Literal('running'),
    t.Literal('completed'),
    t.Literal('failed'),
    t.Literal('cancelled'),
  ]),
  output: t.String(),
});

const nodeId = t.String({ pattern: '^[\\w-]{1,64}$' });
export const EveWorkflowDraft = t.Object({
  nodes: t.Array(
    t.Object({
      id: nodeId,
      kind: t.Union([
        t.Literal('trigger'),
        t.Literal('agent'),
        t.Literal('model'),
        t.Literal('mcp'),
      ]),
      value: t.String({ maxLength: 200 }),
      x: t.Number(),
      y: t.Number(),
    }),
    { maxItems: 50 },
  ),
  edges: t.Array(t.Object({ source: nodeId, target: nodeId }), { maxItems: 100 }),
});

export const EveWorkflowSnapshot = t.Object({
  draft: EveWorkflowDraft,
  revision: t.String({ format: 'uuid' }),
});
