import { t } from 'elysia';

const dates = { from: t.String({ format: 'date' }), to: t.String({ format: 'date' }) };
const projectId = t.Integer({ minimum: 1, maximum: 2_147_483_647 });
export const developmentReportBody = t.Object({ ...dates, projectId });
export const weeklyReportBody = t.Object({
  ...dates,
  projectIds: t.Optional(t.Array(projectId, { minItems: 1, maxItems: 200 })),
  notes: t.Optional(t.String({ maxLength: 10_000 })),
});
const weekday = t.Integer({ minimum: 0, maximum: 6 });
const workMinutes = t.Integer({ minimum: 1, maximum: 1440 });
const memberId = t.String({ minLength: 1, maxLength: 255 });
export const weeklySettingsBody = t.Object({
  dailyMinutes: workMinutes,
  workDays: t.Array(weekday, { minItems: 1, maxItems: 7, uniqueItems: true }),
  standupMinutes: t.Integer({ minimum: 0, maximum: 1440 }),
  meetingMinutes: t.Integer({ minimum: 0, maximum: 1440 }),
  meetingDay: weekday,
  targetPercent: t.Integer({ minimum: 0, maximum: 100 }),
  excludedIds: t.Array(memberId, { maxItems: 500, uniqueItems: true }),
  memberMinutes: t.Record(memberId, workMinutes, { maxProperties: 500 }),
  availabilitySource: t.Union([t.Literal('issues'), t.Literal('bookings')]),
});
export const weeklyForecastBody = t.Pick(t.Object(dates), ['from']);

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
