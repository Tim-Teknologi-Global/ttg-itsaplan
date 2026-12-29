import { expect, test } from 'bun:test';
import {
  destinationKey,
  migrationOrigin,
  importBatch,
  invalidDueDate,
  migrationQuery,
  projectMembers,
  missingIssues,
  importTitle,
} from './jira-migrate.ts';
import { localMatch, migrationSites } from './jira-migration-common.ts';
import { projectsToReplace, retryDelay } from './jira-poc.ts';
import { accountOverrides, assigneeOverrides, jiraAccountsByEmail } from './jira-account-map.ts';
import { historyAction } from './jira-migration-db.ts';

test('shares Jira identities across sites and keeps dev fallback out of authorship', () => {
  const assignments = assigneeOverrides();
  const authors = accountOverrides(jiraAccountsByEmail);
  expect(assignments['712020:05de67d6-7011-47a7-bca5-59bcefd4c0c5']).toBe('daniel@timtekno.id');
  expect(assignments['5f0085442a72950bbfc2ee0f']).toBe('hudsonkarana86@gmail.com');
  expect(assignments['5fa2ecb2248fc30078b48041']).toBe('dev@timtekno.id');
  expect(authors['5fa2ecb2248fc30078b48041']).toBeUndefined();
  expect(assignments['unknown']).toBeUndefined();
});

test('omits only due dates earlier than a known start date', () => {
  expect(invalidDueDate('2026-12-18', '2026-12-17')).toBe(true);
  expect(invalidDueDate('2026-12-18', '2026-12-18')).toBe(false);
  expect(invalidDueDate('2026-12-18', '2026-12-19')).toBe(false);
  expect(invalidDueDate(undefined, '2026-12-17')).toBe(false);
});

test('scopes the migration to discovered projects and quotes reserved JQL words', () => {
  const keys = ['IG', 'ON', 'UFI'];
  const scope = 'project IN ("IG", "ON", "UFI")';
  expect(migrationQuery(true, keys)).toBe(`${scope} ORDER BY updated DESC, key ASC`);
  expect(migrationQuery(false, keys)).toStartWith(`${scope} AND updated >= -7d`);
  expect(() => migrationQuery(true, [])).toThrow();
  expect(() => migrationQuery(true, ['GEN) OR 1'])).toThrow();
});

test('routes sites to separate teams and preserves the native UFI project', () => {
  const [ttg, bitzania] = migrationSites;
  expect(ttg).toEqual({ site: 'https://timtekno.atlassian.net', teamId: 1, teamName: 'TTG' });
  expect(bitzania).toEqual({
    site: 'https://bitzania.atlassian.net',
    teamId: 2,
    teamName: 'Bitzania',
  });
  expect(destinationKey(ttg, 'IG')).toBe('IG');
  expect(destinationKey(bitzania, 'IG')).toBe('IG');
  expect(destinationKey(bitzania, 'UFI')).toBe('BZUFI');
  expect(destinationKey(ttg, 'UFI')).toBe('UFI');
});

test('maps native history and leaves worklog changes to the worklog importer', () => {
  const values = { fromString: 'Old', toString: 'New' };
  expect(historyAction({ ...values, field: 'Status' })).toBe('status');
  expect(
    historyAction({ ...values, field: 'Localized', fieldId: 'customfield_1' }, 'customfield_1'),
  ).toBe('start_date');
  expect(historyAction({ ...values, field: 'timeSpent' })).toBeUndefined();
});

test('imports issues concurrently without exceeding the worker limit', async () => {
  const issues = [1, 2, 3, 4, 5];
  let active = 0;
  let peak = 0;
  const completed: number[] = [];
  await importBatch(issues, 2, async (issue) => {
    peak = Math.max(peak, ++active);
    await Bun.sleep(1);
    completed.push(issue);
    active--;
  });
  expect(peak).toBe(2);
  expect(completed.sort()).toEqual(issues);
});

test('a failed import stops new issues after draining active workers', async () => {
  const started: number[] = [];
  const completed: number[] = [];
  await expect(
    importBatch([1, 2, 3], 2, async (issue) => {
      started.push(issue);
      if (issue === 1) throw new Error('import failed');
      await Bun.sleep(1);
      completed.push(issue);
    }),
  ).rejects.toThrow('import failed');
  expect(started).toEqual([1, 2]);
  expect(completed).toEqual([2]);
});

