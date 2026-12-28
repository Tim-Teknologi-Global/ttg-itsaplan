import { beforeEach, describe, expect, it } from 'bun:test';
import { app, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { joinProject } from '#tests/helpers/members';

const query = { from: '2026-02-11', to: '2026-02-11' };

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const api = authedApi(owner.cookie);
  await createProject(api, { key: 'PLN', name: 'Planning' });
  const member = await joinProject(api, 'PLN');
  const workspace = { workspaceId: owner.workspaceId! };
  return {
    owner,
    api,
    member,
    workspace,
    managerEvents: api.workspaces(workspace).reports.planner.events,
    memberEvents: member.api.workspaces(workspace).reports.planner.events,
    input: {
      type: 'vacation' as const,
      userId: member.userId,
      title: '',
      startDate: '2026-02-10',
      endDate: '2026-02-12',
      minutesPerDay: 240,
    },
  };
}

describe('Planner events', () => {
  beforeEach(resetDb);

  it('creates, lists, edits and deletes an overlapping event without creating an issue', async () => {
    const { api, workspace, memberEvents, input } = await setup();
    const created = await memberEvents.post(input);
    expect(created.status).toBe(201);
    const event = memberEvents({ eventId: created.data!.id });
    expect((await memberEvents.get({ query })).data?.events).toMatchObject([
      {
        ...input,
        id: created.data!.id,
        startDate: new Date(input.startDate),
        endDate: new Date(input.endDate),
      },
    ]);
    expect((await api.workspaces(workspace).reports.planner.get({ query })).data?.items).toEqual(
      [],
    );
    expect(
      (await event.put({ ...input, type: 'sick_leave', title: 'Private detail' })).status,
    ).toBe(200);
    expect((await memberEvents.get({ query })).data?.events).toMatchObject([
      { type: 'sick_leave', title: '' },
    ]);
    expect(
      (await memberEvents.get({ query: { from: '2026-02-13', to: '2026-02-14' } })).data?.events,
    ).toEqual([]);
    expect((await event.delete()).status).toBe(204);
    expect((await memberEvents.get({ query })).data?.events).toEqual([]);
    expect((await event.delete()).status).toBe(404);
  });

  it('isolates personal events and allows only managers to create shared holidays', async () => {
    const { owner, member, workspace, managerEvents, memberEvents, input } = await setup();
    const privateEvent = await managerEvents.post({ ...input, userId: owner.userId });
    expect(privateEvent.status).toBe(201);
    const holiday = { ...input, type: 'holiday' as const, userId: null, minutesPerDay: null };
    const shared = await managerEvents.post(holiday);
    expect(shared.status).toBe(201);
    expect((await managerEvents.get({ query })).data?.people.map(({ userId }) => userId)).toContain(
      member.userId,
    );
    expect((await memberEvents.get({ query })).data).toMatchObject({
      events: [{ id: shared.data!.id }],
      people: [],
    });
    expect((await memberEvents.post(holiday)).status).toBe(403);
    expect((await memberEvents.post({ ...input, userId: owner.userId })).status).toBe(403);
    expect((await memberEvents({ eventId: privateEvent.data!.id }).put(input)).status).toBe(404);
    expect((await memberEvents({ eventId: shared.data!.id }).delete()).status).toBe(404);
    const outsider = await signUpTestUser();
    const outsiderApi = authedApi(outsider.cookie);
    expect((await managerEvents.post({ ...input, userId: outsider.userId })).status).toBe(404);
    expect(
      (await outsiderApi.workspaces(workspace).reports.planner.events.get({ query })).status,
    ).toBe(404);
    expect(
      (
        await outsiderApi
          .workspaces({ workspaceId: outsider.workspaceId! })
          .reports.planner.events({ eventId: shared.data!.id })
          .delete()
      ).status,
    ).toBe(404);
  });

  it('keeps workspace events out of project-scoped tool calls', async () => {
    const { owner, workspace } = await setup();
    const url = `http://localhost/workspaces/${workspace.workspaceId}/reports/planner/events?${new URLSearchParams(query)}`;
    for (const header of ['x-mcp-loopback', 'x-agent-project']) {
      const response = await app.handle(
        new Request(url, { headers: { cookie: owner.cookie, [header]: '1' } }),
      );
      expect(response.status).toBe(403);
    }
  });

  it('validates ranges and durations', async () => {
    const { managerEvents, input } = await setup();
    expect((await managerEvents.post({ ...input, userId: null })).status).toBe(400);
    expect((await managerEvents.post({ ...input, endDate: '2026-02-09' })).status).toBe(400);
    expect((await managerEvents.post({ ...input, startDate: '0000-01-01' })).status).toBe(400);
    expect((await managerEvents.post({ ...input, minutesPerDay: 1440 })).status).toBe(201);
    expect((await managerEvents.post({ ...input, minutesPerDay: 1441 })).status).toBe(400);
    expect((await managerEvents.get({ query: { ...query, from: '2026-02-30' } })).status).toBe(400);
    expect((await managerEvents.get({ query: { ...query, to: '2028-01-01' } })).status).toBe(400);
  });
});
