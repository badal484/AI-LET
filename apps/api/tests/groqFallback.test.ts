import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AIGateway } from '../src/modules/ai/gateway/AIGateway.js';
import { GroqProviderAdapter } from '../src/modules/ai/gateway/GroqProviderAdapter.js';
import { chatAIRoutes, backgroundAIRoute } from '../src/modules/ai/routing/aiRoutes.js';

describe('Groq Provider & Automatic Fallback', () => {
  let gateway: AIGateway;

  beforeEach(() => {
    gateway = AIGateway.getInstance();
  });

  it('has GroqProviderAdapter registered in AIGateway', () => {
    const adapter = gateway.getAdapter('groq');
    expect(adapter).toBeDefined();
    expect(adapter.providerName).toBe('groq');
    expect(adapter).toBeInstanceOf(GroqProviderAdapter);
  });

  it('resolves chatAIRoutes with Groq as fallback when primary is google', () => {
    const originalProvider = process.env['CHAT_PROVIDER'];
    const originalGoogle = process.env['GOOGLE_AI_API_KEY'];
    const originalGroq = process.env['GROQ_API_KEY'];
    const originalMistral = process.env['MISTRAL_API_KEY'];

    try {
      process.env['CHAT_PROVIDER'] = 'google';
      process.env['GOOGLE_AI_API_KEY'] = 'test-google-key';
      process.env['GROQ_API_KEY'] = 'gsk_test';
      delete process.env['MISTRAL_API_KEY'];

      const routes = chatAIRoutes();
      expect(routes.length).toBeGreaterThanOrEqual(2);
      expect(routes[0]?.provider).toBe('google');
      expect(routes[1]?.provider).toBe('groq');
    } finally {
      process.env['CHAT_PROVIDER'] = originalProvider;
      process.env['GOOGLE_AI_API_KEY'] = originalGoogle;
      process.env['GROQ_API_KEY'] = originalGroq;
      if (originalMistral) process.env['MISTRAL_API_KEY'] = originalMistral;
    }
  });

  it('resolves chatAIRoutes with Groq as primary when CHAT_PROVIDER=groq', () => {
    const originalProvider = process.env['CHAT_PROVIDER'];
    const originalGoogle = process.env['GOOGLE_AI_API_KEY'];
    const originalGroq = process.env['GROQ_API_KEY'];

    try {
      process.env['CHAT_PROVIDER'] = 'groq';
      process.env['GOOGLE_AI_API_KEY'] = 'test-google-key';
      process.env['GROQ_API_KEY'] = 'gsk_test';

      const routes = chatAIRoutes();
      expect(routes[0]?.provider).toBe('groq');
      expect(routes[1]?.provider).toBe('google');
    } finally {
      process.env['CHAT_PROVIDER'] = originalProvider;
      process.env['GOOGLE_AI_API_KEY'] = originalGoogle;
      process.env['GROQ_API_KEY'] = originalGroq;
    }
  });

  it('resolves backgroundAIRoute to Groq when other keys are absent', () => {
    const originalGoogle = process.env['GOOGLE_AI_API_KEY'];
    const originalGemini = process.env['GEMINI_API_KEY'];
    const originalMistral = process.env['MISTRAL_API_KEY'];
    const originalGroq = process.env['GROQ_API_KEY'];

    try {
      delete process.env['GOOGLE_AI_API_KEY'];
      delete process.env['GEMINI_API_KEY'];
      delete process.env['MISTRAL_API_KEY'];
      process.env['GROQ_API_KEY'] = 'gsk_test';

      const route = backgroundAIRoute();
      expect(route.provider).toBe('groq');
    } finally {
      if (originalGoogle) process.env['GOOGLE_AI_API_KEY'] = originalGoogle;
      if (originalGemini) process.env['GEMINI_API_KEY'] = originalGemini;
      if (originalMistral) process.env['MISTRAL_API_KEY'] = originalMistral;
      if (originalGroq) process.env['GROQ_API_KEY'] = originalGroq;
    }
  });

  // Never the real Groq API (paid, and the .env key is blanked in vitest.config.ts): a fake server that answers
  // like Groq, so the adapter's own request, parsing and model fallback are what's tested.
  describe('against a fake Groq server', () => {
    const calls: { model: string; stream: boolean; auth: string | null }[] = [];
    let failFirst = false;
    beforeEach(() => {
      calls.length = 0;
      process.env['GROQ_API_KEY'] = 'gsk_fake_test';
      vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
        expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
        const body = JSON.parse(String(init.body)) as { model: string; stream: boolean };
        calls.push({ model: body.model, stream: body.stream, auth: new Headers(init.headers).get('authorization') });
        if (failFirst && calls.length === 1) return new Response('{"error":"overloaded"}', { status: 503 });
        if (!body.stream) {
          return Response.json({ id: 'gen_1', model: body.model, choices: [{ message: { content: ' Hello there friend ' }, finish_reason: 'stop' }], usage: { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 } });
        }
        const sse = [
          { choices: [{ delta: { content: 'Hello ' } }] },
          { choices: [{ delta: { content: 'friend' }, finish_reason: 'stop' }], x_groq: { usage: { prompt_tokens: 7, completion_tokens: 2, total_tokens: 9 } } },
        ].map((c) => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n';
        return new Response(new Blob([sse]).stream(), { status: 200, headers: { 'content-type': 'text/event-stream' } });
      });
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      process.env['GROQ_API_KEY'] = '';
      failFirst = false;
    });

    it('generates text with the key, and reads the content and token usage', async () => {
      const res = await new GroqProviderAdapter().generate({ model: 'qwen/qwen3.8-27b', messages: [{ role: 'user', content: 'Say hello in 3 words' }] });
      expect(calls[0]).toEqual({ model: 'qwen/qwen3.8-27b', stream: false, auth: 'Bearer gsk_fake_test' });
      expect(res).toMatchObject({ provider: 'groq', content: 'Hello there friend', finishReason: 'stop' });
      expect(res.usage.totalTokens).toBe(10);
    });

    it('moves on to the next model when one is overloaded', async () => {
      failFirst = true;
      const res = await new GroqProviderAdapter().generate({ model: 'openai/gpt-oss-20b', messages: [{ role: 'user', content: 'hi' }] });
      expect(calls.length).toBe(2);
      expect(calls[1]!.model).not.toBe(calls[0]!.model);
      expect(res.content).toBe('Hello there friend');
    });

    it('streams text chunks: started, deltas, completed with usage', async () => {
      const events = [];
      for await (const evt of new GroqProviderAdapter().stream({ model: 'allam-2-7b', messages: [{ role: 'user', content: 'Say hello in 2 words' }] })) events.push(evt);
      expect(calls[0]!.stream).toBe(true);
      expect(events[0]?.type).toBe('started');
      expect(events.filter((e) => e.type === 'delta').map((e) => (e as { delta: string }).delta).join('')).toBe('Hello friend');
      const completed = events.find((e) => e.type === 'completed');
      expect(completed).toBeDefined();
    });
  });

  it('without a key it answers from the mock instead of calling Groq', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      const res = await gateway.generate({ model: 'qwen/qwen3.8-27b', messages: [{ role: 'user', content: 'hello' }] }, 'groq');
      expect(res.provider).toBe('groq');
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
