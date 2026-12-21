import assert from 'node:assert/strict';
import { it } from 'node:test';
import { reportPeriods, reportPreset } from './worklogReport';

it('includes partial weeks and months using the same keys as the report API', () => {
  assert.deepEqual(reportPeriods('2026-12-31', '2027-01-06', 'week'), ['2026-12-28', '2027-01-04']);
  assert.deepEqual(reportPeriods('2024-02-29', '2024-04-01', 'month'), [
    '2024-02-01',
    '2024-03-01',
    '2024-04-01',
  ]);
  assert.deepEqual(reportPreset('lastMonth', new Date(2024, 2, 31)), {
    from: '2024-02-01',
    to: '2024-02-29',
  });
  assert.deepEqual(reportPeriods('9999-12-30', '9999-12-31', 'day'), ['9999-12-30', '9999-12-31']);
});
