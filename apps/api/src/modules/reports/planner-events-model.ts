import { plannerEventTypes } from '@repo/db';
import { t } from 'elysia';
import { reportParams } from './model';

export const plannerEventParams = t.Composite([reportParams, t.Object({ eventId: t.Numeric() })]);

export const PlannerEventInput = t.Object({
  userId: t.Nullable(t.String({ minLength: 1, maxLength: 255 })),
  type: t.UnionEnum([...plannerEventTypes]),
  title: t.String({ maxLength: 200 }),
  startDate: t.String({ format: 'date' }),
  endDate: t.String({ format: 'date' }),
  minutesPerDay: t.Nullable(t.Integer({ minimum: 1, maximum: 1440 })),
});

export const PlannerEventResponse = t.Composite([
  PlannerEventInput,
  t.Object({ id: t.Number(), userName: t.Nullable(t.String()) }),
]);

export const PlannerEventsResponse = t.Object({
  events: t.Array(PlannerEventResponse),
  people: t.Array(t.Object({ userId: t.String(), name: t.String() })),
});
