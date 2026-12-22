import { t } from 'elysia';

export const eveAgentParams = t.Object({ teamId: t.Numeric(), id: t.String({ format: 'uuid' }) });
export const createEveAgentBody = t.Object({
  name: t.String({ minLength: 1, maxLength: 80, pattern: '\\S' }),
  model: t.String({ pattern: '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$' }),
  instructions: t.String({ minLength: 1, maxLength: 8000, pattern: '\\S' }),
  apiKey: t.String({ minLength: 1, maxLength: 4096, pattern: '^\\S+$' }),
});
export const EveAgent = t.Object({ id: t.String(), name: t.String(), model: t.String() });
export const CreatedEveAgent = t.Object({ ...EveAgent.properties, token: t.String() });
