import { createOpenAI } from '@ai-sdk/openai';
import { defineAgent, defineDynamic } from 'eve';
import { defineModel } from 'eve/models';
import { profile, providerToken } from './profiles';
import { DEFAULT_BASE_URL, providerFetch } from './provider';

export default defineAgent({
  defaultTools: false,
  model: defineDynamic(async (ctx) => {
    const id = ctx.session.auth.current?.principalId;
    if (!id) throw new Error('Missing Eve agent identity');
    const { model, baseUrl, contextWindowTokens } = await profile(id);
    const isOpenAI = baseUrl === DEFAULT_BASE_URL;
    if (!isOpenAI && contextWindowTokens === null) {
      throw new Error('Recreate this custom provider agent with its context window in tokens');
    }
    const selection = defineModel({
      id: `${isOpenAI ? 'openai' : 'custom'}/${model}`,
      authKey: `agent-${id}`,
      auth: { getToken: async () => ({ token: await providerToken(id) }) },
      create: ({ token }) =>
        isOpenAI
          ? createOpenAI({ apiKey: token, baseURL: DEFAULT_BASE_URL })(model)
          : createOpenAI({ apiKey: token, baseURL: baseUrl, fetch: providerFetch(baseUrl) }).chat(
              model,
            ),
    });
    return { model: selection, modelContextWindowTokens: contextWindowTokens ?? undefined };
  }),
  experimental: { workflow: { world: '@workflow/world-postgres' } },
});
