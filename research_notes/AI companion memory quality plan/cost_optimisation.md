# Cost optimisation for a high-volume Gemini companion chat app

Research date: 16 Dec 2026. Researcher notes for the report writer.

**Access limits during this research (please read):** In this session the network blocked ai.google.dev, docs.cloud.google.com, firebase.google.com, developers.googleblog.com and arxiv.org. The only official Google pricing page that loaded was the **Vertex AI** generative AI pricing page (cloud.google.com/vertex-ai/generative-ai/pricing), read on 16 Dec 2026. The app calls the **Gemini Developer API** (`generativelanguage.googleapis.com`, see `apps/api/src/modules/ai/gateway/GoogleAIProviderAdapter.ts`), not Vertex. The two price lists usually match for Flash models, but the Developer API numbers below are **not verified**. Paper results come from official project pages, the authors' own blogs, or search-result summaries of the papers, and are marked that way.

## 1. Current Gemini pricing (Flash, Flash-Lite, embeddings, caching, Batch, free tier, grounding) and the 1 Jan 2027 change

### Takeaway
Vertex AI's official page confirms the internal review: Gemini 3.6, 3.7 and 3.8 Flash are on introductory prices **until 31 Dec 2026**. From **1 Jan 2027** they double, to $1.50 input, $0.15 cached input and $7.50 output per 1M tokens. Flash-Lite prices are not scheduled to change. Cached input costs about 10% of normal input, and Batch/Flex costs about 50%. As a result, the planned 3.6 Flash "important" route will cost about 5x as much per input token as 3.5 Flash-Lite, and 3x as much per output token.

### Cited Findings
Prices are per 1M tokens, Standard tier, prompts up to 200K tokens, global endpoint. Read 16 Dec 2026 from [Vertex AI pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing).

| Model | Input | Cached input | Output | Batch/Flex input / output |
|---|---|---|---|---|
| Gemini 3.6 / 3.7 / 3.8 Flash, intro price until 31 Dec 2026 | $0.75 | $0.075 | $3.75 | $0.375 / $1.875 |
| Gemini 3.6 / 3.7 / 3.8 Flash, from 1 Jan 2027 | $1.50 | $0.15 | $7.50 | $0.75 / $3.75 |
| Gemini 3.5 Flash (no change listed) | $1.50 | $0.15 | $9.00 | $0.75 / $4.50 |
| Gemini 3.5 Flash-Lite | $0.30 | $0.03 | $2.50 | $0.15 / $1.25 |
| Gemini 3.1 Flash-Lite (text/image/video) | $0.25 | $0.025 | $1.50 | $0.125 / $0.75 |
| Gemini 3 Flash Preview | $0.50 | $0.05 | (not shown) | $0.25 / $1.50 |

