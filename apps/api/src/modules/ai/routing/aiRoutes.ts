import type { AIProviderName } from '@ai-companion/types';

/**
 * Platform AI routing for non-chat work, in one place (previously each service hard-coded a Gemini
 * model). Mistral is preferred when configured; Gemini otherwise; the mock provider without keys.
 */
export function backgroundAIRoute(): { provider: AIProviderName; model: string } {
  if (process.env['MISTRAL_API_KEY']) {
    // A lighter model with a far larger rate allowance than the chat model (keeps chat's budget free).
    return { provider: 'mistral', model: process.env['MISTRAL_BACKGROUND_MODEL'] || 'ministral-8b-latest' };
  }
  if (process.env['GOOGLE_AI_API_KEY'] || process.env['GEMINI_API_KEY']) {
    // Profile/memory updates and summaries are never seen by the user: the cheap, fast Flash-Lite is plenty
    // (they ran on 3.6 Flash — about 2.5× the price — and only reached Lite when Flash was out of quota).
    return { provider: 'google', model: process.env['GEMINI_BACKGROUND_MODEL'] || 'gemini-3.1-flash-lite' };
  }
  if (process.env['GROQ_API_KEY']) {
    return { provider: 'groq', model: process.env['GROQ_BACKGROUND_MODEL'] || 'qwen/qwen3.8-27b' };
  }
  return { provider: 'mock', model: 'gpt-4o-mini' };
}

/**
 * The moments that get the stronger (pricier) Flash model; everything else goes to Flash-Lite. Safety,
 * lessons/health programs and emotional support by default — romance and small talk are fine on Lite.
 * GEMINI_FLASH_MOMENTS (comma list of situations) changes it without a code change.
 */
const DEFAULT_FLASH_MOMENTS = ['crisis', 'emergency', 'eating', 'boundary', 'task', 'emotional'];
export function needsStrongModel(situations: string[]): boolean {
  const list = (process.env['GEMINI_FLASH_MOMENTS'] ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const moments = list.length ? list : DEFAULT_FLASH_MOMENTS;
  return situations.some((s) => moments.includes(s));
}

const hasGoogle = () => Boolean(process.env['GOOGLE_AI_API_KEY'] || process.env['GEMINI_API_KEY']);
const hasMistral = () => Boolean(process.env['MISTRAL_API_KEY']);
const hasGroq = () => Boolean(process.env['GROQ_API_KEY']);
const hasXai = () => Boolean(process.env['XAI_API_KEY']);

type Route = { provider: AIProviderName; model: string };
const CHAT: Record<string, { has: () => boolean; route: () => Route }> = {
  google: { has: hasGoogle, route: () => ({ provider: 'google', model: process.env['DEFAULT_CHAT_MODEL'] || 'gemini-3.6-flash' }) },
  mistral: { has: hasMistral, route: () => ({ provider: 'mistral', model: process.env['MISTRAL_CHAT_MODEL'] || 'ministral-14b-latest' }) },
  groq: { has: hasGroq, route: () => ({ provider: 'groq', model: process.env['GROQ_CHAT_MODEL'] || 'qwen/qwen3.8-27b' }) },
  xai: { has: hasXai, route: () => ({ provider: 'xai', model: process.env['XAI_CHAT_MODEL'] || 'grok-4-fast-non-reasoning' }) },
};
/** Providers that can answer chat, for the admin console's switch ('' = automatic). */
export const CHAT_PROVIDERS = Object.keys(CHAT);
/** Backups in this order after the chosen one (cheap and fast first). */
const BACKUP_ORDER = ['google', 'groq', 'mistral', 'xai'];

/** True when chat goes through the platform routes (any key or a chosen provider), not the character's own. */
export function platformChatRouting(preferred?: string): boolean {
  return Boolean(preferred || process.env['CHAT_PROVIDER'] || hasMistral() || hasGroq() || hasXai());
}

/**
 * Providers for a character's voice, best first; the next one is used when the first is busy or out of quota.
 * Who goes first: `preferred` (the admin console's "Chat AI provider"), else CHAT_PROVIDER, else Google or
 * Mistral. A chosen provider without its key is skipped, so a wrong switch never stops chat.
 */
export function chatAIRoutes(preferred?: string): Route[] {
  const first = [preferred, process.env['CHAT_PROVIDER']].find((p) => p && CHAT[p]?.has()) ??
    (hasGoogle() ? 'google' : hasMistral() ? 'mistral' : hasGroq() ? 'groq' : hasXai() ? 'xai' : undefined);
  const order = first ? [first, ...BACKUP_ORDER.filter((p) => p !== first)] : BACKUP_ORDER;
  return order.filter((p) => CHAT[p]!.has()).map((p) => CHAT[p]!.route());
}

/** Character-voiced generation outside the live chat (e.g. proactive check-ins). */
export function characterVoiceAIRoute(): { provider: AIProviderName; model: string } {
  return chatAIRoutes()[0] ?? backgroundAIRoute();
}
