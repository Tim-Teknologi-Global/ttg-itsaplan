import { env, jira, jiraRows, verifyEmail } from './jira-poc.ts';

const sites = ['https://timtekno.atlassian.net', 'https://bitzania.atlassian.net'];

async function main() {
  const email = env('JIRA_EMAIL');
  env('JIRA_API_TOKEN');

  for (const site of sites) {
    console.log(`\n${site}`);
    try {
      const account = (await (await jira('myself', undefined, 3, site)).json()) as {
        emailAddress?: string;
      };
      verifyEmail(account.emailAddress, email, 'JIRA_EMAIL');
      console.log('Authenticated');
      const projects = await Array.fromAsync(
        jiraRows<{ key: string; name: string }>('project/search', 'values', 3, 'orderBy=key', site),
      );
      console.log(`${projects.length} visible projects`);
      for (const { key, name } of projects) console.log(`${key}  ${name}`);
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    }
  }
}

if (import.meta.main) await main();
