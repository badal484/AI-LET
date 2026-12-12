import { GroqProviderAdapter } from './GroqProviderAdapter.js';

/**
 * xAI Grok — the same OpenAI-compatible chat API as Groq, at api.x.ai. Key: XAI_API_KEY. Model: XAI_CHAT_MODEL
 * (check the names in the xAI console; the list below is tried in order when one is busy or retired).
 * Without a key it answers from the mock, like the other adapters.
 */
export class XaiProviderAdapter extends GroqProviderAdapter {
  constructor() {
    super({
      name: 'xai',
      label: 'xAI Grok',
      apiUrl: 'https://api.x.ai/v1/chat/completions',
      keyEnv: 'XAI_API_KEY',
      modelEnv: 'XAI_CHAT_MODEL',
      ownsModel: (m) => m.startsWith('grok'),
      models: ['grok-4-fast-non-reasoning', 'grok-4-fast-reasoning', 'grok-3-mini'],
    });
  }
}
