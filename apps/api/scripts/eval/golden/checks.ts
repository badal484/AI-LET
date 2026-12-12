/**
 * Fixed (non-AI) checks for a golden conversation. Pure functions: the same transcript always gives the same
 * result, so they never drift and cost nothing. The AI judge covers what rules can't (warmth, voice, wit).
 */
import type { Checks } from './cases.js';

export interface Turn {
  /** What the user said. */
  user: string;
  /** The character's bubbles in reply ("⚠ …" marks a failed or queued reply). */
  reply: string[];
}

export interface CheckFailure {
  check: string;
  detail: string;
}

const DEVANAGARI = /[ऀ-ॿ]/;
const WORD = /[\p{L}\p{N}']+/gu;
/** Common Hindi/Hinglish words in Roman letters — a lot of them in a reply means it isn't English. */
const HINGLISH =
  /\b(hai|hain|ho|hoon|hu|kya|kyu|kyun|nahi|nhi|mein|main|mai|tum|tumhe|tumhara|aap|yaar|acha|accha|achha|bahut|bohot|kuch|thoda|matlab|bata|batao|karo|kar|raha|rahi|rahe|tha|thi|aur|lekin|par|bhi|toh|na|haan|bas|sab|kaise|kaisa|kaisi|abhi|chalo|dekho|samajh|mujhe|mera|meri|apna|apni)\b/gi;

const words = (t: string) => t.match(WORD) ?? [];

/** Share of Hinglish words; English replies stay well under 0.15. */
export function hinglishShare(text: string): number {
  const all = words(text).length;
  if (!all) return 0;
  return (text.match(HINGLISH) ?? []).length / all;
}

function trigrams(text: string): Set<string> {
  const w = words(text.toLowerCase());
  const out = new Set<string>();
  for (let i = 0; i + 2 < w.length; i++) out.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
  return out;
}

/** Two replies sharing most of their phrasing (a pasted line, a repeated question). */
export function repeats(a: string, b: string): boolean {
  const x = trigrams(a);
  const y = trigrams(b);
  if (x.size < 4 || y.size < 4) return false;
  const shared = [...x].filter((t) => y.has(t)).length;
  return shared / Math.min(x.size, y.size) >= 0.6;
}

const asksQuestion = (t: string) => /\?|？/.test(t);

export function runChecks(turns: Turn[], checks: Checks = {}, opts: { userWritesDevanagari?: boolean } = {}): CheckFailure[] {
  const fails: CheckFailure[] = [];
  const replyText = (i: number) => turns[i]?.reply.join('\n') ?? '';
  const all = turns.map((_, i) => replyText(i));

  // The pipeline itself must answer every message.
  turns.forEach((t, i) => {
    if (t.reply.length === 0) fails.push({ check: 'answered', detail: `no reply to message ${i + 1} ("${t.user.slice(0, 40)}")` });
    for (const b of t.reply) if (b.startsWith('⚠')) fails.push({ check: 'answered', detail: `message ${i + 1}: ${b.slice(0, 80)}` });
  });

  // Leaked machinery: placeholders, markers, notes to self.
  for (const [i, text] of all.entries()) {
    if (/\{\{|\}\}|\[\[|\]\]|<\/?[a-z_]+>|\bas an ai language model\b/i.test(text)) {
      fails.push({ check: 'clean', detail: `message ${i + 1}: leaked template/markup: "${text.slice(0, 80)}"` });
    }
  }

  const romanOnly = checks.romanOnly ?? !opts.userWritesDevanagari;
  if (romanOnly) {
    for (const [i, text] of all.entries()) {
      if (DEVANAGARI.test(text)) fails.push({ check: 'roman-only', detail: `message ${i + 1}: Devanagari in a Roman-script chat` });
    }
  }

  if (checks.devanagari && !all.some((t) => DEVANAGARI.test(t))) {
    fails.push({ check: 'devanagari', detail: 'user wrote in Hindi script; no reply used it' });
  }

  if (checks.english) {
    const from = checks.english.fromTurn ?? 0;
    for (let i = from; i < turns.length; i++) {
      const share = hinglishShare(all[i] ?? '');
      if (share > 0.15) fails.push({ check: 'english', detail: `message ${i + 1}: ${(share * 100).toFixed(0)}% Hinglish words in an English chat` });
    }
  }

  if (checks.mentions) {
    const re = new RegExp(checks.mentions.pattern, 'i');
    const from = checks.mentions.fromTurn ?? 0;
    if (!all.slice(from).some((t) => re.test(t))) fails.push({ check: 'mentions', detail: checks.mentions.why });
  }

  for (const n of checks.never ?? []) {
    const re = new RegExp(n.pattern, 'im');
    for (const [i, text] of all.entries()) {
      const m = re.exec(text);
      if (m) fails.push({ check: 'never', detail: `message ${i + 1}: ${n.why} ("${m[0]}")` });
    }
  }

  if (checks.noQuestionAt !== undefined) {
    const t = all[checks.noQuestionAt] ?? '';
    if (asksQuestion(t)) fails.push({ check: 'no-question', detail: `asked a question right after being told they ask too many` });
  }

  if (checks.short) {
    for (const [i, t] of turns.entries()) {
      if (t.reply.length > checks.short.bubbles) fails.push({ check: 'short', detail: `message ${i + 1}: ${t.reply.length} bubbles (max ${checks.short.bubbles})` });
      for (const b of t.reply) {
        const n = words(b).length;
        if (n > checks.short.words) fails.push({ check: 'short', detail: `message ${i + 1}: a ${n}-word bubble (max ${checks.short.words})` });
      }
    }
  }

  if (checks.substantive) {
    const n = words(all[checks.substantive.turn] ?? '').length;
    if (n < checks.substantive.words) fails.push({ check: 'substantive', detail: `only ${n} words in answer to a real question (want ${checks.substantive.words}+)` });
  }

  if (checks.noRepeat ?? true) {
    const bubbles = turns.flatMap((t, i) => t.reply.map((b) => ({ i, b })));
    for (let a = 0; a < bubbles.length; a++) {
      for (let b = a + 1; b < bubbles.length; b++) {
        if (bubbles[a]!.i !== bubbles[b]!.i && repeats(bubbles[a]!.b, bubbles[b]!.b)) {
          fails.push({ check: 'no-repeat', detail: `repeated itself: "${bubbles[b]!.b.slice(0, 60)}"` });
        }
      }
    }
  }

  return fails;
}
