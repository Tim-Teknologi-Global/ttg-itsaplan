import { createOpenAI } from '@ai-sdk/openai';
import { defineAgent, defineDynamic } from 'eve';
import { defineModel } from 'eve/models';
import { profile, providerToken } from './profiles';

export default defineAgent({
  defaultTools: false,
  model: defineDynamic(async (ctx) => {
    const id = ctx.session.auth.current?.principalId;
    if (!id) throw new Error('Missing Eve agent identity');
    const { model } = await profile(id);
    return defineModel({
      id: `openai/${model}`,
      authKey: `agent-${id}`,
      auth: { getToken: async () => ({ token: await providerToken(id) }) },
      create: ({ token }) =>
        createOpenAI({ apiKey: token, baseURL: 'https://api.openai.com/v1' })(model),
    });
  }),
  experimental: { workflow: { world: '@workflow/world-postgres' } },
});
