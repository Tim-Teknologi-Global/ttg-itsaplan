import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { plannerDayCount, presetRange, stackPlannerItems } from './planner';

describe('planner date helpers', () => {
  it('anchors weeks to Monday and handles short months', () => {
    assert.deepEqual(presetRange('2026-12-06', 'twoWeeks'), {
      from: '2026-11-30',
      to: '2026-12-13',
    });
    assert.deepEqual(presetRange('2024-01-31', 'month', 1), {
      from: '2024-02-01',
      to: '2024-02-29',
    });
    assert.equal(plannerDayCount('2026-03-07', '2026-03-09'), 3);
  });
  it('places overlapping events and issues on separate tracks even when IDs match', () => {
    const issue = { id: 1, startDate: '2026-02-10', dueDate: '2026-02-11' };
    const event = { id: 1, type: 'vacation', startDate: '2026-02-11', dueDate: '2026-02-12' };
    assert.deepEqual(
      stackPlannerItems([issue, event], '2026-02-10', '2026-02-12').map(({ item, lane }) => ({
        item,
        lane,
      })),
      [
        { item: issue, lane: 0 },
        { item: event, lane: 1 },
      ],
    );
  });

  it('stacks inclusive overlaps and clips at range edges', () => {
    const rows = stackPlannerItems(
      [
        { id: 1, startDate: '2025-01-01', dueDate: '2025-01-05' },
        { id: 2, startDate: '2025-01-05', dueDate: '2025-01-06' },
        { id: 3, startDate: null, dueDate: '2025-01-05' },
      ],
      '2025-01-03',
      '2025-01-06',
    );
    assert.deepEqual(
      rows.map(({ lane, start, end }) => [lane, start, end]),
      [
        [0, '2025-01-03', '2025-01-05'],
        [1, '2025-01-05', '2025-01-05'],
        [2, '2025-01-05', '2025-01-06'],
      ],
    );
  });
});
