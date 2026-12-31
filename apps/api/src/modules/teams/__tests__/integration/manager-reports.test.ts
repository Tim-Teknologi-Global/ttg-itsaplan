import { expect, it } from 'bun:test';
import { db, workspaceManager } from '@repo/db';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { app, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { shiftReportDay } from '../../manager-report-capacity';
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
    ['/weekly/settings', undefined, 'GET'],
    ['/weekly/forecast', { from: day }, 'POST'],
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
  expect(zip.file('word/media/chart1.png')).not.toBeNull();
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

it('calculates team capacity, keeps a stable forecast, and exports the same report', async () => {
  await resetDb();
  const owner = await signUpTestUser({ name: 'Report owner' });
  const api = authedApi(owner.cookie);
  await createProject(api, { key: 'CAP', name: 'Capacity' });
  const excluded = await joinProject(api, 'CAP');
  const target = api.projects({ projectKey: 'CAP' });
  const { project, columns } = (await target.get()).data!;
  const reportRoute = api.teams({ teamId: project.teamId }).reports.manager.weekly;
  const { settings } = (await reportRoute.settings.get()).data!;
  const planSettings = {
    ...settings,
    standupMinutes: 30,
    meetingMinutes: 60,
    excludedIds: [excluded.userId],
    memberMinutes: { [owner.userId]: 360 },
  };
  expect(
    (await reportRoute.settings.put({ ...planSettings, excludedIds: ['unknown'] })).status,
  ).toBe(400);
  expect((await reportRoute.settings.put({ ...planSettings, workDays: [] })).status).toBe(400);
  expect((await reportRoute.settings.put(planSettings)).data?.settings).toEqual(planSettings);
  expect(
    (
      await authedApi(excluded.cookie)
        .teams({ teamId: project.teamId })
        .reports.manager.weekly.settings.put(planSettings)
    ).status,
  ).toBe(403);
  const today = new Date().toISOString().slice(0, 10);
  const monday = shiftReportDay(today, -((new Date(today).getUTCDay() + 6) % 7));
  const next = shiftReportDay(monday, 7);
  const future = shiftReportDay(next, 7);
  const range = { from: monday, to: shiftReportDay(monday, 4) };
  expect(
    (
      await target.settings.estimates.patch({
        points: false,
        time: true,
        logging: true,
        dailyLimitMinutes: 480,
      })
    ).status,
  ).toBe(200);
  const issueInput = { columnId: columns[0].id, assigneeUserId: owner.userId };
  const item = await target.issues.post({
    ...issueInput,
    title: 'Multi-week issue',
    startDate: monday,
    dueDate: next,
    estimateMinutes: 121,
  });
  expect(item.status).toBe(201);
  const scheduled = await target.issues.post({
    ...issueInput,
    title: 'Unestimated',
    startDate: next,
    dueDate: next,
  });
  expect(scheduled.status).toBe(201);
  const planner = api.workspaces({ workspaceId: owner.workspaceId! }).reports.planner.events;
  const booking = {
    type: 'booking' as const,
    userId: owner.userId,
    title: 'Office reservation',
    startDate: next,
    endDate: next,
    minutesPerDay: 60,
  };
  expect((await planner.post(booking)).status).toBe(201);
  expect(
    (
      await planner.post({
        ...booking,
        type: 'holiday',
        title: 'Office holiday',
        userId: null,
        startDate: future,
        endDate: future,
        minutesPerDay: null,
      })
    ).status,
  ).toBe(201);
  expect(
    (await api.issues({ issueId: item.data!.id }).worklogs.post({ spentOn: monday, minutes: 60 }))
      .status,
  ).toBe(201);
  const preview = await reportRoute.post(range);
  expect(preview.data).toMatchObject({
    totalMinutes: 60,
    comparison: null,
    unestimatedIssues: 1,
    utilization: [
      {
        id: owner.userId,
        loggedMinutes: 60,
        capacityMinutes: 1800,
        standupMinutes: 150,
        meetingMinutes: 60,
      },
    ],
  });
  expect(preview.data?.availability).toHaveLength(4);
  expect(preview.data?.availability[0]).toMatchObject({
    from: new Date(next),
    people: [
      {
        capacityMinutes: 1800,
        availableMinutes: 1570,
        committedMinutes: 230,
        overbookedMinutes: 0,
      },
    ],
  });
  expect(preview.data?.availability[1]).toMatchObject({
    from: new Date(future),
    people: [{ capacityMinutes: 1440, availableMinutes: 1260 }],
  });
  expect((await reportRoute.forecast.post({ from: shiftReportDay(monday, -7) })).status).toBe(400);
  expect((await reportRoute.forecast.post({ from: range.to })).status).toBe(400);
  expect((await reportRoute.forecast.post({ from: monday })).status).toBe(200);
  expect((await reportRoute.forecast.post({ from: monday })).status).toBe(409);
  expect(
    (await api.issues({ issueId: item.data!.id }).patch({ estimateMinutes: 600 })).status,
  ).toBe(200);
  expect(
    (
      await reportRoute.settings.put({
        ...planSettings,
        memberMinutes: {},
        standupMinutes: 0,
        availabilitySource: 'bookings',
      })
    ).status,
  ).toBe(200);
  const saved = (await reportRoute.post(range)).data!;
  expect(saved.utilization[0]).toMatchObject({ capacityMinutes: 1800, standupMinutes: 150 });
  expect(saved.comparison).toMatchObject({
    byPerson: [{ name: 'Report owner', plannedMinutes: 1800, actualMinutes: 270 }],
    byProject: [{ name: 'Capacity', plannedMinutes: 101, actualMinutes: 60 }],
    byPersonProject: [{ name: 'Report owner · Capacity', plannedMinutes: 101, actualMinutes: 60 }],
  });
  expect(saved.availability[0].people[0]).toMatchObject({
    capacityMinutes: 2400,
    availableMinutes: 2280,
    committedMinutes: 120,
  });
  const document = await app.handle(
    new Request(`http://localhost/teams/${project.teamId}/reports/manager/weekly/export`, {
      method: 'POST',
      headers: { cookie: owner.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(range),
    }),
  );
  expect(document.status).toBe(200);
  const zip = await JSZip.loadAsync(await document.arrayBuffer());
  expect(Object.keys(zip.files).filter((name) => name.endsWith('.png'))).toHaveLength(7);
  expect(await zip.file('word/document.xml')!.async('string')).toContain('Actual minus plan (h)');
});
