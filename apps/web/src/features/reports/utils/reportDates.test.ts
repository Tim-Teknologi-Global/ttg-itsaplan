import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { monthDateRange, reportDays, validReportRange } from './reportDates';

describe('report dates', () => {
  it('uses local calendar month boundaries', () => {
    assert.deepEqual(monthDateRange(new Date(2025, 1, 12)), {
      from: '2025-02-01',
      to: '2025-02-28',
    });
  });

  it('lists days including both ends and accepts long ranges while rejecting invalid dates', () => {
    assert.deepEqual(reportDays('2025-04-30', '2025-05-02'), [
      '2025-04-30',
      '2025-05-01',
      '2025-05-02',
    ]);
    assert.equal(validReportRange('2025-01-01', '2025-01-31'), true);
    assert.equal(validReportRange('2025-01-01', '2025-02-01'), true);
    assert.equal(validReportRange('2025-01-01', '2025-12-31'), true);
    assert.equal(reportDays('2025-01-01', '2025-12-31').length, 365);
    assert.equal(validReportRange('2025-02-30', '2025-03-02'), false);
    assert.equal(validReportRange('', '2025-03-02'), false);
    assert.equal(validReportRange('2025-02-02', '2025-02-01'), false);
  });
});
