import { t } from 'elysia';

const dates = { from: t.String({ format: 'date' }), to: t.String({ format: 'date' }) };
const projectId = t.Integer({ minimum: 1, maximum: 2_147_483_647 });
export const developmentReportBody = t.Object({ ...dates, projectId });
export const weeklyReportBody = t.Object({
  ...dates,
  projectIds: t.Optional(t.Array(projectId, { minItems: 1, maxItems: 200 })),
  notes: t.Optional(t.String({ maxLength: 10_000 })),
});
export const multiplierBody = t.Object({
  projectId,
  multipliers: t.Array(
    t.Object({
      userId: t.String({ minLength: 1, maxLength: 255 }),
      multiplier: t.Number({ minimum: 0, maximum: 100 }),
    }),
    { minItems: 1, maxItems: 500 },
  ),
});
