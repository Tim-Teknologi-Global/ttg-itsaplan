import { listObjects } from '../packages/storage/src/index.ts';

async function main() {
  type Entry = { key: string; timestamp: number };
  const latest: Entry[] = [];
  let oldest: Entry | undefined;
  let count = 0;
  let undated = 0;
  for await (const object of listObjects()) {
    count++;
    const timestamp = object.LastModified?.getTime() ?? NaN;
    if (!object.Key || !Number.isFinite(timestamp)) {
      undated++;
      continue;
    }
    const entry = { key: object.Key, timestamp };
    if (!oldest || timestamp < oldest.timestamp) oldest = entry;
    if (latest.length < 50 || timestamp > latest[49].timestamp) {
      latest.push(entry);
      latest.sort((a, b) => b.timestamp - a.timestamp);
      if (latest.length > 50) latest.pop();
    }
  }

  const describe = (entry: Entry) =>
    `${JSON.stringify(entry.key)} — ${new Date(entry.timestamp).toISOString()}`;
  console.log(`${count} current objects; showing ${latest.length} most recently modified`);
  for (const entry of latest) console.log(JSON.stringify(entry.key));
  if (latest.length) console.log(`Newest: ${describe(latest[0])}`);
  if (oldest) console.log(`Oldest: ${describe(oldest)}`);
  if (undated) console.warn(`${undated} objects had no usable key or last-modified date`);
}

if (import.meta.main) await main();
