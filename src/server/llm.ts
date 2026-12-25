import type { LLMConfig } from './env';

export interface LLMMessage {
  role: 'system' | 'user';
  content: string;
}

export interface CompleteOptions {
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
}

/**
 * Thin provider adapter. No vendor SDK is required.
 * Supports Groq, OpenRouter, BytePlus ModelArk and any OpenAI-compatible endpoint,
 * plus Gemini's REST API.
 */
export class LLMClient {
  constructor(private readonly config: LLMConfig) {}

  get enabled(): boolean {
    if (this.config.provider === 'none') return false;
    if (!this.config.apiKey) return false;
    if (this.config.provider === 'gemini') return Boolean(this.config.model);
    return Boolean(this.config.baseUrl && this.config.model);
  }

  info(): { configured: boolean; provider: string; model: string | null } {
    return {
      configured: this.enabled,
      provider: this.config.provider === 'none' ? 'instant' : this.config.provider,
      model: this.enabled ? this.config.model : null,
    };
  }

  async complete(messages: LLMMessage[], options: CompleteOptions = {}): Promise<string> {
    if (!this.enabled) throw new Error('LLM is not configured');
    const timeoutMs = options.timeoutMs ?? this.config.timeoutMs;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      if (this.config.provider === 'gemini') {
        return await this.completeGemini(messages, options, controller.signal);
      }
      return await this.completeOpenAICompatible(messages, options, controller.signal);
    } finally {
      clearTimeout(timer);
    }
  }

  private async completeOpenAICompatible(messages: LLMMessage[], options: CompleteOptions, signal: AbortSignal): Promise<string> {
    const base = this.config.baseUrl.replace(/\/+$/, '');
    const url = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.config.apiKey}`,
    };
    if (this.config.provider === 'openrouter') {
      headers['HTTP-Referer'] = 'https://krikbuzz.live';
      headers['X-Title'] = 'Krikbuzz Live';
    }
    const response = await fetch(url, {
      method: 'POST',
      headers,
      signal,
      body: JSON.stringify({
        model: this.config.model,
        messages,
        temperature: options.temperature ?? 0.4,
        max_tokens: options.maxTokens ?? 160,
      }),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`${this.config.provider} returned HTTP ${response.status}: ${text.slice(0, 200)}`);
    }
    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (typeof content === 'string') return content.trim();
    if (Array.isArray(content)) return content.map((part) => part.text || '').join('').trim();
    throw new Error(`${this.config.provider} returned no text`);
  }

  private async completeGemini(messages: LLMMessage[], options: CompleteOptions, signal: AbortSignal): Promise<string> {
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    const userText = messages.filter((m) => m.role === 'user').map((m) => m.content).join('\n\n');
    const base = this.config.baseUrl.replace(/\/+$/, '');
    const url = `${base}/models/${encodeURIComponent(this.config.model)}:generateContent?key=${encodeURIComponent(this.config.apiKey)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        generationConfig: {
          temperature: options.temperature ?? 0.4,
          maxOutputTokens: options.maxTokens ?? 160,
        },
      }),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`gemini returned HTTP ${response.status}: ${text.slice(0, 200)}`);
    }
    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('') || '';
    if (!text.trim()) throw new Error('gemini returned no text');
    return text.trim();
  }
}
