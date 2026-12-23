import { expect, test } from 'bun:test';
import { DEFAULT_BASE_URL, providerBaseUrl, providerFetch } from '../agent/provider';

test('defaults to OpenAI and refuses unsafe provider URL settings', async () => {
  expect(await providerBaseUrl(undefined)).toBe(DEFAULT_BASE_URL);
  for (const url of [
    'http://provider.example.com/v1',
    'https://user:pass@provider.example.com/v1',
    'https://provider.example.com/v1?key=secret',
    'https://127.0.0.1/v1',
  ]) {
    expect(await providerBaseUrl(url)).toBeNull();
  }
});

test('provider transport refuses requests outside the configured endpoint', async () => {
  const fetchModel = providerFetch('https://provider.example.com/v1');
  for (const url of [
    'https://other.example.com/v1/chat/completions',
    'https://provider.example.com/v10/chat/completions',
  ]) {
    await expect(fetchModel(url, { method: 'POST' })).rejects.toThrow(
      'Unexpected provider destination',
    );
  }
});
