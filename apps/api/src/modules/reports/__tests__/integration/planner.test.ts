import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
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
    const own = await member.api.workspaces({ workspaceId }).reports.planner.get({ query });
    expect(own.status).toBe(200);
    expect(own.data?.items.map((issue) => issue.id)).toEqual([scheduled.id]);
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
