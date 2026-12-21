import { expect, test } from 'bun:test';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');

test('default development starts planner services only', () => {
  const result = Bun.spawnSync(['bun', 'run', 'dev', '--dry=json'], { cwd: root });
  expect(result.exitCode).toBe(0);

  const { tasks } = JSON.parse(result.stdout.toString()) as {
    tasks: { taskId: string; command: string }[];
  };
  const runnable = tasks.filter(({ command }) => command !== '<NONEXISTENT>');
  expect(runnable.map(({ taskId }) => taskId).sort()).toEqual([
    'api#dev',
    'bot#dev',
    'web#dev',
    'worker#dev',
  ]);
});
