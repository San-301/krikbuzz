import { afterEach, describe, expect, it, vi } from 'vitest';
import { LLMClient } from '../backend/src/llm';

function config(apiKey: string, provider: 'groq' | 'gemini' | 'none' = 'groq') {
  return {
    provider,
    apiKey,
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'openai/gpt-oss-20b',
    timeoutMs: 1000,
  } as const;
}

describe('LLM configuration', () => {
  it('keeps instant grounded mode for missing or template keys', () => {
    for (const key of ['', 'your_key', 'replace-with-a-key', 'changeme', 'placeholder', 'xxx']) {
      const client = new LLMClient(config(key, key ? 'groq' : 'none'));
      expect(client.info().configured, key).toBe(false);
    }
  });

  it('enables the provider only with a real-looking key and endpoint', () => {
    expect(new LLMClient(config('gsk_live_example_key_1234567890')).info()).toEqual({
      configured: true,
      provider: 'groq',
      model: 'openai/gpt-oss-20b',
    });
    expect(new LLMClient({ ...config('AIza-example-key'), provider: 'gemini' }).enabled).toBe(true);
  });

  it('sends the trimmed key when the host value has whitespace', async () => {
    const fetchMock = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) =>
      Response.json({ choices: [{ message: { content: 'OK' } }] }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = new LLMClient(config('  gsk_hosted_key_1234567890\n'));
    await expect(client.complete([{ role: 'user', content: 'ping' }])).resolves.toBe('OK');
    expect(fetchMock).toHaveBeenCalledOnce();
    const init = fetchMock.mock.calls[0]?.[1];
    expect((init?.headers as Record<string, string> | undefined)?.Authorization).toBe('Bearer gsk_hosted_key_1234567890');
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
