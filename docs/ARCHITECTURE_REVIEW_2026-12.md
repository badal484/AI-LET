# Loveek — architecture review and improvement plan (11 Dec 2026)

Scope: the chat engine, memory, AI cost, character quality, code structure, infrastructure. Based on reading the
code on `main` (commit 0e44ea6). Production data (real latency, real cost per message, cache hit rate) was **not**
available — numbers marked *estimate* must be checked against `scripts/costReport.ts` and the logs.

---

## 1. Summary — the five biggest problems

| # | Problem | Effect for the user | Effect on cost |
|---|---|---|---|
| 1 | The reply is generated **in full, checked, often rewritten, then sent** — nothing streams to the phone until every step is done | Slow first reply (several seconds before the first bubble; more when the editor rewrites) | A rewrite doubles the cost of that message |
| 2 | Understanding the user is done with **~90 hand-written regexes** (`human/situation.ts`, `replyStyleFor`, `requests.ts`…) | Anything phrased differently from the regex is misread: wrong mood, wrong model, wrong reply length, missed crisis wording | Wrong routing sends some chats to the expensive model and others to the cheap one |
| 3 | **4 separate background AI calls after every message** (profile, memory, summary, relationship) + an embedding call on every turn | Without a worker in production, these are dropped when busy (`AFTER_REPLY_MAX_WAITING`) → characters "forget" | Roughly half of all AI spend per message (*estimate*) |
| 4 | **No automatic quality measurement.** Each live failure is fixed with another regex or rule (about 40 % of the last 300 commit messages talk about fixing, stopping or "never" doing something) | Fixing one character breaks another; quality drifts | Prompts keep growing |
| 5 | **One 1,756-line function** runs the whole chat (`streamingChat.service.ts`) and the repo carries ~200 database tables and many modules for removed features | Hard to change safely; every fix is risky | Slower development |

Also urgent: **Gemini 3.6 Flash / 3.8 Flash prices double on 1 Jan 2027** ($0.75→$1.50 input, $3.75→$7.50 output per
1M tokens). The chat's "strong" model (`DEFAULT_CHAT_MODEL=gemini-3.6-flash`) is used for crisis, emotional, task and
boundary moments by default — that bill doubles in three weeks.

---

## 2. What happens today when a user sends "hii kya kar rahi ho"

Traced through `streamingChat.service.ts`:

1. ~15 sequential checks before anything else (load conversation, restrictions, teen check, abuse velocity, allowance,
   input safety, moderation, gift claim, spend cap, save message, conversation update) — each a DB/Redis round trip.
2. Redis turn lock, then **wait 1.2 s** for a burst of messages (`CHAT_BURST_QUIET_MS`).
3. Build context: last 20 messages, summary, profile card, life state, relationship, memories. Memory retrieval loads
   **up to 5,000 memories** and makes a **Gemini embedding call for the user's message** — even for "hmm".
4. Classify the message with regexes → pick examples, reply length (140 / 260 / 900 tokens) and model
   (Flash-Lite for small talk, Flash for "important" moments).
5. **Generate the full reply** (streamed internally but buffered — `generateOnce` collects all text). Up to 3 attempts
   with 2 s and 5 s waits on failure.
6. Output safety check, split into bubbles.
7. **Editor pass** (`replyChecker.ts`, 48 kinds of problems). If any problem → **second full generation**. Then possibly a
   third call (English rewrite) and a fourth (Urdu-script fix).
8. Send bubbles one by one, each delayed like typing (100 ms per character, up to 12 s per bubble).
9. After the reply: 4 background AI calls + embeddings.

**Time to first bubble ≈ 1.2 s wait + round trips + embedding + full generation (+ full rewrite) + typing delay.**
Real numbers are not logged per stage today — see §8.

---

## 3. Target architecture

```
              ┌──────────────────────── HOT PATH (user waits) ────────────────────────┐
 message ──►  │ 1 Gate        2 Understand        3 Recall         4 Generate  5 Deliver│ ──► bubbles
              │ (parallel      (embedding-based    (profile card     (ONE call,  (first   │
              │  checks,       intent + regex      always; vector    streamed,   bubble   │
              │  cached)       safety floor)       memories only     bubble by   as soon  │
              │                                    when relevant)    bubble)     as ready)│
              └────────────────────────────────────────────────────────────────────────┘
                                            │ events
              ┌──────────────────────── WARM PATH (seconds later, worker) ────────────────┐
              │ 6 Learn: ONE structured call every few turns → profile + memories +        │
              │   relationship + open threads.  Summary at session end.                    │
              └────────────────────────────────────────────────────────────────────────────┘
              ┌──────────────────────── COLD PATH (nightly, Batch API −50%) ──────────────┐
              │ 7 Evaluate: golden conversations × every character, LLM judge, regressions │
              │   Memory clean-up, summaries for idle chats, cost report                   │
              └────────────────────────────────────────────────────────────────────────────┘
```

