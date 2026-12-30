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

  it('shares recurring team bookings and masks peer leave in either filter', async () => {
    const { api, owner, memberEvents, managerEvents, input } = await setup();
    const teamId = (await api.projects({ projectKey: 'PLN' }).get()).data!.project.teamId;
    const booking = {
      ...input,
      userId: null,
      teamId,
      type: 'booking' as const,
      recurrence: 'yearly' as const,
      startDate: '2026-12-31',
      endDate: '2027-01-02',
    };
    const saved = await memberEvents.post(booking);
    expect(saved.status).toBe(201);
    const range = { from: '2029-01-01', to: '2029-01-01', teamId };
    expect((await memberEvents.get({ query: range })).data?.events).toMatchObject([
      { startDate: new Date('2028-12-31'), endDate: new Date('2029-01-02'), canEdit: true },
    ]);
    expect(
      (await managerEvents.post({ ...input, teamId, userId: owner.userId, title: 'Private' }))
        .status,
    ).toBe(201);
    for (const filter of [{ teamId }, { userIds: owner.userId }]) {
      const result = await memberEvents.get({ query: { ...query, ...filter } });
      expect(result.data?.events).toMatchObject([
        {
          type: 'unavailable',
          title: '',
          minutesPerDay: null,
          canEdit: false,
          userId: owner.userId,
        },
      ]);
    }
    expect((await memberEvents({ eventId: saved.data!.id }).delete()).status).toBe(204);
  });

  it('skips February 29 in non-leap years and protects shared events from other members', async () => {
    const { api, workspace, memberEvents, input } = await setup();
    const peer = await joinProject(api, 'PLN');
    const teamId = (await api.projects({ projectKey: 'PLN' }).get()).data!.project.teamId;
    const holiday = {
      ...input,
      type: 'holiday' as const,
      userId: null,
      teamId,
      recurrence: 'yearly' as const,
      startDate: '2024-02-29',
      endDate: '2024-02-29',
    };
    const event = await memberEvents.post(holiday);
    expect(event.status).toBe(201);
    const events = peer.api.workspaces(workspace).reports.planner.events;
    const other = events({ eventId: event.data!.id });
    expect((await other.put(holiday)).status).toBe(404);
    expect((await other.delete()).status).toBe(404);
    for (const year of [2023, 2025, 2028, 2100]) {
      const result = await events.get({
        query: { teamId, from: `${year}-02-28`, to: `${year}-03-01` },
      });
      expect(result.data?.events).toHaveLength(year === 2028 ? 1 : 0);
    }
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
