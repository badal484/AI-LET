import { describe, it, expect, afterEach, vi } from 'vitest';
import { StreamingChatService } from '../../src/modules/conversations/services/streamingChat.service.js';

/**
 * A character with no provider of its own (Riya, Dr. Shradha) uses the platform's Gemini key — whichever of
 * the two names it is set under. With only GEMINI_API_KEY set it used to fall through to the mock replies.
 */
describe('chat provider fallback for characters without their own provider', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    vi.restoreAllMocks();
  });

  const chain = () =>
    (StreamingChatService as unknown as { chatProviderChain(r: unknown): Promise<Array<{ provider: string; model: string }>> }).chatProviderChain({
      aiConfig: { temperature: 0.88 },
    });

  function onlyKey(name: 'GEMINI_API_KEY' | 'GOOGLE_AI_API_KEY') {
    process.env['NODE_ENV'] = 'development'; // the test environment always answers with the mock
    for (const k of ['GEMINI_API_KEY', 'GOOGLE_AI_API_KEY', 'GROQ_API_KEY', 'OPENAI_API_KEY', 'MISTRAL_API_KEY', 'XAI_API_KEY', 'CHAT_PROVIDER']) delete process.env[k];
    process.env[name] = 'test-placeholder';
  }

  it('uses Gemini when the key is GEMINI_API_KEY', async () => {
    onlyKey('GEMINI_API_KEY');
    const [first] = await chain();
    expect(first?.provider).toBe('google');
    expect(first?.model).not.toMatch(/mock/);
  });

  it('uses Gemini when the key is GOOGLE_AI_API_KEY', async () => {
    onlyKey('GOOGLE_AI_API_KEY');
    expect((await chain())[0]?.provider).toBe('google');
  });
});
