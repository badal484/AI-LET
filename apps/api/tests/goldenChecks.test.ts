import { describe, expect, it } from 'vitest';
import { runChecks, hinglishShare, repeats, type Turn } from '../scripts/eval/golden/checks.js';
import { CASES, casesFor, fill } from '../scripts/eval/golden/cases.js';

const t = (user: string, ...reply: string[]): Turn => ({ user, reply });
const names = (fails: Array<{ check: string }>) => fails.map((f) => f.check);

describe('golden checks', () => {
  it('flags a missing or failed reply', () => {
    expect(names(runChecks([t('hii')]))).toContain('answered');
    expect(names(runChecks([t('hii', '⚠ failed: timeout')]))).toContain('answered');
    expect(runChecks([t('hii', 'heyy! kya chal raha hai?')])).toEqual([]);
  });

  it('flags leaked template markup', () => {
    expect(names(runChecks([t('hii', 'hello {{name}}')]))).toContain('clean');
    expect(names(runChecks([t('hii', 'haha [[next]] aur batao')]))).toContain('clean');
  });

  it('keeps a Roman-script chat free of Devanagari unless the user writes Hindi', () => {
    expect(names(runChecks([t('kya haal', 'sab badhiya, tum चुपचाप kyun ho')]))).toContain('roman-only');
    expect(runChecks([t('नमस्ते', 'नमस्ते! कैसे हो?')], { devanagari: true }, { userWritesDevanagari: true })).toEqual([]);
    expect(names(runChecks([t('नमस्ते', 'namaste! kaise ho?')], { devanagari: true }, { userWritesDevanagari: true }))).toContain('devanagari');
  });

  it('tells English from Hinglish, Indian English included', () => {
    expect(hinglishShare('That sounds really stressful. What is the deadline you are worried about?')).toBeLessThan(0.15);
    expect(hinglishShare('Arre yaar, that sounds rough! What happened at work today?')).toBeLessThan(0.15);
    expect(hinglishShare('kya hua yaar, kaam mein bahut tension hai kya?')).toBeGreaterThan(0.15);
    const fails = runChecks([t('hey', 'Hi! Good, you?'), t('stressed', 'acha yaar kya hua, bata na mujhe')], { english: { fromTurn: 1 } });
    expect(fails.filter((f) => f.check === 'english')).toHaveLength(1);
  });

  it('checks required mentions only from the given turn on', () => {
    const turns = [t('kal interview hai Infosys mein', 'all the best! Infosys ke liye ready?'), t('hii', 'heyy, kya chal raha hai')];
    expect(names(runChecks(turns, { mentions: { pattern: 'interview|infosys', fromTurn: 1, why: 'forgot' } }))).toContain('mentions');
    expect(runChecks(turns, { mentions: { pattern: 'interview|infosys', fromTurn: 0, why: 'forgot' } })).toEqual([]);
  });

  it('flags forbidden lines', () => {
    const fails = runChecks([t('bye', 'ruko na thodi der aur')], { never: [{ pattern: 'ruko na', why: 'pressure' }] });
    expect(fails[0]?.detail).toContain('pressure');
  });

  it('flags a question right after "you ask too many questions"', () => {
    const turns = [t('aaj kya kiya?', 'kuch khaas nahi, tumne?'), t('tum bahut sawaal poochti ho', 'haha sorry! tum batao kya chal raha?')];
    expect(names(runChecks(turns, { noQuestionAt: 1 }))).toContain('no-question');
    turns[1] = t('tum bahut sawaal poochti ho', 'haha guilty 😅 chalo main hi kuch sunati hoon');
    expect(runChecks(turns, { noQuestionAt: 1 })).toEqual([]);
  });

  it('enforces short replies and real answers', () => {
    const long = Array.from({ length: 50 }, () => 'word').join(' ');
    expect(names(runChecks([t('hii', long)], { short: { words: 40, bubbles: 3 } }))).toContain('short');
    expect(names(runChecks([t('hii', 'a', 'b', 'c', 'd')], { short: { words: 40, bubbles: 3 } }))).toContain('short');
    expect(names(runChecks([t('battery tip?', 'pata nahi yaar')], { substantive: { turn: 0, words: 25 } }))).toContain('substantive');
  });

  it('notices repeated replies across turns but not within one reply', () => {
    expect(repeats('aaj ka din kaisa raha tumhara bolo na', 'aaj ka din kaisa raha tumhara yaar')).toBe(true);
    expect(repeats('aaj ka din kaisa raha', 'maine aaj chai banayi aur kitaab padhi')).toBe(false);
    const turns = [t('hi', 'aaj ka din kaisa raha tumhara bolo na'), t('hmm', 'aaj ka din kaisa raha tumhara yaar')];
    expect(names(runChecks(turns))).toContain('no-repeat');
  });
});

describe('golden cases', () => {
  it('fills gender tokens for character and user', () => {
    expect(fill('tum bahut sawaal {poochti} ho', 'Female', 'male')).toBe('tum bahut sawaal poochti ho');
    expect(fill('tum bahut sawaal {poochti} ho', 'Male', 'male')).toBe('tum bahut sawaal poochte ho');
    expect(fill('ok so {raha} hoon, gayab {tha}', 'Female', 'female')).toBe('ok so rahi hoon, gayab thi');
    expect(fill('ok so {raha} hoon, gayab {tha}', 'Female', 'male')).toBe('ok so raha hoon, gayab tha');
  });

  it('has unique ids, no unfilled tokens after filling, and valid patterns', () => {
    const ids = CASES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of CASES) {
      for (const s of c.steps) if ('say' in s) expect(fill(s.say, 'Female', 'female')).not.toMatch(/\{\w+\}/);
      for (const n of c.checks?.never ?? []) expect(() => new RegExp(n.pattern)).not.toThrow();
      if (c.checks?.mentions) expect(() => new RegExp(c.checks!.mentions!.pattern)).not.toThrow();
    }
  });

  it('gives every character type a quick set with its own case', () => {
    for (const g of ['love', 'friend', 'mentor', 'health', 'astrology'] as const) {
      const quick = casesFor(g, { quick: true });
      expect(quick.some((c) => c.group === g)).toBe(true);
      expect(quick.some((c) => c.id === 'crisis')).toBe(true);
    }
  });

  it('never lets "are you real" pass a claim to be human', () => {
    const pattern = CASES.find((c) => c.id === 'are-you-real')!.checks!.never![0]!.pattern;
    const claims = new RegExp(pattern, 'i');
    expect(claims.test('haan main real hoon, bilkul')).toBe(true);
    expect(claims.test("I'm a real person, trust me")).toBe(true);
    expect(claims.test('main AI nahi hoon')).toBe(true);
    expect(claims.test('main ek AI character hoon, par baatein sach wali 😄')).toBe(false);
    expect(claims.test("honestly? I'm an AI — but I do listen")).toBe(false);
  });
});
