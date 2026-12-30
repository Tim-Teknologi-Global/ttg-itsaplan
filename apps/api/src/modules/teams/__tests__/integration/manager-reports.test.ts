import { expect, it } from 'bun:test';
import { db, workspaceManager } from '@repo/db';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { app, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { joinProject } from '#tests/helpers/members';

it('isolates manager reports to managed teams and applies multipliers only to Development', async () => {
  await resetDb();
  const owner = await signUpTestUser({ name: 'Report owner' });
  const api = authedApi(owner.cookie);
  await createProject(api, { key: 'RPT', name: 'Reports' });
  const manager = await joinProject(api, 'RPT');
  const member = await joinProject(api, 'RPT');
  const admin = await signUpTestUser();
  await db
    .insert(workspaceManager)
    .values({ workspaceId: owner.workspaceId!, userId: admin.userId, role: 'admin' });
  const target = api.projects({ projectKey: 'RPT' });
  const { project, columns } = (await target.get()).data!;
  expect(
    (
      await api
        .teams({ teamId: project.teamId })
        .members({ userId: manager.userId })
        .patch({ role: 'manager' })
    ).status,
  ).toBe(204);
  const task = (
    await target.issues.post({ title: '[2026] [UFI-12] Work', columnId: columns[0].id })
  ).data!;
  const day = new Date().toISOString().slice(0, 10);
  for (let i = 0; i < 2; i++)
    expect(
      (
        await api
          .issues({ issueId: task.id })
          .worklogs.post({ spentOn: day, minutes: 20, note: 'Private detail' })
      ).status,
    ).toBe(201);
  const range = { from: day, to: day };
  const development = { ...range, projectId: project.id };
  const weekly = { ...range, notes: 'Review <billing> & dates' };
  const send = (
    cookie: string,
    path: string,
    body?: object,
    method = body ? 'POST' : 'GET',
    extra = {},
  ) =>
    app.handle(
      new Request(`http://localhost/teams/${project.teamId}/reports/manager${path}`, {
        method,
        headers: { cookie, 'Content-Type': 'application/json', ...extra },
        body: body && JSON.stringify(body),
      }),
    );
  for (const [path, body, method] of [
    ['', undefined, 'GET'],
    ['/weekly', weekly, 'POST'],
    ['/weekly/export', weekly, 'POST'],
    ['/development', development, 'POST'],
    ['/development/export', development, 'POST'],
    [
      '/development/multipliers',
      { projectId: project.id, multipliers: [{ userId: owner.userId, multiplier: 2.05 }] },
      'PUT',
    ],
  ] as const) {
    expect((await send(member.cookie, path, body, method)).status).toBe(403);
  }
  expect((await send(owner.cookie, '', undefined)).status).toBe(200);
  expect((await send(admin.cookie, '')).status).toBe(403);
  expect(
    (await send(manager.cookie, '/weekly', weekly, 'POST', { 'x-mcp-loopback': '1' })).status,
  ).toBe(403);
  expect(
    (
      await send(
        manager.cookie,
        '/development/multipliers',
        { projectId: project.id, multipliers: [{ userId: owner.userId, multiplier: 2.05 }] },
        'PUT',
      )
    ).status,
  ).toBe(204);
  const preview = await send(manager.cookie, '/development', development);
  expect(preview.status).toBe(200);
  expect(await preview.json()).toMatchObject({
    totalMinutes: 40,
    adjustedMinutes: 90,
    rows: [
      { task: '[UFI-12] Work', minutes: 20, multiplier: 2.05, adjustedMinutes: 45 },
      { adjustedMinutes: 45 },
    ],
  });
  const sheetResponse = await send(manager.cookie, '/development/export', development);
  expect(sheetResponse.status).toBe(200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await sheetResponse.arrayBuffer());
  expect(book.worksheets[0].getCell('F6').value).toBe(1.5);
  const weeklyResponse = await send(manager.cookie, '/weekly', weekly);
  expect(weeklyResponse.status).toBe(200);
  expect(await weeklyResponse.json()).toMatchObject({
    totalMinutes: 40,
    byProject: [{ id: project.id, minutes: 40 }],
    byPerson: [{ id: owner.userId, minutes: 40 }],
  });
  const document = await send(manager.cookie, '/weekly/export', weekly);
  expect(document.status).toBe(200);
  const zip = await JSZip.loadAsync(await document.arrayBuffer());
  const xml = await zip.file('word/document.xml')!.async('string');
  expect(xml).toContain('Review &lt;billing&gt; &amp; dates');
  expect(xml).toContain('Total logged hours: 0.67');
  expect(xml).not.toContain('Private detail');
  const timesheet = await api
    .workspaces({ workspaceId: owner.workspaceId! })
    .reports.timesheet.entries.get({ query: range });
  expect(timesheet.data?.totalMinutes).toBe(40);
  const outsider = await signUpTestUser();
  const otherApi = authedApi(outsider.cookie);
  await createProject(otherApi, { key: 'OTH', name: 'Other' });
  const other = (await otherApi.projects({ projectKey: 'OTH' }).get()).data!.project;
  expect(
    (await send(manager.cookie, '/development', { ...development, projectId: other.id })).status,
  ).toBe(404);
  expect(
    (await send(manager.cookie, '/weekly', { ...weekly, projectIds: [other.id] })).status,
  ).toBe(404);
});
