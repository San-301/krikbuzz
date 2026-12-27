import { describe, expect, it } from 'vitest';
import { LLMClient } from '../src/server/llm';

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
});
