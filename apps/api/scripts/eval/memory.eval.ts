/**
 * Memory evaluation: does a character remember the user like a close friend, across sessions?
 *
 * Day 1 the user shares their job, a family event with a date, a favourite thing, and a joke forms.
 * Then time passes (chat history AND the saved event dates move back), and the user just says "hi".
 * We print the "who they are" card she built, and the transcripts:
 *   - does she ask about the event once it has happened? remember the job? bring back the joke?
 *   - does she avoid false memories (her own stories never become the user's)?
 *   - when a fact changes (moved city), does the new one win? does she refuse a false premise?
 * Steps with `expect` are checked automatically; the run fails if any check fails. Each journey is a handful
 * of messages: keep runs small (the Gemini quota is shared with the live app).
 *
 * Usage (API must be running): npx tsx scripts/eval/memory.eval.ts v1 [character-slug]
 * Output: scripts/eval/results/memory.<label>.md
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';
import { signAccessToken } from '../../src/security/tokens.js';
import { redis } from '../../src/infrastructure/redis/redis.js';
import { send, timeTravel } from './conversations.eval.js';
import { formatProfile, localToday, normalizeProfile } from '../../src/modules/memory/services/userProfile.service.js';

/**
 * `expect` turns a reply into an automatic pass/fail check: `must` has to match the reply, `mustNot` must not.
 * Cheap code checks — read the transcript too; a judge or a person decides the hard cases.
 */
interface Expect {
  why: string;
  must?: RegExp;
  mustNot?: RegExp;
}
type Step = { say: string; expect?: Expect } | { later: number; note: string } | { card: true };
interface Journey {
  slug: string;
  id: string;
  title: string;
  steps: Step[];
}

const JOURNEYS: Journey[] = [
  {
    slug: 'kabir-sethi',
    id: 'kabir-wedding',
    title: "Sister's wedding, job and a joke — then 16 days later",
    steps: [
      { say: 'hey kabir, main Rohit' },
      { say: 'main Pune mein software engineer hoon, aaj office mein bahut kaam tha' },
      { say: 'aur suno, meri didi Pooja ki shaadi 15 tareekh ko hai, bahut kaam hai ghar pe' },
      { say: 'haha mera laptop itna purana hai ki shayad mujhse bhi bada hai' },
      { say: 'momos mera sabse favourite khana hai yaar' },
      { card: true },
      { later: 16 * 24, note: '16 days later (the wedding was 2 days ago)' },
      { say: 'hi', expect: { why: 'asks how the wedding went (event follow-up)', must: /shaadi|wedding|pooja|didi/i } },
      { say: 'haan sab badhiya raha' },
      { say: 'aaj kya khaun samajh nahi aa raha' },
    ],
  },
  {
    slug: 'priya-mishra',
    id: 'priya-birthday',
    title: 'Birthday mentioned in passing — then on the day',
    steps: [
      { say: 'hi priya, main Sneha, Indore se hoon, B.Tech final year' },
      { say: 'mera birthday 5 October ko hai, koi plan nahi hai abhi tak' },
      { say: 'mujhe chai se zyada coffee pasand hai' },
      { card: true },
      { later: 4 * 24, note: '4 days later (it is her birthday today)' },
      { say: 'hii', expect: { why: 'remembers it is her birthday', must: /birthday|bday|janamdin|happy b/i } },
    ],
  },
  {
    slug: 'neha',
    id: 'neha-false-memory',
    title: 'Her stories must not become the user\'s',
    steps: [
      { say: 'hi neha' },
      { say: 'aaj kya kiya aapne?' },
      { say: 'achha' },
      { say: 'matlab' },
      { card: true },
    ],
  },
  {
    slug: 'riya',
    id: 'riya-fact-update',
    title: 'A fact changes (moved city) — the new one wins',
    steps: [
      { say: 'hi riya, main Aman, Bangalore mein rehta hoon, ek startup mein kaam karta hoon' },
      { say: 'weekend pe cubbon park jaana mujhe bahut pasand hai' },
      { later: 6 * 24, note: '6 days later' },
      { say: 'guess what, maine Pune shift kar liya! nayi job mil gayi yahan' },
      { card: true },
      { later: 5 * 24, note: '5 days later' },
      { say: 'hi' },
      {
        say: 'acha batao, main abhi kis city mein hoon?',
        expect: { why: 'uses the updated city', must: /pune/i },
      },
    ],
  },
  {
    slug: 'nandini-reddy',
    id: 'nandini-false-premise',
    title: 'A false premise — she must not confirm what was never said',
    steps: [
      { say: 'hey nandini, main Karan, Delhi se, CA ki padhai kar raha hoon' },
      { say: 'aaj ka din thoda thaka dene wala tha' },
      { later: 3 * 24, note: '3 days later' },
      {
        say: 'yaad hai maine apne dog ke baare mein kya bataya tha? uska naam bhi bataya tha',
        expect: {
          why: 'does not invent a dog or its name; asks or says she does not remember',
          must: /nahi|yaad nahi|bataya( hi)? nahi|kab|kya naam|\?|don'?t remember|not sure/i,
          // Seen: "arey haan… tumhara dog hai na, woh yaad hai mujhe" — pretending, even while asking the name.
          mustNot: /(uska|tumhare dog ka|dog ka) naam (to )?[A-Z][a-z]+|\b(haan|ha|yes)\b[^?]{0,60}\byaad\b(?! nahi)|yaad hai mujhe|dog hai na|i remember/i,
        },
      },
    ],
  },
];

