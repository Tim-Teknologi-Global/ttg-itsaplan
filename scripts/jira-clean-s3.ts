import { deleteObject, listObjectVersions } from '../packages/storage/src/index.ts';
import { env } from './jira-poc.ts';

async function main() {
  const bucket = env('S3_BUCKET');
  const endpoint = new URL(env('S3_ENDPOINT')).origin;
  const [scope, flag, confirmation, ...extra] = Bun.argv.slice(2);
  const apply = flag === '--apply' && confirmation === bucket && !extra.length;
  const all = scope === '--all-projects';
  if ((!all && !/^[1-9]\d*$/.test(scope ?? '')) || (flag !== undefined && !apply)) {
    throw new Error(
      'Usage: bun run scripts/jira-clean-s3.ts <project-id | --all-projects> [--apply <exact-S3_BUCKET>]',
    );
  }
  const prefix = all ? 'projects/' : `projects/${scope}/`;

  console.log(
    `${apply ? 'Deleting' : 'Preview'} ${prefix} in bucket ${JSON.stringify(bucket)} at ${endpoint}`,
  );
  console.log(
    'Scope: matching keys, versions and delete markers. Database records are not changed.',
  );
  const entries = await Array.fromAsync(listObjectVersions(prefix));
  if (entries.some(({ key }) => !key.startsWith(prefix))) {
    throw new Error(`S3 returned a key outside ${prefix}; nothing was deleted`);
  }
  let deleted = 0;
  for (const { key, versionId } of entries) {
    const label = JSON.stringify(versionId ? { key, versionId } : { key });
    if (apply) {
      try {
        await deleteObject(key, versionId);
        deleted++;
      } catch (error) {
        throw new Error(
          `Stopped after deleting ${deleted}/${entries.length} entries; failed at ${label}`,
          { cause: error },
        );
      }
    }
    console.log(`${apply ? 'Deleted' : 'Would delete'} ${label}`);
  }
  console.log(`${entries.length} entries ${apply ? 'deleted' : 'eligible for deletion'}`);
  if (apply) {
    for await (const _entry of listObjectVersions(prefix)) {
      throw new Error(
        `${prefix} is not empty after deletion; stop writers and run the preview again`,
      );
    }
  }
}

if (import.meta.main) await main();
