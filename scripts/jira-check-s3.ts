import { S3Client } from 'bun';
import { env } from './jira-poc.ts';

async function main() {
  const client = new S3Client({
    endpoint: env('S3_ENDPOINT'),
    bucket: env('S3_BUCKET'),
    region: process.env.S3_REGION || 'us-east-1',
    accessKeyId: env('S3_ACCESS_KEY_ID'),
    secretAccessKey: env('S3_SECRET_ACCESS_KEY'),
    virtualHostedStyle: process.env.S3_FORCE_PATH_STYLE === 'false',
  });
  type Entry = { key: string; timestamp: number };
  const latest: Entry[] = [];
  let oldest: Entry | undefined;
  let token: string | undefined;
  let count = 0;
  let undated = 0;
  do {
    const page = await client.list({ continuationToken: token });
    for (const object of page.contents ?? []) {
      count++;
      const timestamp = Date.parse(object.lastModified ?? '');
      if (!object.key || !Number.isFinite(timestamp)) {
        undated++;
        continue;
      }
      const entry = { key: object.key, timestamp };
      if (!oldest || timestamp < oldest.timestamp) oldest = entry;
      if (latest.length < 50 || timestamp > latest[49].timestamp) {
        latest.push(entry);
        latest.sort((a, b) => b.timestamp - a.timestamp);
        if (latest.length > 50) latest.pop();
      }
    }
    token = page.nextContinuationToken;
    if (page.isTruncated && !token) throw new Error('Incomplete bucket listing');
  } while (token);

  const describe = (entry: Entry) =>
    `${JSON.stringify(entry.key)} — ${new Date(entry.timestamp).toISOString()}`;
  console.log(`${count} current objects; showing ${latest.length} most recently modified`);
  for (const entry of latest) console.log(JSON.stringify(entry.key));
  if (latest.length) console.log(`Newest: ${describe(latest[0])}`);
  if (oldest) console.log(`Oldest: ${describe(oldest)}`);
  if (undated) console.warn(`${undated} objects had no usable key or last-modified date`);
}

if (import.meta.main) await main();
