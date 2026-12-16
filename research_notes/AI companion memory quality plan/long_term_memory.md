# Long-term memory architectures for AI companions (research notes, 2026-12-16)

Method note: direct page fetches were blocked in this session (arxiv.org and alphaxiv.org do not resolve; they would have to be allowed in the session's network settings). All findings below come from web-search result summaries. Where a figure came only from a secondary write-up and not the paper itself, it is marked "(secondary)". Check exact numbers against the PDFs before quoting them externally.

App baseline being compared: per-user-per-character JSON profile card (~1,400 chars in prompt), pgvector fact memories (top ~1,500 chars), running summary (~500 chars), relationship-stage scores, Redis daily state; 4 separate Gemini Flash-Lite calls after every reply (profile, extraction, summary, relationship).

## 1. How the leading designs work and what they measured

### Takeaway
The designs converge on the same pieces: a small always-in-prompt "core" block (profile), a searchable store of extracted facts, an LLM step that reconciles new facts against old ones (add/update/delete/no-op), and background consolidation. Their main measured result is cost: ~90% fewer tokens and much lower latency than putting the full history in the prompt. On accuracy the picture is mixed: on LoCoMo, full context still beat Mem0 in Mem0's own paper. The app's design is already a reasonable Mem0/Letta hybrid. What it lacks is the reconciliation step, time handling, and consolidation, not a new architecture.

### Cited Findings
**MemGPT / Letta (2023 paper; Letta product 2024–2026)**
- Treats the context window like an OS's main memory. Core memory is a set of editable blocks pinned in the prompt. Archival memory is a vector-indexed store searched on demand. Recall memory (the conversation history) is a third tier — [Ken Huang, Substack](https://kenhuangus.substack.com/p/how-ai-agents-actually-remember-inside); [aiagentmemory.org Letta guide](https://aiagentmemory.org/articles/letta-ai-guide/)
- Self-editing: the agent rewrites its core blocks with tools (e.g. memory_replace, memory_rethink) and inserts into or searches archival memory through tool calls — [Ken Huang, Substack](https://kenhuangus.substack.com/p/how-ai-agents-actually-remember-inside); [ai-engineering-from-scratch notes](https://github.com/enving/ai-engineering-from-scratch-erweiterung/blob/main/phases/14-agent-engineering/08-memory-blocks-sleep-time-compute/docs/en.md)
- "Sleep-time compute": a background agent shares the same memory blocks and rewrites them while the main agent is idle. The Letta paper (Lin et al., arXiv 2504.13171, 2025) reports ~5x less test-time compute for the same accuracy, but on stateful math benchmarks, not companion chat (secondary) — [ai-engineering-from-scratch notes](https://github.com/enving/ai-engineering-from-scratch-erweiterung/blob/main/phases/14-agent-engineering/08-memory-blocks-sleep-time-compute/docs/en.md)
- MemGPT on DMR (Deep Memory Retrieval, the MemGPT paper's own benchmark): 93.4% with gpt-4-turbo, per the Zep paper's comparison (secondary) — [Zep summary, emergentmind](https://www.emergentmind.com/topics/zep-a-temporal-knowledge-graph-architecture)
- Letta's Aug 2025 blog: an agent with only file tools over the raw LoCoMo history scored 74.0% (GPT-4o-mini), above Mem0's reported 68.5% for its best graph variant. Letta itself says LoCoMo tests retrieval rather than memory management — [Letta blog, 2025-08-12](https://www.letta.com/blog/benchmarking-ai-agent-memory)

**Mem0 (arXiv 2504.19413, Apr 2025)**
- Two phases. Extraction: the LLM sees the latest exchange, a rolling conversation summary and the last m messages, and outputs candidate facts. Update: for each candidate it retrieves the top-s most similar stored memories, and the LLM picks ADD / UPDATE / DELETE / NOOP through a tool call (secondary) — [Medium architecture write-up](https://medium.com/@zeng.m.c22381/mem0-overall-architecture-and-principles-8edab6bc6dc4); [liz-in-tech blog](https://liz-in-tech.github.io/blog/posts/llm/040_mem0.html); [ar5iv paper](https://ar5iv.labs.arxiv.org/html/2504.19413)
- Caveat: one review of Mem0's later v3 code says that path no longer has an LLM call choosing UPDATE/DELETE. It adds memories and skips hash duplicates instead, so the published design and current OSS behaviour may differ — [zby commonplace review of mem0](https://zby.github.io/commonplace/agent-memory-systems/reviews/mem0/)
- Mem0g adds a graph store of entities and relations — [Mem0 paper](https://arxiv.org/html/2504.19413v1)
- LoCoMo LLM-judge (J) scores from the paper. Full context: 72.90%, 26,031 tokens, p95 17.117 s. Mem0: 66.88%, 1,764 tokens, p95 1.440 s. Mem0g: 68.44%, p95 ~2.6 s. The paper claims ">90% token savings" and "91% lower p95 latency" — [Mem0 paper via search summary](https://arxiv.org/html/2504.19413v1); [preuve.ai stats](https://preuve.ai/blog/ai-memory-systems-statistics-2026)
- Independent: User-as-Code (arXiv 2606.16707) measured answer latency on LoCoMo at a median of 2.19 s for Mem0 vs 1.78 s for full context, with p95 about the same (5.59 vs 5.51 s). That contradicts the latency advantage, but the setup differs (ingestion excluded). MemCoT (arXiv 2604.08216) found Mem0 using ~1.5k tokens vs 16,910 for full context, which is consistent with the token claim — [User as Code](https://arxiv.org/pdf/2606.16707); [MemCoT](https://arxiv.org/pdf/2604.08216)

**Zep / Graphiti (arXiv 2501.13956, Jan 2025)**
- A temporal knowledge graph built from episodes (raw messages), semantic entities/edges and communities. Bi-temporal: each edge has four timestamps, two on the transaction timeline and two on the real-world validity timeline. Contradicted facts are invalidated, not deleted, so history is kept. Graphiti is open source (Apache-2.0) — [Zep/Graphiti reading guide](https://aviavni.github.io/database-learning-path/topics/38-graphrag-agent-memory/reading-zep-graphiti.html); [themoonlight review](https://www.themoonlight.io/en/review/zep-a-temporal-knowledge-graph-architecture-for-agent-memory)
- DMR: 94.8% vs MemGPT's 93.4% (gpt-4-turbo). LongMemEval with gpt-4o: accuracy 60.2% → 71.2%, latency 28.9 s → 2.58 s, prompt ~115k → ~1.6k tokens. "Up to 18.5%" is the best single category, not the average. Largest gains were in single-session-preference, temporal reasoning and multi-session questions. A reported regression of −17.7% on single-session-assistant questions (secondary, unverified) — [reading guide](https://aviavni.github.io/database-learning-path/topics/38-graphrag-agent-memory/reading-zep-graphiti.html); [emergentmind](https://www.emergentmind.com/topics/zep-a-temporal-knowledge-graph-architecture)

**Stanford Generative Agents (arXiv 2304.03442, 2023)**
- Memory stream with a retrieval score = α·recency (exponential decay) + α·importance (an LLM rating) + α·relevance (embedding cosine). Each term is min-max normalised to [0,1]. The released code uses weights of 1 — [ACM full text](https://dl.acm.org/doi/fullHtml/10.1145/3586183.3606763); [Ashwani Jha commentary](https://ashwanijha.dev/blog/generative-agents-what-the-paper-actually-says)
- Reflection: when the summed importance of recent memories passes a threshold, the agent asks itself salient questions and stores higher-level insights as new memories, with pointers to the evidence. These insights then compete in retrieval — [noblerworks summary](https://ai.noblerworks.com/papers/techniques/58-generative-agents/summary/)
- In the paper's ablations, memory, reflection and planning were each needed for believable behaviour (human-rated interviews). I did not find per-term numbers for the retrieval weights — [ACM full text](https://dl.acm.org/doi/fullHtml/10.1145/3586183.3606763)

**A-MEM (arXiv 2502.12110, Feb 2025)**
- Zettelkasten-style notes. Each new note is linked to related ones, and adding it can rewrite the context and attributes of existing notes — [arXiv html](https://arxiv.org/html/2502.12110v1)
- LoCoMo with GPT-4o-mini (secondary): temporal F1 ~45.85 vs 18.41 for the LoCoMo baseline, but worse on adversarial questions (50.03 vs 69.23). Results are uneven: the gains are largest on non-GPT models, and full-context and MemGPT still lead in some GPT categories — [lhl/agentic-memory analysis](https://github.com/lhl/agentic-memory/blob/main/ANALYSIS-arxiv-2502.12110-a-mem.md); [alphasmanifesto blog](https://blog.alphasmanifesto.com/2026/04/11/a-mem-zettelkasten-for-agents/)

**LangMem (LangChain, launched 2025)**
- Splits work between a "hot path" (the agent saves and searches memory with tools during the chat, which adds latency) and "background" managers that run after the conversation with no latency impact. Memory types: semantic (facts, stored as a profile or a collection), episodic, and procedural (prompt optimisation) — [LangMem SDK launch blog](https://blog.langchain.com/langmem-sdk-launch); [LangGraph memory docs](https://docs.langchain.com/oss/python/langgraph/memory)
- Two APIs: create_memory_manager returns operations you apply to your own store; create_memory_store_manager does search, upsert and delete itself — [deepwiki langmem](https://deepwiki.com/langchain-ai/langmem)

**MemoryBank / SiliconFriend (arXiv 2305.10250; AAAI 2024)**
- Forgetting curve R = e^(−t/S). In the survey's reading, S starts at 1 and goes up by 1 each time a memory is recalled, and recall resets t to 0. So memories that come up often persist, and unused ones fade — [MemoryBank paper](https://arxiv.org/pdf/2305.10250); [Cognitive Memory survey 2504.02441](https://arxiv.org/pdf/2504.02441); [code](https://github.com/zhongwanjun/memorybank-siliconfriend)

**Reflective Memory Management (RMM, ACL 2025)**
- Prospective reflection summarises dialogue into memories at utterance, turn and session granularity. Retrospective reflection tunes retrieval with online RL, using the evidence the LLM cited. Reports >10% accuracy gain on LongMemEval over a no-memory-management baseline — [ACL Anthology 2025.acl-long.413](https://aclanthology.org/2025.acl-long.413); [arXiv 2503.08026](https://arxiv.org/abs/2503.08026)

### Inferences
- The app's profile card corresponds to Letta core memory or the LangMem "profile" pattern, and its pgvector facts to archival memory. The missing piece is Mem0's update step: comparing each new fact against similar existing facts and choosing ADD, UPDATE, DELETE or NOOP. Without it, the fact store collects duplicates and contradictions over months.
- Graph memory (Mem0g, Zep) bought small gains: Mem0g +1.6 points over Mem0 on LoCoMo, and Zep's gains concentrate in temporal and multi-session questions. You can get most of the temporal benefit cheaply in Postgres by adding `valid_from`/`invalidated_at`/`superseded_by` columns to the fact table, without running a graph DB.
- MemoryBank-style decay plus Generative-Agents-style importance fits companion chat well: small talk fades, and repeatedly mentioned or high-importance facts (family, job, exams, breakups) persist.

### Gaps
- Could not read the primary PDFs (arxiv blocked), so per-category tables are incomplete: the Mem0 per-category J and the Generative Agents ablation numbers.
- No source evaluates these systems on companion or roleplay chat specifically, or in Hinglish/code-mixed text.

## 2. LoCoMo and LongMemEval: what they measure, who scores best, critiques

### Takeaway
LoCoMo is short by today's standards (~9k–26k tokens per conversation), so full context beats most memory systems on it, and vendor scores on it are disputed. LongMemEval (~115k tokens in the S setting) is the better test and includes knowledge updates and abstention, the two behaviours that matter most for a months-long companion. Treat every vendor number as marketing until reproduced.

### Cited Findings
- LoCoMo (ACL 2024): the arXiv v1 describes ~300 turns and ~9k tokens over up to 35 sessions. The ACL version describes 10 conversations of ~600 turns and ~16k tokens. QA categories: single-hop, multi-hop, temporal, open-domain, adversarial. Long-context and RAG models improve 12–20% but still trail humans by ~36%, with the biggest gap (~41%) on temporal reasoning — [arXiv 2402.17753v1](https://arxiv.org/html/2402.17753v1); [ACL Anthology](https://aclanthology.org/2024.acl-long.747)
- LongMemEval (ICLR 2025): five abilities (information extraction, multi-session reasoning, temporal reasoning, knowledge updates, abstention). Three proposed optimisations: session decomposition (value granularity), fact-augmented key expansion (indexing) and time-aware query expansion (narrowing the search scope) — [ICLR paper](https://proceedings.iclr.cc/paper_files/paper/2025/file/d813d324dbf0598bbdc9c8e79740ed01-Paper-Conference.pdf); [arXiv](https://arxiv.org/abs/2410.10813)
- (Secondary) Fact-augmented keys: +9.4% recall@k and +5.4% QA accuracy. Time-aware query expansion: +6.8–11.3% recall on temporal questions with a strong LLM. Round-level storage units beat session-level ones. Fact-only decomposition hurt multi-session reasoning because of information loss — [liner review](https://liner.com/review/longmemeval-benchmarking-chat-assistants-on-longterm-interactive-memory); [lunadong summary](https://papers.lunadong.com/paper/8614)
- Abstention is a small slice of LongMemEval (one eval mentions 30 abstention questions) and is graded by an LLM judge (GPT-4o) — [emergentmind LongMemEval](https://www.emergentmind.com/topics/longmemeval)
- Zep vs Mem0 dispute. Zep said Mem0's run of Zep had three errors: both speakers given the "user" role, timestamps put in message text instead of `created_at`, and searches run one after another. Zep reported a corrected 75.14% ± 0.17, against Mem0g's ~68%. A counter-claim says Zep's earlier 84% figure was inflated by including adversarial questions, and that the real figure is 58.44%. Zep also argued that LoCoMo's 16k–26k-token dialogues are too short to test memory, so full context wins — [Medium "PR war" summary](https://medium.com/@AoO.ai/showdown-in-ai-memory-benchmarks-tech-blog-pr-war-among-mem0-letta-and-zep-38aa9050c3f7); [lhl/agentic-memory zep issue](https://github.com/lhl/agentic-memory/blob/main/benchmarks/sources/zep-papers-issue-5.md)
- Letta said Mem0's published MemGPT numbers could not be reproduced, and Mem0 did not respond. Letta's own 74% filesystem number is also unreplicated — [Letta blog](https://www.letta.com/blog/benchmarking-ai-agent-memory)
- Later critiques: LoCoMo can be inflated when retrieval effectively returns the whole conversation. It rewards substring overlap and does not test update handling — [ATANT v1.1](https://arxiv.org/pdf/2604.10981); [MemMachine](https://arxiv.org/pdf/2604.04853)
- 2026 systems report ~88% on LongMemEval-S (SmartSearch: ranking plus query expansion, no complex structure). Leaderboard numbers use different K and embedders and are not comparable — [SmartSearch](https://arxiv.org/pdf/2603.15599); [FluctlightDB](https://arxiv.org/pdf/2608.12365)

### Inferences
- For Loveek, build a tiny in-house eval in LongMemEval style instead of trusting vendor tables: ~30–50 scripted multi-session chats covering a fact, a later change ("I moved to Pune"), a temporal question ("what did I say about my exam last week?"), and a never-mentioned question (abstention). Run it small, since Gemini quota is shared.
- SmartSearch's result suggests good ranking and query expansion over plain fact rows can compete with graph systems. That supports staying on pgvector.

### Gaps
- No verified per-category LongMemEval leaderboard. No independent head-to-head of Mem0, Zep and Letta under one harness was found.

## 3. Consolidation as memory grows; keeping a fixed prompt budget

### Takeaway
The evidence-backed pattern: (a) reconcile at write time (update or invalidate contradicted facts, don't append); (b) keep validity timestamps, so old facts are superseded but not lost; (c) consolidate periodically in the background into higher-level summaries or reflections (Generative Agents, RMM, Letta sleep-time); (d) rank retrieval by relevance, recency/decay and importance; (e) keep only a fixed-size core block plus top-k in the prompt. Prompt size stays constant no matter how long the relationship runs. Zep fit LongMemEval's ~115k-token histories into ~1.6k tokens.

### Cited Findings
- Zep invalidates contradicted edges and keeps history through bi-temporal timestamps — [reading guide](https://aviavni.github.io/database-learning-path/topics/38-graphrag-agent-memory/reading-zep-graphiti.html)
- Mem0 resolves new facts against the top-s similar memories with UPDATE or DELETE (published design) — [Medium write-up](https://medium.com/@zeng.m.c22381/mem0-overall-architecture-and-principles-8edab6bc6dc4)
- Generative Agents' reflection fires on accumulated importance and stores insights that link back to their evidence — [noblerworks summary](https://ai.noblerworks.com/papers/techniques/58-generative-agents/summary/)
- RMM's multi-granularity summaries (utterance, turn, session) gave >10% on LongMemEval — [ACL 2025](https://aclanthology.org/2025.acl-long.413)
- MemoryBank's decay R = e^(−t/S), with S reinforced on each recall — [paper](https://arxiv.org/pdf/2305.10250); [survey](https://arxiv.org/pdf/2504.02441)
- Letta's sleep-time agent rewrites the shared core blocks while the user is idle — [ai-engineering notes](https://github.com/enving/ai-engineering-from-scratch-erweiterung/blob/main/phases/14-agent-engineering/08-memory-blocks-sleep-time-compute/docs/en.md)
- Practitioner reports: folding older turns into a fixed-size summary and keeping the last few verbatim cuts cost sharply with little quality loss. Full history at every step is most accurate but slowest — [fischerafael substack](https://fischerafael.substack.com/p/building-chat-memory-that-still-works); [pebblous report](https://blog.pebblous.ai/report/conversational-memory-context-frameworks/en/)
- LongMemEval: decomposing only into atomic facts loses information needed for multi-session reasoning. Keeping round-level units alongside facts (fact-augmented keys pointing to the round) works better (secondary) — [liner review](https://liner.com/review/longmemeval-benchmarking-chat-assistants-on-longterm-interactive-memory)

### Inferences (recommendations for the app)
- Add to the fact table: `importance` (1–10 at extraction), `created_at`, `event_time` (when known), `last_recalled_at`, `recall_count`, `superseded_by`/`invalidated_at`, and `source_message_id`. Retrieval score = cosine + w·recency-decay + w·importance, filtering out invalidated rows. This is an additive migration.
- Replace the single 500-char running summary with a two-level scheme: per-session (or per-day) episode summaries stored as retrievable memories, plus one rolling "relationship arc" summary rewritten weekly by a scheduled job (the existing scheduledJobs fits). That is the RMM/Generative-Agents consolidation done cheaply.
- Run a nightly or weekly scheduled consolidation per active user-character pair, Letta sleep-time style: dedupe and merge near-duplicate facts, regenerate the profile card from the facts, and decay or archive low-importance facts that are never recalled.
- Keep the profile card as the "core block" with a hard char cap. Let the consolidation job rewrite it rather than patch it every turn.

### Gaps
- No controlled study found on how often to consolidate (daily vs weekly) or on the best decay constants. These need in-house tuning.

## 4. When to retrieve; avoiding invented memories ("you told me…")

### Takeaway
Always-on retrieval is the default everywhere and works, but it can inject irrelevant or stale memories that make replies oddly specific or wrong. Gating by cheap signals is supported in principle, but no companion-chat head-to-head exists. Hallucinated recall is best handled structurally: only claim things present in provided memory rows, keep provenance, mark superseded facts, and instruct the model to deflect when a memory is absent. Accuracy does not imply calibrated abstention, so it must be tested separately.

### Cited Findings
- RAGate (NAACL 2025 Findings) gates retrieval in conversation, because misusing external knowledge causes "unnecessary or misleading specificness and a negative user experience" — [ACL Anthology](https://aclanthology.org/2025.findings-naacl.30.pdf)
- A 2026 preprint argues that always-on memory use fails when user preferences change, and proposes a gate that decides when to use memory and which turns to use — [Memory Retrieval for Changing Preferences](https://arxiv.org/html/2606.02976)
- Gated-retrieval designs need careful evaluation and may need extra supervision — [Agentic LLMs survey](https://arxiv.org/pdf/2610.13455)
- Cascade approach: a cheap lexical stage first, escalating to dense+rerank only for hard queries — [Sumit's Diary, adaptive RAG pt 4](https://blog.reachsumit.com/posts/2025/10/learning-to-retrieve/)
- Abstention: a 2026 paper found its most accurate memory system almost never abstains when wrong, so accuracy does not confer calibrated abstention — [Ground Truth First](https://arxiv.org/pdf/2607.21962)
- LongMemEval-V2 adds flawed-premise questions. Telling the memory module to explicitly identify wrong premises improves abstention — [LongMemEval-V2](https://arxiv.org/html/2605.12493v1)
- Provenance-grounded memory is a 2026 research direction (each memory traceable to source turns) — [Eywa](https://arxiv.org/pdf/2605.30771); [MemMachine "ground-truth-preserving"](https://arxiv.org/pdf/2604.04853)

### Inferences
- Keep the profile card always in the prompt (it is cheap). Make the vector top-k retrieval conditional on cheap signals: skip it on short phatic turns ("hi", "ok", "haha") and on turns with no entity, time or recall cue; always retrieve on recall cues ("remember", "yaad hai", "last time", "kal", names). Measure before and after, because evidence for gating is indirect.
- Anti-hallucination prompt contract: show memories as a labelled list with relative dates ("3 weeks ago: user said exam is on 12th"). Instruct the model that it may reference past events only if they are in that list, and that it should otherwise ask or deflect warmly ("bhool gayi, phir se batao?"). Never show invalidated facts, or show them as "previously". This fits the persona rule of following the user's way of talking rather than using scripted templates.
- Treat user false premises ("you told me you like X") the way LongMemEval-V2 treats flawed premises: when no matching memory exists, the character should not confirm.
- Add abstention and false-premise cases to the in-house eval.

### Gaps
- No direct study of false-memory claims in companion apps. No benchmark of every-turn vs gated retrieval in social chat.

## 5. Cost: batching and merging the 4 post-reply calls

### Takeaway
No controlled study measures quality loss from batching extraction every N turns. Practitioner evidence says batching saves calls and can improve quality: it dedupes plans changed within the batch and keeps questions with their answers. The cost is freshness and approximate timestamps. Mem0's design already merges summary-aware extraction with reconciliation, and its token savings are reproduced independently. Merging the 4 calls into 1 structured-output call, run every N turns or at session end, is well supported as a direction, but quality must be checked in-house.

### Cited Findings
- Mem0: ~1.8k tokens per query vs ~26k full context (>90% savings), reproduced by MemCoT (~1.5k vs 16.9k). The latency advantage was not reproduced by User-as-Code — [Mem0](https://arxiv.org/html/2504.19413v1); [MemCoT](https://arxiv.org/pdf/2604.08216); [User as Code](https://arxiv.org/pdf/2606.16707)
- Per-turn extraction is expensive: Memory-R1 uses 2 generation calls per turn, ~1,200 calls for one 600-turn conversation. MemRouter proposes a learned admission router instead — [MemRouter](https://arxiv.org/pdf/2605.00356)
- Practitioners report that only 3–4 of 20 turns typically contain meaningful user information, so per-message extraction wastes tokens — [Memori issue #366](https://github.com/MemoriLabs/Memori/issues/366)
- Batching improved quality in one project: a plan stated in turn 3 and changed in turn 5 was stored twice under per-turn extraction. After batching, with the previous 2 turns kept as context only, the duplicate went away. Failed extractions stay queued and retry — [nmafc issue #2](https://github.com/blok-hamster/nmafc/issues/2); [suzent PR #330](https://github.com/cyzus/suzent/pull/330)
- Trade-offs: "every N turns: medium freshness, medium cost"; batched facts get the flush-turn timestamp (approximate) — [fischerafael substack](https://fischerafael.substack.com/p/building-chat-memory-that-still-works); [mem0 PR #4624](https://github.com/mem0ai/mem0/pull/4624)
- LangMem recommends background (post-conversation) memory managers to avoid latency — [LangMem blog](https://blog.langchain.com/langmem-sdk-launch)

### Inferences (recommendations)
- Replace the 4 per-reply calls with one structured JSON call (Gemini response schema) returning `{facts:[{text, importance, event_time?, op: ADD|UPDATE|DELETE|NOOP, target_id?}], profile_patch, summary_update, relationship_delta}`. Give it the existing top-s similar facts (s≈5–10) and the current card so it can reconcile. That is roughly a 4x reduction in calls, with prompt overhead shared.
- Trigger it every N user turns (start N≈4–6), on a session idle timeout (e.g. 10–15 min via a BullMQ delayed job), or right away when cheap heuristics detect high-salience content (names, dates, "my", life events, emotional disclosures). Keep Redis daily state for in-session freshness, so the character never "forgets" something said 2 turns ago. The recent verbatim turns cover that gap anyway.
- Store `source_message_id` ranges and use the message timestamp (not the flush time) for `event_time`/`created_at`, which avoids the approximate-timestamp problem.
- Relationship scoring changes slowly: computing it per batch (or per session) rather than per reply is low-risk.
- Validate with the small in-house eval: compare per-turn 4-call vs batched 1-call on fact recall, update correctness and abstention before switching production.

### Gaps
- No published measurement of quality vs batch size N, and none of single-call vs multi-call extraction quality on small models like Gemini Flash-Lite. Has to be measured in-house.
