import { describe, it, expect, vi, afterEach } from 'vitest';
import { GoogleAIProviderAdapter } from '../../src/modules/ai/gateway/GoogleAIProviderAdapter.js';

/**
 * The Gemini key goes in the x-goog-api-key header, never in the URL: URLs end up in proxy and server
 * logs, error messages and traces. (Also lets the environment's network secret supply the key.)
 */
describe('Gemini API key is sent in a header, not the URL', () => {
  const KEY = 'test-secret-key-123';
  const saved = { g: process.env['GOOGLE_AI_API_KEY'], k: process.env['GEMINI_API_KEY'] };

  afterEach(() => {
    vi.unstubAllGlobals();
    if (saved.g === undefined) delete process.env['GOOGLE_AI_API_KEY'];
    else process.env['GOOGLE_AI_API_KEY'] = saved.g;
    if (saved.k === undefined) delete process.env['GEMINI_API_KEY'];
    else process.env['GEMINI_API_KEY'] = saved.k;
  });

  function stubFetch(body: unknown) {
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: { headers: Record<string, string> }) => {
        calls.push({ url: String(url), headers: init.headers });
        return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }),
    );
    return calls;
  }

  it('embeddings', async () => {
    process.env['GEMINI_API_KEY'] = KEY;
    delete process.env['GOOGLE_AI_API_KEY'];
    const calls = stubFetch({ embeddings: [{ values: [0.1, 0.2] }] });
    await new GoogleAIProviderAdapter().embed({ model: 'gemini-embedding-001', input: 'hello' });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).not.toContain(KEY);
    expect(calls[0]!.url).not.toMatch(/[?&]key=/);
    expect(calls[0]!.headers['x-goog-api-key']).toBe(KEY);
  });

  it('text generation', async () => {
    process.env['GEMINI_API_KEY'] = KEY;
    delete process.env['GOOGLE_AI_API_KEY'];
    const calls = stubFetch({
      candidates: [{ content: { parts: [{ text: 'hi' }] }, finishReason: 'STOP' }],
      usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 },
    });
    await new GoogleAIProviderAdapter()
      .generate({ model: 'gemini-3.5-flash-lite', messages: [{ role: 'user', content: 'hi' }] } as never)
      .catch(() => undefined);
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) {
      expect(c.url).not.toContain(KEY);
      expect(c.headers['x-goog-api-key']).toBe(KEY);
    }
  });
});
