import { beforeEach, describe, expect, it } from 'bun:test';
import ExcelJS from 'exceljs';
import { app, authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { addProjectMember, joinProject } from '#tests/helpers/members';
import { resetDb } from '#tests/helpers/db';

const date = (offset: number) => {
  const value = new Date();
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
};
async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const api = authedApi(owner.cookie);
  await createProject(api, { key: 'MKT', name: 'Marketing' });
  const project = api.projects({ projectKey: 'MKT' });
  const view = (await project.get()).data!;
  const columnId = view.columns[0]!.id;
  return { owner, api, project, columnId, workspaceId: owner.workspaceId! };
}

async function log(api: Api, issueId: number, minutes: number, spentOn: string, note?: string) {
  return api.issues({ issueId }).worklogs.post({ minutes, spentOn, note });
}

const timesheet = (
  api: Api,
  workspaceId: number,
  query: { from: string; to: string; [key: string]: unknown },
) => api.workspaces({ workspaceId }).reports.timesheet.get({ query });
const exportTimesheet = (api: Api, workspaceId: number, from: string, to: string) =>
  api.workspaces({ workspaceId }).reports.timesheet.export.get({ query: { from, to } });
const authors = (api: Api, workspaceId: number, from: string, to: string) =>
  api.workspaces({ workspaceId }).reports.timesheet.authors.get({ query: { from, to } });