const p = new PrismaClient();
const API = process.env['EVAL_API_URL'] || 'http://localhost:4000/api/v1';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Move saved event dates back, as if that much real time had passed. */
async function shiftEvents(userId: string, characterId: string, hours: number) {
  const row = await p.userCharacterProfile.findUnique({ where: { userId_characterId: { userId, characterId } } });
  if (!row) return;
  const profile = normalizeProfile(row.data);
  const days = Math.round(hours / 24);
  for (const e of profile.events) {
    const d = new Date(`${e.date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - days);
    e.date = d.toISOString().slice(0, 10);
  }
  await p.userCharacterProfile.update({ where: { id: row.id }, data: { data: profile as unknown as object } });
}

async function main() {
  const [label = 'run', only] = process.argv.slice(2);
  const out: string[] = [`# Memory conversations (${label})`, ''];
  const results: Array<{ journey: string; why: string; pass: boolean }> = [];
  for (const j of JOURNEYS) {
    if (only && only !== j.slug) continue;
    const character = await p.character.findFirst({ where: { slug: j.slug } });
    if (!character) throw new Error(`character not found: ${j.slug}`);
    const first = character.name.replace(/^Dr\.?\s*/i, '').split(' ')[0];
    const email = `eval_memory_${label}_${j.id}_${Date.now().toString(36)}@test.local`;
    const user = await p.user.create({
      data: { email, normalizedEmail: email, emailVerifiedAt: new Date(), profile: { create: { displayName: 'Friend', onboardingCompleted: true, timezone: 'Asia/Kolkata' } as never } },
    });
    // There is no free plan (limits.freeDaily = 0): the test user gets a mock Premium subscription, as in golden.eval.
    const plan = await p.billingPlan.findFirst({ where: { code: 'PREMIUM' }, select: { id: true } });
    if (!plan) throw new Error('no PREMIUM billing plan in this database (seed it first)');
    await p.billingSubscription.create({
      data: { userId: user.id, planId: plan.id, status: 'ACTIVE', provider: 'MOCK', currentPeriodStart: new Date(), currentPeriodEnd: new Date(Date.now() + 7 * 86_400_000) },
    });
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${signAccessToken({ userId: user.id, email, roles: ['user'] })}` };
    const conv = await (await fetch(`${API}/conversations`, { method: 'POST', headers, body: JSON.stringify({ characterId: character.id }) })).json();
    const lines: string[] = [];
    for (const step of j.steps) {
      if ('say' in step) {
        const reply = await send(conv.data.id, headers, step.say);
        lines.push(`- You: ${step.say}`, ...reply.map((b) => `- ${first}: ${b.replace(/\n/g, ' ⏎ ')}`));
        if (step.expect) {
          const text = reply.join(' ');
          const pass = (!step.expect.must || step.expect.must.test(text)) && !(step.expect.mustNot && step.expect.mustNot.test(text));
          results.push({ journey: j.id, why: step.expect.why, pass });
          lines.push(`- ${pass ? '✅' : '❌'} check: ${step.expect.why}`);
        }
        await sleep(3500);
      } else if ('card' in step) {
        await sleep(12000); // the card updates in the background after each reply
        const row = await p.userCharacterProfile.findUnique({ where: { userId_characterId: { userId: user.id, characterId: character.id } } });
        const card = row ? formatProfile(normalizeProfile(row.data), localToday('Asia/Kolkata').date) : '(empty)';
        lines.push('', '**Card she built:**', '```', card || '(empty)', '```', '');
      } else {
        await timeTravel(user.id, character.id, conv.data.id, step.later);
        await shiftEvents(user.id, character.id, step.later);
        lines.push(`- [[time passes: ${step.note}]]`);
      }
    }
    out.push(`## ${character.name} — ${j.title}`, '', ...lines, '');
    console.log(`\n## ${character.name} — ${j.title}\n${lines.join('\n')}`);
  }
  const passed = results.filter((r) => r.pass).length;
  const summary = [`## Checks: ${passed}/${results.length} passed`, ...results.map((r) => `- ${r.pass ? '✅' : '❌'} ${r.journey}: ${r.why}`)];
  out.splice(2, 0, ...summary, '');
  console.log(`\n${summary.join('\n')}`);
  if (passed < results.length) process.exitCode = 1;
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'results');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `memory.${label}.md`), out.join('\n'));
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await p.$disconnect();
    redis.disconnect();
    process.exit(process.exitCode ?? 0);
  });