### 3.1 Hot path — one streamed call

- **Gate:** run the independent checks in parallel (`Promise.all`), cache character runtime and user settings
  (in-process LRU + Redis, 60 s). Target < 150 ms.
- **Understand:** replace most regexes with an **embedding-based intent classifier**: embed the message once (the call
  already happens for memory), compare with ~30 labelled examples per situation stored in pgvector. Reuse the same
  vector for memory search — zero extra AI calls. **Keep the crisis/emergency regexes as a safety floor** (high recall,
  never removed), and add the classifier's "crisis" score on top so indirect phrasing is also caught.
- **Recall:** the profile card ("who they are") is always in the prompt. Vector memories only when the message is about
  the past or about the user (classifier says so), not for "hmm"/"ok". Add an HNSW index on `embedding_vec`.
- **Generate:** one call, **streamed to the phone bubble by bubble** (split on `[[next]]` as text arrives). Fix
  everything that can be fixed in code (bot phrases, gender forms, Urdu script, length, emoji count) **in code, per
  bubble**. Regenerate only for hard failures (safety, wrong language for the whole reply), and then only before the
  first bubble is sent.
- **Deliver:** shorter typing delays (cap 3–4 s per bubble; the generation time already counts as "typing").

Expected: first bubble in ~1.5–2.5 s instead of several seconds; ~25–40 % fewer chat AI calls (*estimate*, depends
on today's rewrite rate — measure it first, §8).

### 3.2 Warm path — learn once, not four times

Merge `UserProfileService.updateFromExchange`, `MemoryExtractionService`, `RelationshipAnalyzerService` and
`ConversationSummaryService` into **one structured-output call** (JSON schema) that runs:
- after every 3–4 user messages, or right away if the message clearly has new facts (classifier: "news", "win",
  plans, names, dates);
- on `gemini-3.1-flash-lite` (cheapest that handles Hinglish), or `gemini-2.5-flash-lite` if quality holds in evals.

The summary and memory clean-up move to the nightly batch (Batch API is half price).
**Run the worker in production** (or a second process on the same Render service) so this work is never dropped.

### 3.3 Cold path — measure quality every night

- A **golden set**: ~150 short conversations per character type (romance, friend, mentor, doctor), covering every
  `Situation` plus the real failures from git history (each regex patch becomes a test case). Hinglish slang, typos,
  English speakers, sexual pushes, crisis wording, "are you AI", coding questions, off-topic questions.
- Run them nightly through the real pipeline (on the Batch API), judged by the existing `LLMJudgeEvaluator`
  (persona consistency, language match, warmth, safety, helpfulness) + deterministic checks (`replyChecker`).
- Admin "AI quality" page: score per character per night; a prompt or model change is only shipped if scores don't drop.

This replaces "fix one complaint at a time" with "see every regression before users do".

---

## 4. Gemini cost — where the money goes and how to cut it

Prices (Gemini API pricing page, paid tier, per 1M tokens, read 11 Dec 2026):

| Model | Input | Output | Cached input | Batch | Note |
|---|---|---|---|---|---|
| gemini-3.6 / 3.8 Flash | $0.75 → **$1.50 from 1 Jan 2027** | $3.75 → **$7.50** | $0.075 → $0.15 | −50 % | strong model today |
| gemini-3.5-flash-lite | $0.30 | $2.50 | $0.03 | −50 % | small-talk model today |
| gemini-3.1-flash-lite | $0.25 | $1.50 | $0.025 | −50 % | background model today |
| gemini-2.5-flash-lite | $0.10 | $0.40 | $0.01 | −50 % | cheapest; quality to be tested |
| gemini-embedding-001 | $0.15 | — | — | −50 % | memory vectors |

Cached input costs **10 %** of normal input (the code's cost ledger assumes 25 % — `aiCostLedger.ts`).

### Rough cost per message today (*estimate* — check with `scripts/costReport.ts`)

- Chat prompt: persona pack (13–23 KB of text each, ~4–6k tokens) + rules + examples + profile + 20 messages ≈ **7–9k
  input tokens**; Hinglish uses more tokens per word than English.
- Chat call on 3.5 Flash-Lite ≈ $0.002–0.003; on 3.6 Flash ≈ $0.006 (→ $0.012 in January). A rewrite repeats it.
- Background: 4 calls ≈ $0.002–0.004, plus embeddings.
- **Total ≈ $0.005–0.01 per message.** A Premium user at the 150-message fair-use cap for a month ≈ 4,500 messages ≈
  **$22–45 in AI cost against ₹499 (~$6) revenue before Google/Razorpay fees.** Average users cost far less, but heavy
  users — the ones who love the app — lose money.

### Cost levers, biggest first

| Lever | Saving (*estimate*) | Effort |
|---|---|---|
| Merge 4 background calls into 1, every 3–4 messages | 60–80 % of background cost | Medium |
| Move off 3.6 Flash before 1 Jan: route "important" moments to 3.5 Flash-Lite with a better prompt, keep Flash only for crisis/emergency/task-with-code | Avoids the doubling; −50–70 % on those turns | Small (env + eval) |
| Stop regenerating for fixable problems; fix in code | 20–40 % of chat calls (depends on rewrite rate) | Medium |
| Make the cached prefix actually hit: confirm `cachedTokens` in the ledger is > 0; keep the stable block (card/work/rules/how-you-text) byte-identical; send history after it | Up to 90 % off ~60 % of each prompt | Small |
| Shrink persona packs: keep a ~1,000-token core, retrieve life details by topic | 30–50 % fewer input tokens | Medium |
| Skip embedding + memory search for tiny messages | Small $, real latency | Small |
| Summaries, evals, memory clean-up on the Batch API | −50 % on that work | Small |
| Test `gemini-2.5-flash-lite` / `3.1-flash-lite` for casual chat in the golden set | Up to −60 % on casual turns | Small once evals exist |

Target: **≤ $0.0015 per message** (*estimate*), which makes a 150-message/day user roughly break even and an
average user profitable.

---

## 5. Character quality — why characters "can't handle everything"

1. **Understanding is keyword-based.** If the user writes "aaj mann nahi lag raha kuch bhi karne ka", nothing in
   `situation.ts` may match, so the reply comes out casual and short (140 tokens) on the cheap model. Fix: §3.1 intent
   classifier + let the model decide the length (give a ceiling, not a target).
2. **Two different "is this a task?" tests** (`replyStyleFor` and `classifySituations`) can disagree in the same turn.
   One classifier, one answer.
3. **Very long persona packs** (up to 23 KB) with many "never" rules. Small models follow the last few instructions
   and copy examples; long rule lists get ignored or followed too literally. Fix: short core card + examples, with
   rules moved into the code-level editor and the evals.
4. **Off-topic knowledge.** Characters should answer anything a smart friend would (exam doubts, phone settings, news,
   cricket) in their voice. Add one rule — "you're a sharp, well-read person; answer real questions properly, in your
   style" — and use **Search grounding** (5,000 free requests/month on Gemini 3+) for factual or current questions,
   picked by the classifier.
5. **Memory gaps.** Background updates are dropped under load without a worker; the embedding service silently falls
   back to a "pseudo-vector" when Gemini fails, which makes relevance meaningless. Fix: worker + retry the embedding
   later instead of storing a fake one.
6. **No voice and no pictures in chat yet**, which the competition has (see §7).

---

## 6. Code and infrastructure

| Finding | Recommendation |
|---|---|
| `streamingChat.service.ts`: 1,756 lines, one ~970-line function (`replyToPending`) | Split into the pipeline stages of §3 (`gate/`, `understand/`, `recall/`, `generate/`, `edit/`, `deliver/`, `learn/`), each tested on its own |
| ~200 Prisma models; modules for social feeds, developer platform, character simulation, knowledge/RAG, creators — CLAUDE.md says many are removed | Check which routes the app and admin actually call; remove dead modules and stop mounting their routes (smaller attack surface, faster builds). Tables are dropped later, per the additive-migration rule |
| `render.yaml` describes services (`lovira-api`, worker, Render Postgres) that don't match production (`AI-LET` + Neon + Upstash, no worker) | Make it match reality, or delete it |
| No worker in production (`RUN_SCHEDULED_JOBS_IN_API=true`) | Run the worker; background AI work and scheduled jobs shouldn't share the process that answers chats |
| Render in Singapore; `DEPLOYMENT_AND_ROLLBACK.md` (13 Oct) says **Neon is in us-east-1** ("move to Singapore before launch") | If still true, every one of the ~25 sequential DB round trips in a chat turn crosses the Pacific (~200 ms each) — likely seconds per reply. **Move Neon to Singapore** (or Render to the US); `scripts/phase0Report.ts` prints the round trip |
| No per-stage timing | Log `ms` per stage and time-to-first-bubble on every turn; show p50/p95 on the admin System page |
| Memory search scans all of a user's memories; no vector index | HNSW index on `memory_embeddings.embedding_vec`; filter by user in SQL |
| Mobile chat: one 2,500-line `ChatScreen.tsx` with a plain `FlatList` | Split it; move to FlashList; render bubbles as they stream |

---

## 7. Competition — how to beat it

Search found **no India-specific market-share data** for Character.AI, Replika, Talkie or Chai. Global figures from
secondary sources: Character.AI 20M+ monthly users; Replika 42M+ registered users; Chai ~$58M ARR at end of 2025; about
$150M spent on companion apps worldwide in Q1 2026. A Google/Ipsos survey of 21 countries found India had the highest
share of people using AI for companionship or support (59 %).

Where Loveek can win (and partly already does):
- **Native Hinglish and Indian life** (Delhi metro, Sarojini, Tele-MANAS) — the big apps are English-first.
- **Companions that help you grow:** mentors with real courses and follow-ups are rare elsewhere.
- **Indian pricing and UPI autopay (₹1 trial).**
- **Safety for India:** helplines, under-18 protection, honest AI disclosure.

Gaps to close: speed (replies must feel instant), **voice notes** (Gemini audio; schema already has `VoiceSession`),
**character selfies/photos** (generated and moderated), consistent quality across all 33 characters, and per-user cost
low enough to offer a cheaper plan (e.g. ₹149/month with a lower cap) for the mass market.

---

## 8. Roadmap

**Phase 0 — measure (2–3 days)**

*Started 11 Dec 2026:* every chat turn now writes a `chat_turn_metrics` row (stage timings, user wait to first
bubble, rewrites, Gemini calls/tokens/cost per turn). Run `cd apps/api && npx tsx scripts/phase0Report.ts 7` with the
production `DATABASE_URL` (read-only) — ideally from the Render shell, so the database round trip it prints is the API's.

- Per-stage timing + time-to-first-bubble in logs.
- From `ai_usage_events`: cost per message, share of turns rewritten, cached-token share, share of turns on Flash.
- Confirm Render/Neon/Upstash regions.

**Phase 1 — quick wins (1 week, before 1 Jan)**
- Move "strong" moments off 3.6 Flash (keep Flash for crisis/emergency/code), gated by a small eval.
- Parallel gate checks; cache runtime/settings; skip embeddings for tiny messages.
- Fix the cost ledger (cached share 10 %, January prices).
- Start the worker in production.

**Phase 2 — the core rebuild (3–4 weeks)**
- Golden set + nightly evals + admin quality page (build this first: it protects everything after it).
- Split the chat service into pipeline stages.
- Streamed, bubble-by-bubble generation with in-code fixes; rewrite only for hard failures.
- Embedding-based intent classifier (regex kept as safety floor).
- One merged "learn" call; summaries on the Batch API.

**Phase 3 — product edge (4–6 weeks)**
- Shorter persona cores + topic-retrieved life details; Search grounding for factual questions.
- Voice notes; character photos.
- Remove dead modules and routes; FlashList + split `ChatScreen`.
- Cheaper plan once cost per message is under target.

---

Sources: [Gemini API pricing](https://aistudio.google.com/docs/pricing) ·
[Forbes India on companion apps](https://www.forbesindia.com/amp/article/life/looking-for-emotional-support-theres-an-app-for-that/2991286/1) ·
[Grand View Research — India AI companion market](https://www.grandviewresearch.com/horizon/outlook/ai-companion-market/india) ·
[Rabu — AI companion statistics 2026](https://rabu.ai/research/ai-companion-statistics) ·
[Globe Market Research — companion app statistics](https://www.globemarketresearch.com/statistic/ai-companion-app-statistics)
