import { beforeEach, describe, expect, it } from 'bun:test';
import ExcelJS from 'exceljs';
import { app, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { joinProject } from '#tests/helpers/members';

const query = { from: '2026-02-11', to: '2026-02-11' };

describe('workspace Planner', () => {
  beforeEach(resetDb);

  it('lists overlapping and unscheduled issues across projects and scopes members to their assignments', async () => {
    const owner = await signUpTestUser({ name: 'Owner' });
    const api = authedApi(owner.cookie);
    await createProject(api, { key: 'PLN', name: 'Planning' });
    await createProject(api, { key: 'OPS', name: 'Operations' });
    const member = await joinProject(api, 'PLN');
    const project = api.projects({ projectKey: 'PLN' });
    const columnId = (await project.get()).data!.columns[0]!.id;
    const scheduled = (
      await project.issues.post({
        title: 'Scheduled',
        columnId,
        assigneeUserId: member.userId,
        startDate: '2026-02-10',
        dueDate: '2026-02-12',
      })
    ).data!;
    const unassigned = (await project.issues.post({ title: 'Unscheduled', columnId })).data!;
    await project.issues.post({ title: 'Earlier milestone', columnId, startDate: '2026-02-10' });
    const otherProject = api.projects({ projectKey: 'OPS' });
    const otherColumn = (await otherProject.get()).data!.columns[0]!.id;
    const other = (
      await otherProject.issues.post({
        title: 'Other project',
        assigneeUserId: owner.userId,
        columnId: otherColumn,
        dueDate: query.to,
      })
    ).data!;
    const workspaceId = owner.workspaceId!;
    const full = await api.workspaces({ workspaceId }).reports.planner.get({ query });
    expect(full.status).toBe(200);
    expect(full.data?.items.map((issue) => issue.id)).toEqual([
      other.id,
      scheduled.id,
      unassigned.id,
    ]);
    expect(full.data?.items[1]).toMatchObject({
      identifier: `PLN-${scheduled.sequenceNumber}`,
      assigneeId: member.userId,
      projectName: 'Planning',
    });
    const teamId = (await api.projects({ projectKey: 'PLN' }).get()).data!.project.teamId;
    const teamPlan = await api.workspaces({ workspaceId }).reports.planner.get({
      query: { ...query, teamId },
    });
    expect(teamPlan.data?.busy).toEqual([]);
    expect(teamPlan.data?.assignees.map(({ id }) => id)).toContain(member.userId);
    const planner = member.api.workspaces({ workspaceId }).reports.planner;
    const teamView = await planner.get({ query: { ...query, teamId } });
    expect(teamView.data?.items.map((item) => item.id)).toEqual([scheduled.id, unassigned.id]);
    expect(Object.keys(teamView.data!.busy[0]).sort()).toEqual([
      'assigneeId',
      'dueDate',
      'startDate',
    ]);
    expect(teamView.data?.busy).toMatchObject([
      { assigneeId: owner.userId, startDate: new Date(query.from), dueDate: new Date(query.to) },
    ]);
    expect(
      teamView.data?.assignees.find((person) => person.id === member.userId)?.assignableProjectIds,
    ).toHaveLength(1);
    expect((await planner.get({ query: { ...query, teamId: 999999 } })).status).toBe(403);
    const across = await planner.get({ query: { ...query, assigneeIds: owner.userId } });
    expect(across.data?.busy).toEqual(teamView.data!.busy);
    expect(across.data?.items).toEqual([]);
    const own = await member.api.workspaces({ workspaceId }).reports.planner.get({ query });
    expect(own.status).toBe(200);
    expect(own.data?.items.map((issue) => issue.id)).toEqual([scheduled.id]);
    expect(full.data?.assignees.map(({ id }) => id)).toContain(member.userId);
    const empty = await api.workspaces({ workspaceId }).reports.planner.get({
      query: { from: '2027-01-01', to: '2027-01-01' },
    });
    expect(empty.data?.assignees.map(({ id }) => id)).toContain(member.userId);
    expect(empty.data?.projects).toHaveLength(2);
    await member.api.issues({ issueId: scheduled.id }).comments.post({ body: 'Planner note' });
    const download = (cookie: string, extra = {}) =>
      app.handle(
        new Request(
          `http://localhost/workspaces/${workspaceId}/reports/planner/export?${new URLSearchParams({ ...query, ...extra })}`,
          { headers: { cookie } },
        ),
      );
    const response = await download(member.cookie);
    expect(response.status).toBe(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await response.arrayBuffer());
    expect(workbook.getWorksheet('Issues')!.getColumn(2).values).toEqual([
      undefined,
      'Issue ID',
      scheduled.id,
    ]);
    expect(workbook.getWorksheet('Comments')!.getCell('F2').value).toBe('Planner note');
    const filtered = new ExcelJS.Workbook();
    await filtered.xlsx.load(await (await download(owner.cookie, { q: 'other' })).arrayBuffer());
    expect(filtered.getWorksheet('Issues')!.getCell('B2').value).toBe(other.id);
    expect(filtered.getWorksheet('Issues')!.rowCount).toBe(2);
    const outsider = authedApi((await signUpTestUser()).cookie);
    expect((await outsider.workspaces({ workspaceId }).reports.planner.get({ query })).status).toBe(
      404,
    );
    expect(
      (
        await api
          .workspaces({ workspaceId })
          .reports.planner.get({ query: { ...query, from: '2026-02-30' } })
      ).status,
    ).toBe(400);
  });
});
