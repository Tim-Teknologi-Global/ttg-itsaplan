import { plannerEventTypes } from '@repo/db';
import { t } from 'elysia';
import { reportParams } from './model';

export const plannerEventParams = t.Composite([reportParams, t.Object({ eventId: t.Numeric() })]);
export const plannerEventsQuery = t.Object({
  from: t.String({ format: 'date' }),
  to: t.String({ format: 'date' }),
  teamId: t.Optional(t.Numeric()),
  userIds: t.Optional(t.String()),
});

export const PlannerEventInput = t.Object({
  userId: t.Nullable(t.String({ minLength: 1, maxLength: 255 })),
  teamId: t.Optional(t.Nullable(t.Integer())),
  type: t.UnionEnum([...plannerEventTypes]),
  title: t.String({ maxLength: 200 }),
  startDate: t.String({ format: 'date' }),
  endDate: t.String({ format: 'date' }),
  recurrence: t.Optional(t.UnionEnum(['none', 'yearly'])),
  minutesPerDay: t.Nullable(t.Integer({ minimum: 1, maximum: 1440 })),
});

export const PlannerEventResponse = t.Composite([
  t.Omit(PlannerEventInput, ['type']),
  t.Object({
    type: t.UnionEnum([...plannerEventTypes, 'unavailable']),
    id: t.Number(),
    userName: t.Nullable(t.String()),
    canEdit: t.Boolean(),
    seriesStartDate: t.String(),
    seriesEndDate: t.String(),
  }),
]);

export const PlannerEventsResponse = t.Object({
  events: t.Array(PlannerEventResponse),
  people: t.Array(t.Object({ userId: t.String(), name: t.String() })),
});