describe('workspace timesheet', () => {
  beforeEach(resetDb);

  it('keeps named timesheet settings private even from workspace owners', async () => {
    const { api, workspaceId } = await setup();
    const member = await joinProject(api, 'MKT');
    const mine = member.api.workspaces({ workspaceId }).reports.timesheet.templates;
    const other = api.workspaces({ workspaceId }).reports.timesheet.templates;
    const input = {
      name: 'Week',
      filters: {
        filters: { from: date(-7), to: date(0) },
        preset: 'thisWeek' as const,
        mode: 'timeline' as const,
        bucket: 'day' as const,
        timelineGrouping: 'user',
        detailedGrouping: '',
        sort: { key: 'date' as const, direction: 'asc' as const },
      },
    };
    const created = await mine.post(input);
    expect(created.status).toBe(200);
    const id = created.data!.id;
    expect((await other.get()).data).toEqual([]);
    expect((await other({ id }).put(input)).status).toBe(404);
    expect((await other({ id }).delete()).status).toBe(404);
    expect((await mine({ id }).put({ ...input, name: 'My week' })).data?.name).toBe('My week');
    expect((await mine.get()).data?.[0]?.filters.preset).toBe('thisWeek');
    expect((await mine({ id }).delete()).status).toBe(204);
  });

  it('filters worklogs by the current cycle of each issue', async () => {
    const { api, workspaceId, project, columnId } = await setup();
    const cycle = (
      await project.cycles.post({ name: 'Sprint', startDate: date(-1), endDate: date(5) })
    ).data!;
    for (const cycleId of [cycle.id, undefined]) {
      const task = (
        await project.issues.post({ title: cycleId ? 'Sprint task' : 'Backlog', columnId, cycleId })
      ).data!;
      await log(api, task.id, cycleId ? 60 : 15, date(0));
    }
    const report = api.workspaces({ workspaceId }).reports.timesheet;
    const range = { from: date(-1), to: date(0) };
    const query = { ...range, cycleIds: String(cycle.id), all: 'true' as const };
    expect((await report.options.get({ query: range })).data?.cycles).toMatchObject([
      { id: String(cycle.id), label: 'MKT · Sprint' },
    ]);
    expect((await report.timeline.get({ query })).data?.totalMinutes).toBe(60);
    expect((await report.entries.get({ query })).data?.totalMinutes).toBe(60);
    expect(
      (await report.entries.get({ query: { ...query, cycleIds: `${cycle.id},none` } })).data
        ?.totalMinutes,
    ).toBe(75);
  });

  it('shares filters, full totals, and author access across report views and export', async () => {
    const { owner, api, project, columnId, workspaceId } = await setup();
    const member = await joinProject(api, 'MKT');
    const issue = (await project.issues.post({ title: 'Report issue', columnId })).data!;
    const from = date(-7);
    const to = date(0);
    await log(api, issue.id, 60, from, 'Owner note');
    await log(member.api, issue.id, 30, to, 'Member note');
    const report = api.workspaces({ workspaceId }).reports.timesheet;
    const filters = { from, to, issueIds: String(issue.id) };
    const all = { ...filters, pageSize: 1, all: 'true' as const, cycleIds: 'none' };
    expect((await report.entries.get({ query: all })).data?.items).toHaveLength(2);
    expect((await report.timeline.get({ query: all })).data?.items).toHaveLength(2);
    expect(
      (await report.timeline.get({ query: { ...all, cycleIds: '9999' } })).data?.items,
    ).toHaveLength(0);
    const entries = await report.entries.get({
      query: { ...filters, pageSize: 1, grouping: 'issue' },
    });
    expect(entries.status).toBe(200);
    expect(entries.data).toMatchObject({
      total: 2,
      totalMinutes: 90,
      items: [{ note: 'Owner note' }],
      groups: [{ count: 2, totalMinutes: 90 }],
    });
    const timeline = await report.timeline.get({
      query: { ...filters, grouping: 'user,initiative,issue', bucket: 'week', pageSize: 1 },
    });
    expect(timeline.status).toBe(200);
    expect(timeline.data).toMatchObject({ total: 2, totalMinutes: 90 });
    expect(timeline.data!.items).toHaveLength(1);
    expect(timeline.data!.items[0].groups[1].id).toBe('none');
    const summary = await report.timeline.get({
      query: { ...filters, grouping: '', bucket: 'month' },
    });
    expect(summary.data).toMatchObject({ total: 1, totalMinutes: 90 });
    const restricted = member.api.workspaces({ workspaceId }).reports.timesheet;
    const own = await restricted.entries.get({ query: { ...filters, userIds: owner.userId } });
    expect(own.data).toMatchObject({
      total: 1,
      totalMinutes: 30,
      items: [{ note: 'Member note' }],
    });
    expect((await restricted.options.get({ query: filters })).data).toMatchObject({
      users: [],
      issues: [{ id: String(issue.id) }],
    });
    const response = await app.handle(
      new Request(
        `http://localhost/workspaces/${workspaceId}/reports/timesheet/export?${new URLSearchParams({ ...filters, userIds: member.userId, bucket: 'week', grouping: 'user,issue' })}`,
        { headers: { cookie: owner.cookie } },
      ),
    );
    expect(response.status).toBe(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await response.arrayBuffer());
    expect(workbook.getWorksheet('Timesheet')!.getCell('D6').value).toBe(0.5);
    const grid = workbook.getWorksheet('Timeline')!;
    expect(grid.getCell('C1').value).toBeInstanceOf(Date);
    expect(grid.getCell('B4').value).toBe(0.5);
  });

  it('groups worklogs by issue and day and calculates author and workspace totals', async () => {
    const { owner, api, project, columnId, workspaceId } = await setup();
    const { userId: assigneeId } = await joinProject(api, 'MKT');
    const issue = (
      await project.issues.post({ title: 'First', columnId, assigneeUserId: assigneeId })
    ).data!;
    const other = (await project.issues.post({ title: 'Second', columnId })).data!;
    await log(api, issue.id, 60, date(-1));
    await log(api, issue.id, 45, date(-1));
    await log(api, issue.id, 30, date(0));
    await log(api, other.id, 15, date(0));

    const from = date(-1),
      to = date(0);
    const res = await timesheet(api, workspaceId, { from, to });
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({
      total: 2,
      page: 1,
      pageSize: 25,
      from: new Date(`${from}T00:00:00.000Z`),
      to: new Date(`${to}T00:00:00.000Z`),
      projectIds: [expect.any(Number)],
      totalMinutes: 150,
      items: [
        {
          userId: owner.userId,
          issueId: issue.id,
          projectRef: expect.stringMatching(/\.MKT$/),
          sequenceNumber: issue.sequenceNumber,
          title: 'First',
          days: { [from]: 105, [to]: 30 },
          totalMinutes: 135,
        },
        { userId: owner.userId, issueId: other.id, totalMinutes: 15, days: { [to]: 15 } },
      ],
      authors: [{ userId: owner.userId, days: { [from]: 105, [to]: 45 }, totalMinutes: 150 }],
      days: { [from]: 105, [to]: 45 },
    });
  });

  it('filters by author and paginates issue rows without changing report totals', async () => {
    const { owner, api, project, columnId, workspaceId } = await setup();
    const issue1 = (await project.issues.post({ title: 'One', columnId })).data!;
    const issue2 = (await project.issues.post({ title: 'Two', columnId })).data!;
    await log(api, issue1.id, 10, date(0));
    await log(api, issue2.id, 20, date(0));
    const from = date(0),
      to = date(0);

    const page = await timesheet(api, workspaceId, { from, to, page: 2, pageSize: 1 });
    expect(page.status).toBe(200);
    expect(page.data).toMatchObject({
      total: 2,
      page: 2,
      pageSize: 1,
      totalMinutes: 30,
      items: [{ issueId: issue2.id }],
    });
    const beyondLast = await timesheet(api, workspaceId, { from, to, page: 3, pageSize: 1 });
    expect(beyondLast.data).toMatchObject({ total: 2, page: 3, totalMinutes: 30, items: [] });
    const filtered = await timesheet(api, workspaceId, { from, to, userId: owner.userId });
    expect(filtered.data!.totalMinutes).toBe(30);
    expect(filtered.data!.items).toHaveLength(2);
  });

  it('exports a readable workbook with numeric hours and safe string cells', async () => {
    const { owner, api, project, columnId, workspaceId } = await setup();
    const issue = (await project.issues.post({ title: '=formula', columnId })).data!;
    const from = date(0);
    await log(api, issue.id, 90, from, '=1+1\nSecond line');
    await log(api, issue.id, 19, from);
    const response = await exportTimesheet(api, workspaceId, from, from);
    expect(response.status).toBe(200);
    const raw = await response;
    expect(raw.response.headers.get('content-type')).toContain('spreadsheetml.sheet');
    expect(raw.response.headers.get('content-disposition')).toBe(
      `attachment; filename="timesheet-${from}-${from}.xlsx"`,
    );
    const workbook = new ExcelJS.Workbook();
    const binary = await app.handle(
      new Request(
        `http://localhost/workspaces/${workspaceId}/reports/timesheet/export?from=${from}&to=${from}`,
        { headers: { cookie: owner.cookie } },
      ),
    );
    await workbook.xlsx.load(await binary.arrayBuffer());
    const sheet = workbook.getWorksheet('Timesheet')!;
    expect(sheet.getCell('A1').value).toBe('Detailed timesheets');
    expect(sheet.getCell('A2').value).toMatch(/^Period: /);
    expect(sheet.views[0]).toMatchObject({ state: 'frozen', ySplit: 3 });
    expect(sheet.getCell('A3').fill).toMatchObject({ fgColor: { argb: 'FF52677A' } });
    expect(sheet.getCell('F3').value).toBe('Comment');
    expect(sheet.getCell('A4').value).toBe('Owner (2 entries)');
    expect(sheet.getCell('D4').value).toBe(109 / 60);
    expect(sheet.getCell('A5').value).toBe('Owner');
    expect(sheet.getCell('B5').value).toBe('Marketing');
    expect(sheet.getCell('C5').value).toBe(`[MKT-${issue.sequenceNumber}] =formula`);
    expect(sheet.getCell('D5').value).toBe(1.5);
    expect(sheet.getCell('E5').value).toEqual(new Date(`${from}T00:00:00Z`));
    expect(sheet.getCell('F5').value).toBe('=1+1\nSecond line');
    expect(sheet.getCell('F5').alignment.wrapText).toBe(true);
    expect(sheet.getCell('F6').value).toBeNull();
    expect(sheet.getCell('D6').value).toBe(19 / 60);
    expect(sheet.getCell('A7').value).toBe('Total');
    expect(sheet.getCell('D7').value).toBe(109 / 60);
    expect((await exportTimesheet(api, workspaceId, '2025-02-30', '2025-03-01')).status).toBe(400);
  });

  it('lists distinct authors with worklogs in range and returns empty reports when none match', async () => {
    const { owner, api, project, columnId, workspaceId } = await setup();
    const issue = (await project.issues.post({ title: 'Task', columnId })).data!;
    await log(api, issue.id, 20, date(0));
    expect((await authors(api, workspaceId, date(0), date(0))).data).toEqual([
      { userId: owner.userId, userName: 'Owner' },
    ]);
    expect((await authors(api, workspaceId, date(-3), date(-2))).data).toEqual([]);
    expect(
      (await timesheet(api, workspaceId, { from: date(-3), to: date(-2) })).data,
    ).toMatchObject({
      items: [],
      total: 0,
      authors: [],
      days: {},
      totalMinutes: 0,
    });
  });

  it('accepts long ranges and rejects invalid and reversed dates', async () => {
    const { api, workspaceId } = await setup();
    for (const [from, to] of [
      ['2025-01-01', '2025-02-01'],
      ['2025-01-01', '2025-12-31'],
    ]) {
      expect((await timesheet(api, workspaceId, { from, to })).status).toBe(200);
      expect((await authors(api, workspaceId, from, to)).status).toBe(200);
    }
    for (const [from, to] of [
      ['2025-02-30', '2025-03-01'],
      ['2025-01-02', '2025-01-01'],
    ]) {
      expect((await timesheet(api, workspaceId, { from, to })).status).toBe(400);
      expect((await authors(api, workspaceId, from, to)).status).toBe(400);
    }
  });

  it('groups worklogs by author when users log time on the same issue', async () => {
    const { owner, api, project, columnId, workspaceId } = await setup();
    const issue = (await project.issues.post({ title: 'Shared task', columnId })).data!;
    const { api: member, userId: memberId } = await joinProject(api, 'MKT');
    await log(api, issue.id, 10, date(0));
    await log(member, issue.id, 20, date(0));

    const report = await timesheet(api, workspaceId, { from: date(0), to: date(0) });
    expect(report.data).toMatchObject({
      total: 2,
      totalMinutes: 30,
    });
    expect(report.data!.items.map(({ userId, totalMinutes }) => [userId, totalMinutes])).toEqual(
      expect.arrayContaining([
        [owner.userId, 10],
        [memberId, 20],
      ]),
    );
    expect(report.data!.authors.map(({ userId, totalMinutes }) => [userId, totalMinutes])).toEqual(
      expect.arrayContaining([
        [owner.userId, 10],
        [memberId, 20],
      ]),
    );
    expect(
      (await timesheet(api, workspaceId, { from: date(0), to: date(0), userId: memberId })).data,
    ).toMatchObject({
      total: 1,
      totalMinutes: 20,
      items: [{ userId: memberId, issueId: issue.id }],
    });
  });

  it('includes worklogs from every project in the workspace', async () => {
    const { api, workspaceId } = await setup();
    await createProject(api, { key: 'OPS', name: 'Operations' });
    const member = await addProjectMember(api, 'OPS');
    const project = member.projects({ projectKey: 'OPS' });
    const issue = (
      await project.issues.post({
        title: 'Operations task',
        columnId: (await project.get()).data!.columns[0]!.id,
      })
    ).data!;
    await log(member, issue.id, 25, date(0));

    const res = await timesheet(api, workspaceId, { from: date(0), to: date(0) });
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({
      projectIds: expect.arrayContaining([expect.any(Number), expect.any(Number)]),
      items: [{ projectRef: expect.stringMatching(/\.OPS$/), issueId: issue.id, totalMinutes: 25 }],
      totalMinutes: 25,
    });
  });

  it('excludes projects from another workspace and their authors', async () => {
    const { owner, api, project, columnId, workspaceId } = await setup();
    const issue = (await project.issues.post({ title: 'Local', columnId })).data!;
    const other = await signUpTestUser();
    const otherApi = authedApi(other.cookie);
    await createProject(otherApi, { key: 'EXT', name: 'External' });
    const externalProject = otherApi.projects({ projectKey: 'EXT' });
    const externalIssue = (
      await externalProject.issues.post({
        title: 'External',
        columnId: (await externalProject.get()).data!.columns[0]!.id,
      })
    ).data!;
    await log(api, issue.id, 15, date(0));
    await log(otherApi, externalIssue.id, 90, date(0));

    const report = await timesheet(api, workspaceId, { from: date(0), to: date(0) });
    expect(report.data).toMatchObject({
      total: 1,
      totalMinutes: 15,
      items: [{ issueId: issue.id, userId: owner.userId }],
      authors: [{ userId: owner.userId, totalMinutes: 15 }],
    });
    expect((await authors(api, workspaceId, date(0), date(0))).data).toEqual([
      { userId: owner.userId, userName: 'Owner' },
    ]);
  });

  it('scopes member reports, author lists, and exports to their own worklogs', async () => {
    const { owner, api, project, columnId, workspaceId } = await setup();
    const member = await joinProject(api, 'MKT', { name: 'Member' });
    const issue = (await project.issues.post({ title: 'Shared issue', columnId })).data!;
    const from = date(0);
    await log(api, issue.id, 90, from);
    await log(member.api, issue.id, 30, from);

    const query = { from, to: from, userId: owner.userId };
    const { data } = await timesheet(member.api, workspaceId, query);
    expect(data).toMatchObject({
      total: 1,
      items: [{ userId: member.userId, totalMinutes: 30 }],
      authors: [{ userId: member.userId, totalMinutes: 30 }],
      days: { [from]: 30 },
      totalMinutes: 30,
    });
    expect((await authors(member.api, workspaceId, from, from)).data).toEqual([
      { userId: member.userId, userName: 'Member' },
    ]);
    const binary = await app.handle(
      new Request(
        `http://localhost/workspaces/${workspaceId}/reports/timesheet/export?${new URLSearchParams(query)}`,
        {
          headers: { cookie: member.cookie },
        },
      ),
    );
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await binary.arrayBuffer());
    const sheet = workbook.getWorksheet('Timesheet')!;
    expect(sheet.getCell('A5').value).toBe('Member');
    expect(sheet.getCell('A6').value).toBe('Total');
    expect(sheet.getCell('D6').value).toBe(0.5);

    expect(
      (await api.workspaces({ workspaceId }).managers.post({ userId: member.userId })).status,
    ).toBe(201);
    expect((await timesheet(member.api, workspaceId, { from, to: from })).data?.totalMinutes).toBe(
      120,
    );
    expect((await timesheet(member.api, workspaceId, query)).data?.totalMinutes).toBe(90);
  });

  it('rejects non-members and unknown workspaces', async () => {
    const { api, workspaceId } = await setup();
    const outsider = authedApi((await signUpTestUser({ team: false })).cookie);
    const from = date(0),
      to = date(0);
    expect((await timesheet(outsider, workspaceId, { from, to })).status).toBe(404);
    expect((await authors(outsider, workspaceId, from, to)).status).toBe(404);
    expect((await exportTimesheet(outsider, workspaceId, from, to)).status).toBe(404);
    expect((await timesheet(api, 999999, { from, to })).status).toBe(404);
  });
});
