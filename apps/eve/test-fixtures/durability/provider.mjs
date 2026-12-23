// Intercept only the provider boundary in the disposable Eve process.
const original = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname !== 'api.openai.com') return original(input, init);
  const request = new Request(input, init);
  const body = await request.json();
  if (
    request.headers.get('authorization') !== 'Bearer dummy' ||
    !['gpt-4.1-mini', 'flash'].includes(body.model) ||
    !JSON.stringify(body).includes('Reply politely.')
  )
    return new Response(null, { status: 403 });

  const item = { type: 'message', id: 'msg_1', phase: 'final_answer' };
  const events = [
    { type: 'response.created', response: { id: 'resp_1', created_at: 1, model: body.model } },
    { type: 'response.output_item.added', output_index: 0, item },
    { type: 'response.output_text.delta', item_id: item.id, delta: 'Hi!' },
    { type: 'response.output_item.done', output_index: 0, item },
    { type: 'response.completed', response: { usage: { input_tokens: 1, output_tokens: 1 } } },
  ];
  return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
    headers: { 'content-type': 'text/event-stream' },
  });
};
