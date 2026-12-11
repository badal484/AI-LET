/**
 * Which characters keep people and which lose them (docs/CHARACTER_ENGAGEMENT_DESIGN.md). Read-only.
 *
 *   npx tsx scripts/characterEngagementReport.ts           users who met a character in the last 30 days
 *   npx tsx scripts/characterEngagementReport.ts 60 --all  last 60 days, including eval/test users
 *
 * Per character:
 *   new     people whose first message to this character was in the window
 *   1st     their median number of messages in the first session (a session ends after 30 min of silence)
 *   D1      came back to this character the next day (of those who met it ≥ 2 days ago)
 *   D7      came back 7–13 days later (of those who met it ≥ 14 days ago)
 *   msg/s   median user messages per session, all sessions in the window
 *   short   sessions with only 1–2 user messages (they tried, then left)
 *   TF→     her text-first messages answered within 24 h
 * Needs DATABASE_URL.
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const p = new PrismaClient();
const days = Number(process.argv[2] ?? 30);
const includeAll = process.argv.includes('--all');
const since = new Date(Date.now() - days * 86_400_000);
const realUsers = includeAll ? '' : `AND (u.email IS NULL OR (u.email NOT LIKE 'eval_%' AND u.email NOT LIKE '%@test.local'))`;

const rows = await p.$queryRawUnsafe<
  Array<{
    slug: string;
    new_users: number;
    first_session: number | null;
    d1_base: number;
    d1: number;
    d7_base: number;
    d7: number;
    per_session: number | null;
    sessions: number;
    short: number;
    tf: number;
    tf_answered: number;
  }>
>(
  `WITH um AS (                -- user messages to each character (all time, for first-contact dates)
     SELECT c.character_id, c.user_id, m.created_at
       FROM messages m JOIN conversations c ON c.id = m.conversation_id JOIN users u ON u.id = c.user_id
      WHERE m.role = 'user' ${realUsers}),
   firsts AS (
     SELECT character_id, user_id, min(created_at) first_at FROM um GROUP BY 1, 2),
   cohort AS (SELECT * FROM firsts WHERE first_at >= $1),
   gaps AS (                   -- sessions: a new one after 30 minutes of silence
     SELECT character_id, user_id, created_at,
            CASE WHEN created_at - lag(created_at) OVER (PARTITION BY character_id, user_id ORDER BY created_at) > interval '30 minutes'
                 THEN 1 ELSE 0 END AS starts
       FROM um WHERE created_at >= $1),
   sess AS (
     SELECT character_id, user_id, created_at,
            sum(starts) OVER (PARTITION BY character_id, user_id ORDER BY created_at) AS sid
       FROM gaps),
   per_session AS (
     SELECT character_id, user_id, sid, count(*) n, min(created_at) started FROM sess GROUP BY 1, 2, 3),
   first_session AS (
     SELECT ps.character_id, ps.n FROM per_session ps JOIN cohort co USING (character_id, user_id)
      WHERE ps.started = (SELECT min(started) FROM per_session x WHERE x.character_id = ps.character_id AND x.user_id = ps.user_id)),
   returns AS (
     SELECT co.character_id, co.user_id,
            co.first_at < now() - interval '2 days' AS d1_ok,
            co.first_at < now() - interval '14 days' AS d7_ok,
            EXISTS (SELECT 1 FROM um WHERE um.character_id = co.character_id AND um.user_id = co.user_id
                     AND um.created_at::date = (co.first_at + interval '1 day')::date) AS d1,
            EXISTS (SELECT 1 FROM um WHERE um.character_id = co.character_id AND um.user_id = co.user_id
                     AND um.created_at >= co.first_at + interval '7 days' AND um.created_at < co.first_at + interval '14 days') AS d7
       FROM cohort co),
   tf AS (                     -- text-first messages and whether a user message followed within 24 h
     SELECT c.character_id,
            EXISTS (SELECT 1 FROM messages r WHERE r.conversation_id = m.conversation_id AND r.role = 'user'
                     AND r.created_at > m.created_at AND r.created_at < m.created_at + interval '24 hours') AS answered
       FROM messages m JOIN conversations c ON c.id = m.conversation_id JOIN users u ON u.id = c.user_id
      WHERE m.is_proactive AND m.role = 'assistant' AND m.created_at >= $1 AND m.created_at < now() - interval '24 hours' ${realUsers})
   SELECT ch.slug,
          (SELECT count(*) FROM cohort WHERE character_id = ch.id)::int new_users,
          (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY n) FROM first_session WHERE character_id = ch.id) first_session,
          (SELECT count(*) FILTER (WHERE d1_ok) FROM returns WHERE character_id = ch.id)::int d1_base,
          (SELECT count(*) FILTER (WHERE d1_ok AND d1) FROM returns WHERE character_id = ch.id)::int d1,
          (SELECT count(*) FILTER (WHERE d7_ok) FROM returns WHERE character_id = ch.id)::int d7_base,
          (SELECT count(*) FILTER (WHERE d7_ok AND d7) FROM returns WHERE character_id = ch.id)::int d7,
          (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY n) FROM per_session WHERE character_id = ch.id) per_session,
          (SELECT count(*) FROM per_session WHERE character_id = ch.id)::int sessions,
          (SELECT count(*) FILTER (WHERE n <= 2) FROM per_session WHERE character_id = ch.id)::int short,
          (SELECT count(*) FROM tf WHERE character_id = ch.id)::int tf,
          (SELECT count(*) FILTER (WHERE answered) FROM tf WHERE character_id = ch.id)::int tf_answered
     FROM characters ch
    WHERE ch.deleted_at IS NULL AND EXISTS (SELECT 1 FROM per_session WHERE character_id = ch.id)
    ORDER BY new_users DESC, sessions DESC`,
  since,
);

const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%`.padStart(4) : '  — ');
const num = (n: number | null) => (n === null ? ' —' : String(Math.round(n)).padStart(2));
console.log(`\nCharacter engagement — last ${days} day(s)${includeAll ? ' (all users)' : ' (real users)'}\n`);
console.log('character              new  1st    D1    D7  msg/s  sessions  short   TF→');
for (const r of rows)
  console.log(
    `${r.slug.padEnd(22)} ${String(r.new_users).padStart(4)}   ${num(r.first_session)}  ${pct(r.d1, r.d1_base)}  ${pct(r.d7, r.d7_base)}    ${num(r.per_session)}  ${String(r.sessions).padStart(8)}  ${pct(r.short, r.sessions)}  ${pct(r.tf_answered, r.tf)}`,
  );
console.log('\nSmall numbers (under ~30 new users) are noise — compare characters only once they have enough people.\n');
await p.$disconnect();
