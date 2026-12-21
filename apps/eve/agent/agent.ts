import { defineAgent } from 'eve';
import { openai } from 'eve/models/openai';

if (!process.env.WORKFLOW_POSTGRES_URL) {
  throw new Error('Set WORKFLOW_POSTGRES_URL to the dedicated Eve database');
}

export default defineAgent({
  defaultTools: false,
  model: openai('gpt-4.1-mini'),
  experimental: {
    workflow: { world: '@workflow/world-postgres' },
  },
});
