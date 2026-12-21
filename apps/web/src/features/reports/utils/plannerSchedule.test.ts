import assert from 'node:assert/strict';
import { it } from 'node:test';
import { plannerSchedule } from './plannerSchedule';

const issue = { startDate: '2026-12-30', dueDate: '2027-01-02', assigneeId: 'daniel' };

it('moves across years, preserving the grabbed day and inclusive duration', () => {
  assert.deepEqual(plannerSchedule(issue, { day: '2027-01-05', assignee: 'sarah' }, 'move', 2), {
    startDate: '2027-01-03',
    dueDate: '2027-01-06',
    assigneeUserId: 'sarah',
  });
  assert.deepEqual(plannerSchedule(issue, { day: '2027-01-01', assignee: null }, 'move', 2), {
    startDate: issue.startDate,
    dueDate: issue.dueDate,
    assigneeUserId: null,
  });
});

it('schedules undated items for one day and clamps each resize edge', () => {
  assert.deepEqual(
    plannerSchedule(
      { ...issue, startDate: null, dueDate: null },
      { day: '2026-12-14', assignee: 'sarah' },
      'move',
    ),
    {
      startDate: '2026-12-14',
      dueDate: '2026-12-14',
      assigneeUserId: 'sarah',
    },
  );
  assert.deepEqual(plannerSchedule(issue, { day: '2027-01-07', assignee: null }, 'start'), {
    startDate: issue.dueDate,
    dueDate: issue.dueDate,
    assigneeUserId: issue.assigneeId,
  });
  assert.deepEqual(plannerSchedule(issue, { day: '2026-12-17', assignee: null }, 'end'), {
    startDate: issue.startDate,
    dueDate: issue.startDate,
    assigneeUserId: issue.assigneeId,
  });
});

it('separates unscheduling from unassigning', () => {
  assert.deepEqual(plannerSchedule(issue, 'unschedule', 'move'), {
    startDate: null,
    dueDate: null,
    assigneeUserId: 'daniel',
  });
  assert.deepEqual(plannerSchedule(issue, 'clear', 'move'), {
    startDate: null,
    dueDate: null,
    assigneeUserId: null,
  });
  assert.equal(plannerSchedule(issue, 'clear', 'start'), undefined);
});
