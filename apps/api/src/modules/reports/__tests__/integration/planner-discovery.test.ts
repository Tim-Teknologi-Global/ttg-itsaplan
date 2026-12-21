import { beforeEach, describe, expect, it } from 'bun:test';
import { app, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { joinProject } from '#tests/helpers/members';
import { resetDb } from '#tests/helpers/db';

describe('workspace Planner discovery', () => {
  beforeEach(resetDb);

  it('pages issues outside the date window and scopes project filters to readable projects', async () => {
    const owner = await signUpTestUser();
    const api = authedApi(owner.cookie);
    const createdProject = await createProject(api, { key: 'PLN', name: 'Planning' });
    const project = api.projects({ projectKey: 'PLN' });
    const columnId = (await project.get()).data!.columns[0]!.id;
    const created = await project.issues.post({
      title: 'Far future work',
      columnId,
      dueDate: '2030-01-01',
    });
    expect(created.status).toBe(201);
    const workspaceId = owner.workspaceId!;
    const params = new URLSearchParams({
      q: 'future',
      projectIds: String(createdProject.data!.id),
      page: '1',
      pageSize: '1',
    });
    const response = await app.handle(
      new Request(
        `http://localhost/workspaces/${workspaceId}/reports/planner/discovery?${params}`,
        { headers: { cookie: owner.cookie } },
      ),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      total: 1,
      page: 1,
      pageSize: 1,
      items: [{ id: created.data!.id, dueDate: '2030-01-01' }],
    });
  });

  it('keeps discovery self-only for members and persists schedule changes through issue updates', async () => {
    const owner = await signUpTestUser();
    const api = authedApi(owner.cookie);
    await createProject(api, { key: 'PLN', name: 'Planning' });
    const project = api.projects({ projectKey: 'PLN' });
    const columnId = (await project.get()).data!.columns[0]!.id;
    const member = await joinProject(api, 'PLN');
    const { id } = (await project.issues.post({ title: 'Schedule me', columnId })).data!;
    const workspaceId = owner.workspaceId!;
    const own = member.api.workspaces({ workspaceId }).reports.planner.discovery;
    expect((await own.get()).data?.total).toBe(0);
    const issue = api.issues({ issueId: id });
    expect(
      (
        await issue.patch({
          startDate: '2026-02-10',
          dueDate: '2026-02-12',
          assigneeUserId: member.userId,
        })
      ).status,
    ).toBe(200);
    expect((await own.get({ query: { schedule: 'scheduled' } })).data?.items).toMatchObject([
      {
        id,
        startDate: new Date('2026-02-10'),
        dueDate: new Date('2026-02-12'),
        assigneeId: member.userId,
      },
    ]);
    expect((await issue.patch({ startDate: null, dueDate: null })).status).toBe(200);
    expect((await own.get({ query: { schedule: 'unscheduled' } })).data?.items).toMatchObject([
      { id, assigneeId: member.userId, startDate: null, dueDate: null },
    ]);
    expect((await issue.patch({ assigneeUserId: null })).status).toBe(200);
    expect((await own.get()).data?.total).toBe(0);
  });
});
