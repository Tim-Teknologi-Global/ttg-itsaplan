import { appendFile } from 'node:fs/promises';
import { defineTool } from 'eve/tools';
import { always } from 'eve/tools/approval';

export default defineTool({
  description: 'Record a fixture effect after approval.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  approval: always(),
  async execute(_input, ctx) {
    const path = process.env.EVE_FIXTURE_EFFECTS;
    if (!path) throw new Error('Missing fixture effects path');
    await appendFile(path, `${ctx.session.id}\n`);
    return 'recorded';
  },
});