test('honors Retry-After seconds and dates with exponential fallback', () => {
  expect(retryDelay('90', 0)).toBe(90_000);
  expect(retryDelay('Thu, 01 Jan 1970 00:02:00 GMT', 0, 60_000)).toBe(60_000);
  expect(retryDelay(null, 3)).toBe(8_000);
});

test('accepts only loopback and the confirmed hosted TTG API for migration', () => {
  const origin = 'https://api-itsaplan.backstage.my.id';
  expect(migrationOrigin(`${origin}/`)).toBe(origin);
  expect(migrationOrigin('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000');
  expect(() => migrationOrigin('http://api-itsaplan.backstage.my.id')).toThrow('API_URL');
  expect(() => migrationOrigin(`${origin}.example.com`)).toThrow('API_URL');
  expect(() => migrationOrigin('http://localhost:3000/api')).toThrow('API_URL');
});

test('supports multiple Jira accounts for one email and rejects duplicate IDs', () => {
  const overrides = accountOverrides({ 'one@example.com': ['jira-a', 'jira-b'] });
  expect(overrides['jira-a']).toBe('one@example.com');
  expect(overrides['jira-b']).toBe('one@example.com');
  expect(() =>
    accountOverrides({ 'one@example.com': ['jira-a'], 'two@example.com': ['jira-a'] }),
  ).toThrow('Duplicate Jira account ID');
});

test('matches Jira accounts by normalized email or explicit account ID override', () => {
  const user = { id: '1', email: 'dev@timtekno.id', active: true, isAgent: false };
  const jira = { accountId: 'jira-id', emailAddress: 'farid@example.com' };
  expect(localMatch(jira, [user])).toBeUndefined();
  expect(localMatch(jira, [user], { 'jira-id': ' DEV@timtekno.id ' })).toBe(user);
  expect(localMatch({ emailAddress: 'DEV@timtekno.id' }, [user])).toBe(user);
  expect(localMatch({ displayName: 'Dev' }, [user])).toBeUndefined();
  expect(localMatch({ emailAddress: user.email }, [user, { ...user, id: '2' }])).toBeUndefined();
});

test('grants membership once per mapped assignee in the current project', () => {
  const assignee = { id: '1', email: 'one@example.com', active: true, isAgent: false };
  const other = { ...assignee, id: '2' };
  const matches = new Map([
    ['GEN-1', assignee],
    ['GEN-2', assignee],
    ['GEN-3', null],
    ['IAP-1', other],
  ]);
  const issues = [{ key: 'GEN-1' }, { key: 'GEN-2' }, { key: 'GEN-3' }];
  expect(projectMembers(issues, matches)).toEqual([assignee]);
  expect(projectMembers([{ key: 'IAP-1' }], matches)).toEqual([other]);
});

test('skips legacy and year-prefixed Jira keys within the current project only', () => {
  const issues = ['UFI-1', 'UFI-2', 'UFI-11', 'UFI-11'].map((key) => ({ key }));
  const existing = [
    { title: '[UFI-1] Locally edited' },
    { title: '[2026] [UFI-2] Imported' },
    { title: 'Reference to [UFI-11]' },
  ];
  expect(missingIssues(issues, existing)).toEqual([{ key: 'UFI-11' }]);
  expect(importTitle('[UFI-11] New')).toBe('[2026] [UFI-11] New');
  expect(missingIssues(issues, [...existing, { title: importTitle('[UFI-11] New') }])).toEqual([]);
  expect(missingIssues(issues, [])).toHaveLength(3);
});

test('replaces prefixed projects without targeting the original project', () => {
  const original = { name: 'IAPMO', key: 'ORIGINAL' };
  const imported = { name: '[2026] IAPMO', key: 'J26IAPMO' };
  const planned = new Map([['IAPMO', { name: '[2026] IAPMO' }]]);
  expect(projectsToReplace(planned, [original, imported], true)).toEqual([imported]);
  expect(() => projectsToReplace(planned, [{ ...original, key: 'IAPMO' }, imported], true)).toThrow(
    'Project key already in use',
  );
});
