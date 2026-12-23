import { assertPublicHttpUrl, pinnedFetch } from '@repo/net';

export const DEFAULT_BASE_URL = 'https://api.openai.com/v1';

export async function providerBaseUrl(raw: unknown) {
  if (raw === undefined) return DEFAULT_BASE_URL;
  if (typeof raw !== 'string' || raw.length > 2048) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
      return null;
    await assertPublicHttpUrl(url.href, { publicOnly: true, signal: AbortSignal.timeout(5000) });
    return url.href.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function providerFetch(baseUrl: string): typeof globalThis.fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const base = new URL(baseUrl);
    if (
      request.method !== 'POST' ||
      url.protocol !== 'https:' ||
      url.origin !== base.origin ||
      !url.pathname.startsWith(`${base.pathname.replace(/\/$/, '')}/`)
    ) {
      throw new Error('Unexpected provider destination');
    }
    const body = await request.text();
    const headers = new Headers(request.headers);
    headers.set('content-length', String(Buffer.byteLength(body)));
    return pinnedFetch(url.href, {
      publicOnly: true,
      method: request.method,
      headers,
      body,
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(120_000)]),
      maxBytes: 8_388_608,
    });
  };
}
