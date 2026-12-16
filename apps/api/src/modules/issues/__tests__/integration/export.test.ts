import { beforeEach, describe, expect, it } from 'bun:test';
import ExcelJS from 'exceljs';
import { app, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { joinProject } from '#tests/helpers/members';

describe('issue Excel export', () => {
  beforeEach(resetDb);

  it('exports issue details, watchers, comments, and worklogs only to issue readers', async () => {
    const owner = await signUpTestUser({ name: 'Owner' });
    const client = authedApi(owner.cookie);
    await createProject(client, { key: 'MKT', name: 'Marketing' });
    const project = client.projects({ projectKey: 'MKT' });
    const columnId = (await project.get()).data!.columns[0]!.id;
    const member = await joinProject(client, 'MKT', { name: 'Contributor' });
    const { data: issue } = await project.issues.post({
      title: '=1+1',
      columnId,
      assigneeUserId: member.userId,
    });
    const issueId = issue!.id;
    const contributor = member.api.issues({ issueId });
    const comment = await contributor.comments.post({ body: '=1+1\nSecond line' });
    expect(comment.status).toBe(201);
    const spentOn = new Date().toISOString().slice(0, 10);
    expect(
      (await contributor.worklogs.post({ spentOn, minutes: 90, note: 'Investigated' })).status,
    ).toBe(201);

    const download = (cookie?: string) =>
      app.handle(
        new Request(`http://localhost/issues/${issueId}/export`, {
          headers: cookie ? { cookie } : undefined,
        }),
      );
    const response = await download(member.cookie);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('spreadsheetml.sheet');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await response.arrayBuffer());
    const overview = workbook.getWorksheet('Overview')!;
    const values = new Map<string, ExcelJS.CellValue>();
    overview.eachRow((row) => values.set(row.getCell(1).text, row.getCell(2).value));
    expect(values.get('Summary')).toBe('=1+1');
    expect(values.get('Creator')).toBe('Owner');
    expect(values.get('Assignee')).toBe('Contributor');
    expect(values.get('Time spent (hours)')).toBe(1.5);
    const watchers = workbook.getWorksheet('Watchers')!;
    expect(watchers.getColumn(1).values).toContain('Contributor');
    expect(workbook.getWorksheet('Comments')!.getCell('D2').value).toBe('=1+1\nSecond line');
    const worklogs = workbook.getWorksheet('Worklogs')!;
    expect(worklogs.getCell('A2').value).toBe('Contributor');
    expect(worklogs.getCell('C2').value).toEqual(new Date(`${spentOn}T00:00:00Z`));
    expect(worklogs.getCell('D2').value).toBe(1.5);
    expect(worklogs.getCell('E2').value).toBe('Investigated');
    expect((await download()).status).toBe(401);
    const outsider = await signUpTestUser();
    expect([403, 404]).toContain((await download(outsider.cookie)).status);
  });
});
