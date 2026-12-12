import { afterEach, describe, expect, it } from 'vitest';
import { chatAIRoutes, CHAT_PROVIDERS } from '../src/modules/ai/routing/aiRoutes.js';
import { AIGateway } from '../src/modules/ai/gateway/AIGateway.js';
import { setSetting } from '../src/modules/console/appSettings.js';

const KEYS = ['GOOGLE_AI_API_KEY', 'GEMINI_API_KEY', 'MISTRAL_API_KEY', 'GROQ_API_KEY', 'XAI_API_KEY', 'CHAT_PROVIDER'];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
const set = (env: Record<string, string>) => {
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, env);
};
afterEach(() => {
  for (const k of KEYS) saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k]);
});

describe('switching the chat AI (Grok, Groq, Gemini, Mistral)', () => {
  const all = { GOOGLE_AI_API_KEY: 'g', GROQ_API_KEY: 'q', XAI_API_KEY: 'x', MISTRAL_API_KEY: 'm' };

  it('Grok is a registered provider that can answer chat', () => {
    expect(CHAT_PROVIDERS).toContain('xai');
    expect(AIGateway.getInstance().getAdapter('xai').providerName).toBe('xai');
  });

  it('the admin choice goes first and the others stay as backups', () => {
    set(all);
    expect(chatAIRoutes('xai').map((r) => r.provider)).toEqual(['xai', 'google', 'groq', 'mistral']);
    expect(chatAIRoutes('xai')[0]!.model).toMatch(/^grok/);
    expect(chatAIRoutes('groq')[0]!.provider).toBe('groq');
  });

  it('with no admin choice, CHAT_PROVIDER decides; with neither, Gemini', () => {
    set({ ...all, CHAT_PROVIDER: 'xai' });
    expect(chatAIRoutes('')[0]!.provider).toBe('xai');
    set(all);
    expect(chatAIRoutes('')[0]!.provider).toBe('google');
  });

  it('a chosen provider without its key is skipped, so chat never stops', () => {
    set({ GOOGLE_AI_API_KEY: 'g' });
    expect(chatAIRoutes('xai').map((r) => r.provider)).toEqual(['google']);
  });

  it('the admin console refuses an unknown provider', async () => {
    await expect(setSetting('admin-test', 'ai.chatProvider', 'chatgpt')).rejects.toThrow(/Use one of/);
  });
});
