import { expect, test } from 'bun:test';
import { possibleLeave, scheduleQuery } from './jira-today.ts';

test('queries spanning tasks and either date endpoint across projects', () => {
  expect(scheduleQuery('2026-12-28', 'customfield_10015')).toBe(
    '(cf[10015] <= "2026-12-28" AND due >= "2026-12-28") OR cf[10015] = "2026-12-28" OR due = "2026-12-28" ORDER BY key',
  );
  expect(() => scheduleQuery('2026-02-30', 'customfield_10015')).toThrow();
});

test('flags possible leave titles without matching partial words', () => {
  expect(possibleLeave('Day Off')).toBe(true);
  expect(possibleLeave('Cuti tahunan')).toBe(true);
  expect(possibleLeave('Fix ticket numbering')).toBe(false);
});
