import { expect, test } from 'bun:test';
import { migrationProjectKey } from './jira-migrate.ts';
import { localMatch } from './jira-migration-common.ts';
import { projectsToReplace } from './jira-poc.ts';

test('matches Jira accounts by normalized email or explicit account ID override', () => {
  const user = { id: '1', email: 'dev@timtekno.id', active: true, isAgent: false };
  const jira = { accountId: 'jira-id', emailAddress: 'farid@example.com' };
  expect(localMatch(jira, [user])).toBeUndefined();
  expect(localMatch(jira, [user], { 'jira-id': ' DEV@timtekno.id ' })).toBe(user);
  expect(localMatch({ emailAddress: 'DEV@timtekno.id' }, [user])).toBe(user);
  expect(localMatch({ displayName: 'Dev' }, [user])).toBeUndefined();
  expect(localMatch({ emailAddress: user.email }, [user, { ...user, id: '2' }])).toBeUndefined();
});

test('replaces prefixed projects without targeting the original project', () => {
  const original = { name: 'IAPMO', key: 'IAPMO' };
  const imported = { name: '[2026] IAPMO', key: migrationProjectKey('IAPMO') };
  expect(imported.key).toBe('J26IAPMO');
  expect(migrationProjectKey('LONGPROJECT')).toHaveLength(10);
  expect(
    projectsToReplace(new Map([[imported.key, imported]]), [original, imported], true),
  ).toEqual([imported]);
});
