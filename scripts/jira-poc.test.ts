import { expect, test } from 'bun:test';
import {
  groupIssues,
  inlineImages,
  issueInput,
  localApiOrigin,
  projectsToReplace,
  readApiOrigin,
  selectTeam,
  uploadIssueFiles,
  verifyEmail,
  worklogInput,
} from './jira-poc.ts';

const issue = {
  id: '123',
  key: 'OPS-42',
  fields: {
    project: { key: 'OPS', name: 'Operations' },
    summary: 'Check backup',
    duedate: '2026-12-21',
    customfield_12345: '2026-12-17',
    description: 'Restore a copy',
    priority: { name: 'Highest' },
    reporter: { displayName: 'Original user' },
    attachment: [],
    status: { name: 'Closed', statusCategory: { key: 'done' } },
  },
};

test('reports a refused attachment and still uploads the next file', async () => {
  const files = [
    { id: '1', filename: 'large.mp4', size: 10 },
    { id: '2', filename: 'small.png', size: 1 },
  ];
  const source = { ...issue, fields: { ...issue.fields, attachment: files } };
  const failed: string[] = [];
  const uploaded = await uploadIssueFiles(
    source,
    '/issues/1',
    async <T>(_path: string, data?: object) => {
      const file = data instanceof FormData ? data.get('file') : null;
      if (!(file instanceof File) || file.name === 'large.mp4') throw new Error('HTTP 413');
      return { url: '/attachments/abc/raw' } as T;
    },
    async () => new Blob(['a']),
    async (file, error) => {
      failed.push(`${file.id}: ${String(error)}`);
    },
  );
  expect(failed).toEqual(['1: Error: HTTP 413']);
  expect([...uploaded]).toEqual([['small.png', '/media/attachments/abc/raw']]);
});

test('maps Jira Done by category, regardless of the workflow status name', () => {
  const columns = [{ id: 3, stateType: 'completed' }];
  expect(issueInput(issue, columns, 'owner', 'customfield_12345')).toEqual({
    title: '[OPS-42] Check backup',
    description: 'Jira status: Closed\nJira reporter: Original user\n\nRestore a copy',
    columnId: 3,
    priority: 'urgent',
    assigneeUserId: 'owner',
    startDate: '2026-12-17',
    dueDate: '2026-12-21',
  });
});

test('never reopens completed work if the target lacks a completed column', () => {
  expect(() => issueInput(issue, [{ id: 1, stateType: 'backlog' }], 'owner')).toThrow(
    'Missing completed column',
  );
});

test('requires the destination API key owner to match the configured assignee', () => {
  const expected = 'dev@example.com';
  expect(() => verifyEmail('DEV@example.com', expected, 'ITSAPLAN_EMAIL')).not.toThrow();
  for (const email of ['other@example.com', undefined]) {
    expect(() => verifyEmail(email, expected, 'ITSAPLAN_EMAIL')).toThrow(
      'Account does not match ITSAPLAN_EMAIL',
    );
  }
});

test('restricts the destination to a local HTTP or HTTPS endpoint', () => {
  expect(localApiOrigin('http://localhost:3000')).toBe('http://localhost:3000');
  expect(localApiOrigin('http://[::1]:3000')).toBe('http://[::1]:3000');
  expect(() => localApiOrigin('https://example.com')).toThrow('loopback');
  expect(() => localApiOrigin('ftp://localhost')).toThrow('loopback');
});

test('the read-only check allows remote HTTPS but rejects insecure origins', () => {
  expect(readApiOrigin('https://api.example.com')).toBe('https://api.example.com');
  expect(readApiOrigin('http://localhost:3000')).toBe('http://localhost:3000');
  expect(() => readApiOrigin('http://api.example.com')).toThrow('loopback');
  expect(() => readApiOrigin('https://user:password@api.example.com')).toThrow('credentials');
});

test('groups issues by Jira project metadata', () => {
  const moved = {
    ...issue,
    fields: { ...issue.fields, project: { key: 'ENG', name: 'Engineering' } },
  };
  expect([...groupIssues([issue, moved])]).toEqual([
    ['OPS', { name: 'Operations', issues: [issue] }],
    ['ENG', { name: 'Engineering', issues: [moved] }],
  ]);
});

test('auto-selects one manageable team and requires a ref if ambiguous', () => {
  const ops = { id: 1, ref: 'ops', role: 'owner' };
  const eng = { id: 2, ref: 'eng', role: 'manager' };
  const member = { ...eng, role: 'member' };
  expect(selectTeam([ops, member])).toBe(ops);
  expect(selectTeam([ops, eng], 'eng')).toBe(eng);
  expect(() => selectTeam([ops, eng])).toThrow('Set JIRA_POC_TEAM');
  expect(() => selectTeam([ops, member], 'eng')).toThrow('own or manage');
});

test('renders Jira images from local uploads and leaves missing references intact', () => {
  const url = '/media/attachments/123/raw';
  const files = new Map([
    ['shot.png', url],
    ['screenshot [1].png', url],
  ]);
  expect(inlineImages('Look! !shot.png|width=816,alt="shot.png"! and !missing.png!', files)).toBe(
    `Look! ![shot.png](${url}) and !missing.png!`,
  );
  expect(inlineImages('!screenshot [1].png!', files)).toBe(`![screenshot \\[1\\].png](${url})`);
});

test('copies time in whole minutes and records the Jira author and exact time in the note', () => {
  expect(
    worklogInput({
      author: { displayName: 'Original user' },
      started: '2026-12-17T01:00:00.000+0700',
      timeSpentSeconds: 90,
      comment: 'Reviewed\nchanges',
    }),
  ).toEqual({
    spentOn: '2026-12-17',
    minutes: 2,
    note: 'Jira: Original user | 2026-12-17T01:00:00.000+0700 | 90s | Reviewed changes',
  });
});

test('replacement targets all exact name matches only when requested', () => {
  const jira = new Map([['GEN', { name: 'General' }]]);
  const sameName = { key: 'ALT', name: 'General' };
  const sameProject = { key: 'GEN', name: 'General' };
  const different = { key: 'OTHER', name: 'General archive' };
  expect(projectsToReplace(jira, [sameProject, different, sameName], true)).toEqual([
    sameProject,
    sameName,
  ]);
  expect(projectsToReplace(jira, [sameName, different], false)).toEqual([]);
  expect(() => projectsToReplace(jira, [sameProject], false)).toThrow('Project key already in use');
  expect(() => projectsToReplace(jira, [{ ...different, key: 'GEN' }], true)).toThrow(
    'Project key already in use',
  );
});