- **Price change confirmed:** "Introductory Flash pricing ends for Gemini 3.8, 3.7, and 3.6 Flash" on 31 Dec 2026, and standard pricing applies from 1 Jan 2027. Flash TTS and Gemini ER 2.0 also double. — [Vertex AI pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing)
- Non-global (regional) endpoints cost about 10% more. For example, 3.8 Flash input is $0.825 intro and $1.65 standard. Non-global pricing has applied to GA Gemini 3+ models since 1 Jul 2026. — [Vertex AI pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing)
- Priority tier costs more. For example, 3.8 Flash Priority input is $1.35 intro and $2.70 from 2027. — [Vertex AI pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing)
- A promotion credits back 50% of net spend on some Flash-Lite and 3.5 Flash models for a limited period. The page marks these models with an asterisk, but I could not read which models or which dates. A 50% Provisioned Throughput credit for 3.6/3.7/3.8 Flash runs 13 Aug to 31 Dec 2026. — [Vertex AI pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing)
- **Explicit context-cache storage:** $1 per 1M token-hours ($0.000001 per token-hour) for 3.8/3.7/3.6/3.5 Flash, Gemini 3 Flash, 3.5 Flash-Lite and 3.1 Flash-Lite. — [Vertex AI pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing)
- **Implicit caching** is on by default, gives a 90% discount on cached tokens on Vertex, and has no storage cost. — [Vertex context cache overview (search snippet)](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/context-cache/context-cache-overview)
- **Embeddings:** Gemini Embedding text costs $0.15 per 1M tokens online and $0.12 in Batch. Gemini Embedding 2 (Preview) text costs $0.20 online and $0.10 in Batch. Embedding output is free. — [Vertex AI pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing)
- **Search grounding:** 5,000 grounded queries per month are free (shared across Gemini 3/4 models), then $14 per 1,000 queries. Grounding input tokens are not charged. Billing started 5 Jan 2026. Maps grounding is priced the same. — [Vertex AI pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing)
- **Free tier (Developer API):** Google offers it "with lower rate limits for testing". Limits are counted per project as requests per minute, input tokens per minute and requests per day. Daily limits reset at midnight Pacific. AI Studio shows the current values. Search snippets disagree on tier spend caps ($10 per 10 minutes vs $250 for Tier 1). — [Gemini API rate limits](https://ai.google.dev/gemini-api/docs/rate-limits) (seen only as search snippets)

### Inferences
- Gemini caches are per model. Splitting the persona prefix across 3.6 Flash and 3.5 Flash-Lite means two sets of warm caches. That is fine at high volume but lowers hit rates for low-traffic characters.
- Once 3.6 Flash doubles, each "important" turn at 8k input and 150 output costs about **$0.0131 uncached**. A 3.5 Flash-Lite turn costs about $0.0028. So the share of traffic sent to "important" is the biggest single price input.
- `aiCostLedger.ts` reads `thoughtsTokenCount`. Gemini bills thinking tokens as output, as far as I know (I did not re-check this in an official source). For 50–300-token replies, thinking tokens can cost more than the visible reply. Setting a low thinking budget or level for chat is a lever the owner should measure.

### Gaps
- Gemini **Developer API** prices, free-tier RPM/RPD values, and whether the Developer API's 1 Jan 2027 change matches the Vertex one. I could not load ai.google.dev; someone needs to read ai.google.dev/gemini-api/docs/pricing directly.
- The exact models and dates covered by the 50% spend-credit promotion.
- Whether Developer API implicit-cache hits are discounted 90% (as on Vertex) or 75% (Google's figure at the 2.5 launch). I could not verify this for 3.x models on the Developer API.

## 2. How implicit caching works in practice

### Takeaway
Implicit caching discounts only an **identical leading prefix** that is above the model's minimum token count and has been seen recently. The persona block must be the first bytes of every request, byte-identical across users: system instruction, tools and schema first, persona next, and anything per-user only after that. Measure hits from `usageMetadata.cachedContentTokenCount`, which the app's cost ledger already reads.

### Cited Findings
- Put large, shared content at the start of the prompt and variable content at the end. Send requests with the same prefix close together in time. — [Vertex context cache overview](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/context-cache/context-cache-overview); [Google Developers Blog, implicit caching launch](https://developers.googleblog.com/en/gemini-2-5-models-now-support-implicit-caching/) (search snippets)
- `cachedContentTokenCount` in the response's usage metadata gives the number of cached input tokens, for both implicit and explicit caching. — [Vertex context cache overview](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/context-cache/context-cache-overview) (search snippet)
- Minimum request size at launch was 1,024 tokens for 2.5 Flash and 2,048 for 2.5 Pro. Current docs have a per-model table I could not read. — [Google Developers Blog](https://developers.googleblog.com/en/gemini-2-5-models-now-support-implicit-caching/) (search snippet)
- Cache entries expire no later than 24 hours after creation, and most are evicted sooner. Vertex also has "durable caching" on some models. Disabling implicit caching is the way to avoid data retention. — [Vertex context cache overview](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/context-cache/context-cache-overview) (search snippet)
- Explicit caching guarantees the discount but adds storage at $1 per 1M token-hours. — [Vertex AI pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing)

### Inferences (common causes of misses, inferred from the prefix rule)
- Anything per-user or per-request placed before the persona breaks the shared prefix: user name, timestamp or "current time", locale, mood, A/B flags, or a request ID inside the system instruction.
- Templating that is not byte-stable: shuffled trait lists, JSON key order, whitespace or Unicode normalisation differences, and persona edits that change the version (every edit makes the cache cold again).
- Tool or response-schema definitions that differ between call sites. These sit ahead of the content.
- Different model IDs, or thinking/generation config that may change the cache key (unverified).
- Low-traffic characters whose prefix gets evicted between requests.
- **Explicit-cache economics for a 5k-token persona:** storage is 5,000 × $1/1M = $0.005 per hour per model. Each hit saves about 4,500 tokens × $0.27/1M ≈ $0.0012 on 3.5 Flash-Lite, or 4,500 × $1.35/1M ≈ $0.0061 on 3.6 Flash after 1 Jan. So an explicit cache pays for itself at about 4 Flash-Lite hits per hour, or about 1 Flash hit per hour. Use it for popular characters, or wherever implicit hit rates turn out low.
- Recommended metric: a cache hit ratio per character and per model, computed as `cachedContentTokenCount / promptTokenCount`, with an alert if it falls below about 0.5.

### Gaps
- Current minimum-token table for 3.1/3.5 Flash-Lite and 3.6 Flash on the Developer API.
- Whether implicit-cache hits are shared across API keys and projects. Google has not documented this, as far as I know.

## 3. Model routing and cascades

### Takeaway
Published routers cut cost 35–85% while keeping about 95% of the strong model's quality, but the savings depend heavily on the task. Chat-style benchmarks (MT-Bench) saved the most. The app already routes (3.6 Flash for important moments, Flash-Lite for small talk). The main lever is therefore **how often "important" triggers**, plus a cheap classifier that is checked against judged quality.

### Cited Findings
- RouteLLM routers trained on Chatbot Arena preference data cut cost by more than 85% on MT-Bench, 45% on MMLU and 35% on GSM8K versus always using GPT-4, while keeping quality close to GPT-4. — [LMSYS RouteLLM blog](https://lmsys.org/blog/2024-07-01-routellm/); [Berkeley Sky project page](https://sky.cs.berkeley.edu/project/routellm/)
- To reach 95% of GPT-4's MT-Bench score, only 26% of queries had to go to GPT-4, and 14% with augmented training data. These figures come from secondary summaries of arXiv 2406.18665, which I did not read directly. — [RouteLLM arXiv](https://arxiv.org/html/2406.18665v4); [summary](https://intuitionlabs.ai/articles/ai-model-routing-cost-quality)
- The router threshold sets the trade-off: a higher threshold means lower cost but possibly lower quality. — [RouteLLM GitHub](https://github.com/lm-sys/RouteLLM)
- FrugalGPT combines prompt adaptation, LLM approximation (caching and fine-tuning) and an LLM cascade with a scoring/judge model. It reported up to 98% cost reduction at the same quality as the best single model. I saw this figure only through secondary sources, not the paper (arXiv 2305.05176). — [FrugalGPT arXiv](https://arxiv.org/abs/2305.05176) (not loaded); [summary](https://intuitionlabs.ai/articles/ai-model-routing-cost-quality)
- RouterBench offers a benchmark for multi-LLM routing systems. — [RouterBench](https://arxiv.org/html/2403.12031v2)

### Inferences
- A FrugalGPT-style cascade (generate cheap, judge, regenerate if needed) adds latency and a second call. It suits chat replies less well than **up-front routing**.
- The router can be rules plus a tiny classifier: emotional disclosure, conflict, first message of a session, long user message, explicit memory recall. It could also reuse the existing background extraction output from the previous turn, which adds no cost.
- Target for evaluation: send 10–15% of turns to 3.6 Flash instead of about 30% (the app's real share is unknown), and confirm with a small LLM-judge pairwise eval run in Batch. Keep it small, because the Gemini quota is shared with the live app.
- 3.5 Flash-Lite output ($2.50) costs more than 3.1 Flash-Lite output ($1.50). Small talk could be tested on 3.1 Flash-Lite as well.

### Gaps
- No published routing result for companion or role-play chat with Indian English or Hinglish. Quality loss on persona consistency would have to be measured in-house.

## 4. Prompt compression and context management

### Takeaway
For conversational text, LLMLingua-style compression gives a **3–9x** reduction. The 20x figure applies to reasoning benchmarks only. Retrieval-based memory cuts tokens 3–10x compared with full history. But the persona block becomes about 90% cheaper through caching alone, so compressing it saves little once it is cached. Effort is better spent on the **uncached tail** (memories and history), which is billed at full price.

### Cited Findings
- LLMLingua compressed a 2,366-token prompt to 117 tokens (20x) with "almost unchanged performance". On GSM8K and BBH with GPT-3.5 it reached up to 20x with a 1.5-point drop. For conversation and summarisation it reached **3x–9x** while keeping the meaning. End-to-end speed improved up to 5.7x at 10x compression. LLMLingua-2 runs 3–6x faster than LLMLingua. — [Microsoft Research blog](https://www.microsoft.com/en-us/research/blog/llmlingua-innovating-llm-efficiency-with-prompt-compression/); [project page](https://www.microsoft.com/en-us/research/project/llmlingua/); [arXiv 2310.05736](https://arxiv.org/abs/2310.05736)
- Mem0 (April 2025 paper) reports more than 90% token savings and 91% lower p95 latency versus full-context processing on LOCOMO. Mem0's May 2026 research page reports under 7,000 tokens per retrieval call versus 25,000+ for full context, which is about 3–4x. Both figures are self-reported. — [Mem0 arXiv 2504.19413](https://arxiv.org/abs/2504.19413); [Mem0 research](https://mem0.ai/research-3)
- A critique: the headline figure does not count the cost of the extraction pipeline, and cited deployments report about 40% token reduction. — [Dev.to analysis](https://dev.to/crabtalk/mem0-what-three-memory-scopes-actually-cost-1kpc)

### Inferences (worked for this app's prompt)
- At 8k input, about 5k is persona (cacheable) and about 3k is per-user. With caching, the effective input cost is 5k × 0.1 + 3k = 3.5k-token equivalents, a 2.3x cut in input cost without touching the persona.
- Further levers on the 3k tail:
  1. Use about 10–12 verbatim history turns plus a rolling summary of about 300 tokens, instead of 20 turns (about 1.5k → 0.9k).
  2. Retrieve the top-k memories by relevance with a hard token budget, instead of a fixed dump.
  3. Move rarely used persona details (backstory, long example dialogues) to retrieval only if hit rates are poor. If they stay cached, the saving is small.
- LLMLingua token-dropping on persona or Hinglish text is risky: the small compressor model is English-centric, and the dropped tokens hurt voice and style. I would not apply it to chat prompts without an eval. It also changes the prefix, which defeats caching.
- Caching and compression compete. Compress only content that is not cached.

### Gaps
- No measured results for prompt compression on role-play or persona fidelity, or on Hinglish.

## 5. Background extraction: merge calls, run every N turns, use Batch

### Takeaway
4 extraction calls per message probably cost about as much as the small-talk reply itself. Merging them into **one structured-output call**, running it **every 3 turns** (or when a trigger fires), and moving non-urgent summaries and evals to **Batch/Flex (50% off)** cuts background cost about 7–14x.

### Cited Findings
- Batch and Flex cost about 50% of Standard. For 3.1 Flash-Lite that is $0.125 input and $0.75 output. — [Vertex AI pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing)
- Embeddings cost $0.15 per 1M tokens online and $0.12 in Batch, so a 200-token embed costs about $0.00003, which is negligible. — [Vertex AI pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing)
- Mem0's critique notes that the extraction pipeline is a hidden cost not counted in memory-system savings figures. — [Dev.to analysis](https://dev.to/crabtalk/mem0-what-three-memory-scopes-actually-cost-1kpc)

### Inferences
- Each of the 4 separate calls repeats the same instructions and conversation context. One call with a JSON schema whose fields are, for example, `facts`, `profile_updates`, `relationship_state` and `summary` sends that context once. At an assumed 2k input and 200 output each, 4 calls on 3.1 Flash-Lite cost about $0.0032 per message. One merged call at about 3k input and 400 output, run every 3 turns, costs about $0.00045 per message. That is about 7x less, and about 14x less if run through Flex/Batch where latency allows.
- Keep a real-time trigger for urgent facts: the user states their name, a date, or a safety signal. That way memory quality does not depend on the N-turn cadence.
- The Batch API has latency of up to hours, so use it for nightly summaries, persona-drift evals and re-embedding, not for memory needed in the next turn.

### Gaps
- No public measurement of quality loss from merging extraction tasks into one call. Needs an in-house A/B test on the memory eval set.

## 6. Comparable unit economics and pricing for heavy users

### Takeaway
Reliable per-user cost data for companion apps barely exists. One vendor's model estimates about **$3 of AI cost per paying user per month** for a text companion app at a $10 subscription. Character.AI says its inference costs dominate its spend and run to millions of dollars a month. Heavy users are the margin risk, so fair-use caps and tiers are standard.

### Cited Findings
- Character.AI handles more than 1 billion queries a day. A January 2026 optimisation doubled throughput and cut cost per token by 50%. Inference "dominates" its costs, at millions of dollars a month. c.ai+ costs $9.99 a month. — [Sacra, Character.AI](https://sacra.com/c/character-ai/) (analyst report, secondary)
- An older claim says Character.AI serves about 20k QPS at "less than one cent per hour of conversation". It appears in a Substack post; the original was reportedly a Character.AI engineering blog, which I did not verify. — [Substack](https://michaelparekh.substack.com/p/ai-managing-ai-quality-vs-costs-rtz)
- Inworld's model estimates about $3 of AI cost per paying user per month for a text companion app, workable inside a $10 subscription. This is a modelled vendor estimate. — [Inworld, unit economics of consumer AI apps](https://inworld.ai/resources/unit-economics-of-consumer-ai-apps)
- The most engaged AI users are often the least profitable, so heavy-user pricing and usage limits matter. — [Medium/GPTalk](https://medium.com/gptalk/your-best-ai-customers-are-probably-your-least-profitable-ones-8ad56de9f7b9); [RevenueCat, AI subscription pricing](https://www.revenuecat.com/blog/growth/ai-subscription-app-pricing/)

### Inferences (Loveek's numbers; assumptions stated)
Assumptions: 8k input (5k persona, 3k per-user), 150 output tokens, 4 background calls of 2k in and 200 out, Vertex prices, thinking tokens ignored.

| Scenario | Cost per message |
|---|---|
| **Today**, 30% 3.6 Flash, 70% 3.5 Flash-Lite, no caching | ≈ $0.0071 (Flash $0.0066, Flash-Lite $0.0028, background $0.0032) |
| **From 1 Jan 2027**, same mix | ≈ **$0.0091** (Flash turn $0.0131) |
| **Optimised**: persona cached; history trimmed to about 2k uncached + 3k cached; 15% routed to 3.6 Flash; merged extraction every 3 turns | ≈ **$0.0020** |

- The optimised figure breaks down as Flash-Lite turn about $0.0011, Flash turn about $0.0046, and background about $0.00045. That is **about 4.5x cheaper than the 2027 baseline** and about 3.5x cheaper than today. Adding Flex/Batch for background work, a low thinking budget, and sending small talk to 3.1 Flash-Lite would push the saving towards 5–6x.
- At $0.002 per message, a heavy user sending 3,000 messages a month costs about $6. A typical user at 300 messages costs about $0.60. Without the levers, the same heavy user costs about $27 a month from 2027.
- Suggested heavy-user policy:
  - Free tier with a daily message cap, after which replies come from Flash-Lite only.
  - Paid tier with a fair-use soft cap: past about 2–3k messages a month, the "important" share drops or replies slow down.
  - Present caps as "energy" or "daily messages", not hard errors.
- In-app pricing in India will be much lower than US$9.99, so cost per message matters more for this app than for US-priced peers. This is an inference; I did not research local price points.

### Gaps
- No verified per-user AI cost for Character.AI, Replika, Talkie or Chai. I also found nothing on Indian companion apps' pricing or caps.
- The app's real "important" share, its real background prompt sizes, and its thinking-token volume. All three should be read from `aiCostLedger` in production telemetry, without running anything against production.
