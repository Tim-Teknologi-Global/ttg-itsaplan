import { MockLanguageModelV4 } from 'ai/test';
import { defineAgent, defineDynamic } from 'eve';
import { defineModel } from 'eve/models';

export default defineAgent({
  defaultTools: false,
  experimental: { workflow: { world: '@workflow/world-postgres' } },
  model: defineDynamic((ctx) => {
    const principal = ctx.session.auth.current?.principalId;
    if (principal !== 'alpha' && principal !== 'beta') throw new Error('Unknown fixture tenant');

    const id = `fixture-${principal}`;
    return {
      modelContextWindowTokens: 8_192,
      model: defineModel({
        id,
        authKey: id,
        auth: { getToken: async () => ({ token: `dummy-${principal}` }) },
        create({ token }) {
          if (token !== `dummy-${principal}`) throw new Error('Wrong fixture credential');

          return new MockLanguageModelV4({
            modelId: id,
            async doStream({ prompt }) {
              const hasResult = prompt.some(({ role }) => role === 'tool');
              const readOnly = prompt.some(
                ({ role, content }) =>
                  role === 'user' &&
                  content.some(
                    (part) => part.type === 'text' && part.text === 'Summarize the fixture issue.',
                  ),
              );
              const reply = hasResult || readOnly;
              const stream = new ReadableStream({
                start(controller) {
                  if (reply) {
                    controller.enqueue({ type: 'text-start', id: 'reply' });
                    controller.enqueue({ type: 'text-delta', id: 'reply', delta: id });
                    controller.enqueue({ type: 'text-end', id: 'reply' });
                  } else {
                    controller.enqueue({
                      type: 'tool-call',
                      toolCallId: 'record',
                      toolName: 'record_effect',
                      input: '{}',
                    });
                  }
                  controller.enqueue({
                    type: 'finish',
                    finishReason: { unified: reply ? 'stop' : 'tool-calls', raw: undefined },
                    usage: {
                      inputTokens: { total: 1, noCache: 1 },
                      outputTokens: { total: 1, text: 1 },
                    },
                  });
                  controller.close();
                },
              });
              return { stream };
            },
          });
        },
      }),
    };
  }),
});
