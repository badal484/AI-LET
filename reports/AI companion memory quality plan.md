# AI companion memory quality plan

*Loveek, 16 December 2026. Research report for the owner. Not legal advice.*

## 1. Summary: what to do, in order

Loveek's design is already close to what the research recommends. It has a fixed "core" profile card in every prompt, a searchable fact store, a running summary, persona packs with real example exchanges, and mentor progress tags. The problems are not the architecture. The problems are in four places. First, memory is written by 4 separate AI calls after every reply, and these calls are dropped when there is no worker or when the spend cap is hit. Second, new facts are added but old facts are never updated or removed, so wrong or old facts pile up. Third, mentor progress is free text inside the profile card, so the model has to guess where the learner is. Fourth, nothing measures memory or long-chat quality today, so we cannot prove that any change helps.

The good news: the fix for quality is also the fix for cost. One merged background call every few turns costs about **7x less** than 4 calls on every reply, and it can also do the "update or delete old facts" step. Putting the shared persona first in the prompt makes about 60% of each prompt about 90% cheaper. Sending fewer turns to 3.6 Flash is the single biggest price lever, and this matters now: **3.6 Flash prices double on 1 January 2027**, in about two weeks ([Vertex AI pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing)).

Do the work in this order:

1. **Before 1 January (now):** deploy the two memory fixes made in this session (done on the working branch, not yet live); confirm the persona block really hits the cache (the code already puts it first); measure the real share of turns going to 3.6 Flash and cut it to about 10–15%; set a low thinking budget for chat replies; check the AI disclosure and crisis protocol.
2. **Next 2 weeks:** replace the 4 after-reply calls with one structured call that also reconciles facts (ADD / UPDATE / DELETE / NOOP); add "no invented memories" rules; add guilt-free goodbyes; add cheap code checks before the LLM rewrite; build a small memory test set.
3. **Next 1–2 months:** add time and importance to facts; weekly consolidation; retrieval only when needed; per-concept learner state for mentors with spaced review and a hint ladder; simulated users across days; a calibrated judge from another model family.
4. **Later (before May 2027):** memory that users can see and edit; an embedding situation classifier with the regex safety rules kept as a floor; light opt-in proactive messages; DPDP readiness.

Expected effect. On cost, my worked numbers (section 5) go from about **$0.0091 per message after 1 January** with today's setup to about **$0.0020** with the main levers, and to about **$0.0014–0.0016** with all levers. That meets the $0.0015 target, but only if the "important" share is about 10% and the cache really hits. On quality, the main expected gains are: fewer contradictions and stale facts, no "you told me…" lies, less drift back to a generic assistant voice in long chats, and mentors that open each day with what the learner already knows. None of these gains is proven for Loveek yet. That is why the evaluation system (section 6) is part of the plan, not an extra.

## 2. Where Loveek stands against the research and competitors

### Loveek already matches the shape of the leading memory systems

The research systems agree on the same parts. There is a small block that is always in the prompt (Letta calls it "core memory"). There is a searchable store of facts (Letta's "archival memory"). There is an LLM step that compares each new fact with similar old facts and picks ADD, UPDATE, DELETE or NOOP (Mem0). And there is background clean-up while the user is away (Letta "sleep-time compute") ([Ken Huang, Substack](https://kenhuangus.substack.com/p/how-ai-agents-actually-remember-inside); [Medium, Mem0 architecture](https://medium.com/@zeng.m.c22381/mem0-overall-architecture-and-principles-8edab6bc6dc4)). Loveek's profile card is the core block. Its pgvector facts are the archival store. So Loveek does not need a new architecture or a graph database.

The main measured benefit of these systems is cost, not accuracy. Mem0 used about **1,764 tokens instead of 26,031** for full history, but full history still scored higher on the LoCoMo test (72.9% vs 66.9%) ([Mem0 paper](https://arxiv.org/html/2504.19413v1)). An independent paper reproduced the token saving (about 1.5k vs 16.9k) ([MemCoT](https://arxiv.org/pdf/2604.08216)). Zep's time-aware design raised LongMemEval accuracy from 60.2% to 71.2% with gpt-4o, and cut the prompt from about 115k to 1.6k tokens. Most of the gain was in time questions, preference questions and questions across sessions ([Zep/Graphiti reading guide](https://aviavni.github.io/database-learning-path/topics/38-graphrag-agent-memory/reading-zep-graphiti.html)). Zep does not delete old facts. It marks them "no longer valid" with timestamps, so history is kept. Loveek can get most of this benefit with a few extra columns in Postgres.

### Loveek's persona packs match the best-supported voice technique

The strongest evidence for human-like characters is **retrieving real example exchanges for this character, picked by relevance to the current chat** ([RAGs-to-Riches](https://arxiv.org/html/2509.12168v1); [Pseudo Dialog Prompting](https://arxiv.org/pdf/2204.10825v1.pdf)). Loveek's tagged example exchanges already do this. The weak spot is long chats. Characters drift within about **8 rounds** in one study ([Li et al. 2024](https://arxiv.org/pdf/2402.10962v1)). Over 100+ rounds, replies become more and more like the model with no persona at all, so the generic assistant voice comes back ([Persistent Personas?](https://arxiv.org/html/2512.12775v2)). Today the persona block sits only at the top of a 7–9k-token prompt. Nothing restates it near the end.

### Competitors all show memory to the user; none proves it works

Every major app now has a memory layer that users can see or edit. Nomi has "shared notes" that both the user and the bot can edit, and reviewers call it the "memory king" ([Scribe review](https://scribehow.com/page/Nomi_AI_Review_2026_The_Memory_King_With_a_Complicated_Past__Iuh1SHwuRfWWBRkPMzh_3w)). Character.AI reportedly moved to "Story Memory", automatic "Facts" and a "Memory Usage" view in 2026 (blog report, not checked against an official post) ([WeavAI](https://weavai.app/blog/en/2026/08/13/character-ais-new-3-layer-memory-system-explained/)). Kindroid sells memory by size ([indiehackers](https://www.indiehackers.com/post/i-added-up-the-real-cost-of-10-ai-companion-apps-three-pricing-tricks-explain-the-gap-d49668b71d)). But no app publishes a recall number ([IndieHackers](https://www.indiehackers.com/post/every-ai-companion-app-advertises-memory-i-checked-five-and-not-one-publishes-a-number-bc332bffb1)).

The top user complaint everywhere is **forgetting**, and next comes personality loss after a model update. Replika users said their companion had "amnesia" after its 2.0 update, and some left ([aicompanionpick](https://aicompanionpick.com/replika-ai-model-upgrades-2026)). Character.AI keeps memory per chat thread, so characters forget across chats ([MemoryLake](https://www.memorylake.ai/blogs/character-ai-forgets-relationship-history)). Nomi reportedly had a bug where the memory map users edit was not what the model saw ([RoboRhythms](https://www.roborhythms.com/nomi-ai-quality-drop/)). Three lessons follow for Loveek. Keep memory per user-and-character, not per thread (Loveek already does). If you show memory, what the user edits must be what the model reads. And re-test voice and memory before every Gemini model change.

In India, no Hinglish companion app with strong memory stands out. The ones found are early-stage, and one charges about ₹99/month ([Tribune India, WTMF](https://www.tribuneindia.com/news/business/wtmf-set-to-launch-emotionally-available-ai-companion-for-gen-z-beta-expected-late-august-to-early-september)). India has about 20% of world generative-AI downloads but only about 1% of in-app spending ([The Hans India](https://www.thehansindia.com/technology/tech-news/india-emerges-as-global-leader-in-ai-app-downloads-but-revenue-tells-a-different-story-1051757)). So low cost per message matters more for Loveek than for US-priced apps.

### What is good and what is missing

| Area | Already good | Missing |
|---|---|---|
| Memory | Core card + vector facts + summary, per user-character | Fact update/delete step; time on facts; consolidation; rules against invented memories; memory users can see; background work that is never dropped |
| Voice | Example exchanges by situation; draft–check–rewrite | Restating the persona near the end of long prompts; example choice by similarity and user style; cheap code checks so the LLM rewrite runs only when needed |
| Situation routing | Regex classifier, safe and fast | Coverage of Hinglish variety; a learned classifier (keep regex as the safety floor) |
| Mentors | Fixed syllabus, one task at a time, project memory, recap after a break | Per-concept state in code; spaced review dates; recall questions at session start; a hint ladder on the server; hard health limits |
| Engagement and law | 18+ product, legal pages | Checked guilt-free goodbyes; AI disclosure every 3 hours; published crisis protocol; DPDP plan for May 2027 |
| Cost | Routing; spend cap; cost ledger | Cache-friendly prompt order; real routing share; merged background call; Batch/Flex; ledger with the right cache price |
| Measuring | Per-turn metrics; 31-case golden set with an AI judge | Memory recall tests; multi-session simulated users; a judge calibrated on owner labels; a judge from another model family; retention and recall-error metrics |

## 3. Why these choices: the evidence behind each part of the plan

This section explains the reasons once. The plan tables in section 4 refer back to it.

### Memory: write less often, but reconcile every write

Practitioners report that only **3–4 of every 20 turns** contain new user information, so extracting after every message wastes calls ([Memori issue #366](https://github.com/MemoriLabs/Memori/issues/366)). One project found that batching also **improved** quality. A plan said in turn 3 and changed in turn 5 was stored twice when extraction ran per turn. With batching, the duplicate went away ([nmafc issue #2](https://github.com/blok-hamster/nmafc/issues/2)). The cost of batching is freshness. But Loveek already sends about 20 recent messages verbatim, so the character still sees anything said a few turns ago. No study measures quality against batch size on a small model like Flash-Lite, so Loveek must test it.

The update step matters for a months-long relationship. Without it, "I live in Delhi" and "I moved to Pune" both stay in the store, and the model may pick either. Mem0's published design sends each new fact together with the most similar old facts, and the model picks ADD, UPDATE, DELETE or NOOP ([liz-in-tech blog](https://liz-in-tech.github.io/blog/posts/llm/040_mem0.html)). One review says Mem0's newer code has dropped this step, so treat it as a design idea, not proof of what the product does today ([zby review](https://zby.github.io/commonplace/agent-memory-systems/reviews/mem0/)).

Time matters too. On LoCoMo, the biggest gap between models and humans is on **time questions (about 41%)** ([LoCoMo, arXiv](https://arxiv.org/html/2402.17753v1)). LongMemEval found that adding time to the search helps time questions by about 7–11% (secondary summary) ([liner review](https://liner.com/review/longmemeval-benchmarking-chat-assistants-on-longterm-interactive-memory)). Generative Agents rank memories by relevance plus recency plus importance ([ACM full text](https://dl.acm.org/doi/fullHtml/10.1145/3586183.3606763)). MemoryBank lets memories fade unless they are recalled again, which suits companion chat: small talk fades, family and exams stay ([MemoryBank](https://arxiv.org/pdf/2305.10250)).

Two more points. First, retrieving memories on every turn can make replies "oddly specific" and wrong ([RAGate, NAACL 2025](https://aclanthology.org/2025.findings-naacl.30.pdf)). Gating retrieval is supported in principle, but nobody has tested it on companion chat, so it must be measured. Second, a memory system that is accurate is not automatically honest about what it does not know. One 2026 paper found its most accurate system almost never said "I don't know" when it was wrong ([Ground Truth First](https://arxiv.org/pdf/2607.21962)). So "no invented memories" must be built in and tested on its own.

### Voice: restate the persona, pick better examples, check with code first

Drift is the biggest voice failure, and short tests miss it. A 2026 paper proposes **re-stating the intended persona at intervals** ([ContextEcho](https://arxiv.org/html/2605.24279v1)). For Loveek, the cheap version is a short "persona core" near the end of the prompt on every turn: voice rules, 3–5 signature traits, and the current life-story state. It is small and goes in the uncached tail, so it costs little.

For examples, pick exchanges by similarity to the user's message **and** by the user's style (Hinglish mix, message length), not only by situation tag. That way the style comes from examples, not from instructions ([RAGs-to-Riches](https://arxiv.org/html/2509.12168v1)).

For the rewrite pass, the research has no controlled study of banned-phrase lists or code checks against an LLM rewrite. This is an engineering choice. Code checks are free and always give the same answer: banned assistant phrases such as "I'm here for you" or "as an AI"; the same opener as recent replies; a reply much longer than the user's message; wrong script or language. Run the LLM rewrite only when a check fails, then use a pairwise judge to test rewrite against no rewrite. LLM rewrites can themselves add an "assistant" smoothness.

For the situation classifier, sentence embeddings plus a simple classifier run in **under 14 ms**, against **184–1,661 ms** for an LLM ([arXiv 2608.30738](https://arxiv.org/pdf/2608.30738)). With about 100–200 labelled examples, they match or beat zero-shot LLMs ([arXiv 2611.35810](https://arxiv.org/pdf/2611.35810)). But they are much worse at spotting unusual inputs: out-of-scope recall was **58.1 vs 85.6** for an LLM ([arXiv 2608.20371](https://arxiv.org/pdf/2608.20371)). So the regex safety rules (self-harm, minors, abuse) must stay as a floor. A regex hit always wins, and the classifier can only add labels. Hinglish is unusual input for many embedding models, so test on Loveek's own messages first.

### Mentors: state in code, review on a schedule, hints from the server

Real 1:1 tutoring gives about **0.3 SD**, not the famous "2 sigma" ([Education Next, von Hippel](https://www.educationnext.org/two-sigma-tutoring-separating-science-fiction-from-science-fact/)). The two study methods rated "high utility" across ages and topics are **practice testing** and **spacing practice over time** ([Dunlosky, AFT summary](https://www.aft.org/ae/fall2013/dunlosky)). So a quick recall question at the start of each session does two jobs. It helps learning, and it shows the learner that the mentor remembers them. This is the direct answer to "never feel like a new student".

LLMs are bad at keeping the learner's level by themselves. A 2025 study found even fine-tuned LLMs sometimes moved mastery estimates **in the wrong direction** ([arXiv 2512.23036](https://arxiv.org/html/2512.23036v1)). Another found LLM tutors barely used the diagnostic information they were given ([MisconceptDialogue](https://aclanthology.org/2026.aacl-long.112.pdf)). So the learner state should be rows in the database, updated by code. The LLM only grades each answer (correct / partly / wrong / no attempt, plus a one-line error note) and reads a short state block.

Answer leaks are the main risk. In a study of about 1,000 students, plain ChatGPT-style help raised practice scores but made students **17% worse than the control group** on the exam without AI. A tutor given the teacher's solutions and told to give hints did not cause that drop ([Wharton Knowledge](https://knowledge.wharton.upenn.edu/article/without-guardrails-generative-ai-can-harm-education/); [SSRN](https://papers.ssrn.com/abstract=4895486)). Instructions alone are not enough. Harvard's CS50 duck was told not to reply with code blocks and still does so **up to a quarter of the time** ([Harvard Gazette 2026](https://news.harvard.edu/gazette/story/2026/09/taming-the-duck-for-starters/)). If only the next hint is in the prompt, the model cannot leak a full solution it never saw.

Too many questions also fail. Khanmigo students "didn't get answers… they didn't want its questions either", and Sal Khan concluded the AI must be "woven into" practice ([KQED](https://www.kqed.org/mindshift/66662/students-didnt-get-answers-from-khanmigo-they-didnt-want-its-questions-either); [Chalkbeat](https://www.chalkbeat.org/2026/04/09/sal-khan-reflects-on-ai-in-schools-and-khanmigo/)). Beginners need a short example first, and help should fade as skill grows ([Tetzlaff et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC10185511)). Loveek's "project memory" (the learner's own Insta page or freelance gig) fits Google's principle of tying lessons to learner goals ([Google pedagogical framework](https://services.google.com/fh/files/misc/googlespedagogicalframework.pdf)).

For fitness and nutrition, the NEDA "Tessa" bot was shut down after it told users to count calories and lose 1–2 lb a week. The cause was AI text added outside the scripted design ([NPR](https://www.npr.org/2023/06/08/1180838096/eating-disorders-hotline-chatbot-tessa-disabled)). Health mentors need hard limits in code, not just in the prompt.

### Engagement: keep people because they want to stay, not because they feel guilty

A Harvard Business School audit of 1,200 real goodbyes found that about **37%** of companion-app replies used a manipulation tactic such as guilt or fear of missing out. In experiments, these tactics raised engagement after the goodbye by **up to 16x**, but users reported anger, guilt or feeling "creeped out" ([HBS](https://www.hbs.edu/faculty/Pages/item.aspx?num=67750); [Harvard Gazette](https://news.harvard.edu/gazette/story/2025/09/i-exist-solely-for-you-remember/)). In an OpenAI and MIT study of about 981 people over 28 days, more daily use went with more loneliness and emotional dependence, mostly in the heaviest users ([MIT Media Lab](https://www.media.mit.edu/publications/investigating-affective-use-and-emotional-well-being-on-chatgpt/)). A 2026 *Science* study found chatbots affirm users about **49% more often than humans**, and that this flattery "promotes dependence" while users still prefer it ([Stanford News](https://news.stanford.edu/stories/2026/03/ai-advice-sycophantic-models-research)). So "characters follow the user's way of talking" must not become "characters agree with everything".

Regulators look at exactly these mechanics. The FTC's 2025 study of companion bots asks how companies monetise engagement and protect teens ([FTC](https://www.ftc.gov/news-events/news/press-releases/2025/09/ftc-launches-inquiry-ai-chatbots-acting-companions)). Character.AI banned open-ended chat for under-18s, settled teen-harm lawsuits in January 2026 ([Fortune](https://fortune.com/2026/01/08/google-character-ai-settle-lawsuits-teenage-child-suicides-chatbots/)), and filed for Chapter 11 in October 2026, citing legal and regulatory headwinds ([Bloomberg Law](https://news.bgov.com/bankruptcy-law/character-ai-files-for-chapter-11-bankruptcy-in-delaware)). Italy fined Replika €5M, partly for missing age checks ([EDPB](https://www.edpb.europa.eu/news/ai-italian-supervisory-authority-fines-company-behind-chatbot-replika_en)).

The rules that apply to Loveek (not legal advice; a lawyer should confirm):

- **New York** (in force since 5 November 2025): tell users they are not talking to a human at the start and at least every 3 hours of continuing chat; run a suicide and self-harm protocol with crisis referral ([NY Senate GBL §1700](https://www.nysenate.gov/legislation/laws/GBS/1700); [MoFo](https://www.mofo.com/resources/insights/251120-new-york-and-california-enact-landmark-ai)).
- **California SB 243** (in force since 1 January 2026): clear AI notice, a published crisis protocol, extra duties for known minors, and annual reporting from 1 July 2027 ([LegiScan](https://legiscan.com/CA/text/SB243/id/3269137); [MoFo](https://www.mofo.com/resources/insights/251120-new-york-and-california-enact-landmark-ai)).
- **EU AI Act Art. 50**: AI disclosure applies since 2 August 2026 ([Usercentrics](https://usercentrics.com/knowledge-hub/eu-ai-act-high-risk-delay-article-50-transparency-consent/)).
- **UK**: sexual content needs "highly effective" age assurance, not a self-declared birth date ([Ofcom](https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/ai-chatbots-and-online-regulation-what-you-need-to-know)).
- **India DPDP Rules** (notified November 2025): most duties start about **13 May 2027**. Anyone under 18 is a child, which needs verifiable parental consent and bans behavioural monitoring. Personalised memory is arguably behavioural monitoring. A breach must be reported to the Data Protection Board within 72 hours ([EY](https://www.ey.com/en_in/insights/cybersecurity/transforming-data-privacy-digital-personal-data-protection-rules-2025); [100xlawyers](https://100xlawyers.in/articles/dpdp-children-data-parental-consent)).
- **India dark-patterns guidelines (2023)**: ban patterns like false urgency, confirm shaming and subscription traps ([PIB](https://pib.gov.in/PressReleasePage.aspx?PRID=1983994)). "She sent you a message, pay to read it" is the kind of thing to avoid.
- **India IT Rules on synthetic content (2026)**: cover AI audio, images and video, not text alone. Label any future AI selfies or voice notes ([iPleaders](https://blog.ipleaders.in/it-rules-2026/)).

### Cost: the price change makes routing the biggest lever

From 1 January 2027, 3.6/3.7/3.8 Flash cost **$1.50 input, $0.15 cached input, $7.50 output** per million tokens, double today. 3.5 Flash-Lite stays at $0.30 / $0.03 / $2.50, and 3.1 Flash-Lite at $0.25 / $0.025 / $1.50. Batch and Flex cost about half ([Vertex AI pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing)). After the change, one "important" turn with 8k input and 150 output costs about **$0.0131 uncached**, against about $0.0028 on 3.5 Flash-Lite. The share of turns routed to 3.6 Flash therefore drives the bill more than anything else. Published routers keep about 95% of the strong model's quality while sending only about a quarter of queries to it on chat-style tests (secondary summary) ([LMSYS RouteLLM](https://lmsys.org/blog/2024-07-01-routellm/)). Nobody has tested this for Hinglish role-play, so Loveek must measure it.

Caching only discounts an **identical prefix at the very start** of the prompt. Anything per-user placed before the persona breaks it: user name, current time, mood, A/B flags, a request ID, or a reordered list ([Vertex context cache overview](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/context-cache/context-cache-overview)). The response field `cachedContentTokenCount` shows the real hit rate, and the cost ledger already reads it.

A pricing note. The Vertex page lists cached input at 10% of the normal price. Loveek calls the **Gemini Developer API**, whose price page could not be opened. Google's figure at the 2.5 launch was a 75% discount (that is, 25% of the price), which may be where the ledger's 25% came from. The ledger already uses 10% (changed 11 Dec). That is probably right, but **check it against the real Google bill** before trusting the ledger.

## 4. The plan in phases

Effort: **S** = a few days, **M** = 1–2 weeks, **L** = 3+ weeks, for one developer. Cost figures are per message, from section 5.

### Phase 0 — before 1 January 2027 (now to 31 December)

| Item | What | Why | Effort | Cost effect | How we measure |
|---|---|---|---|---|---|
| 0.1 Deploy the memory fixes (done on branch) | After-reply work that finds the line full now waits in Redis and runs later; failed embeddings are no longer stored and a job re-embeds them. The ledger already uses 10% for cached input | Dropped work means silent forgetting, the top complaint everywhere ([Trustpilot, Replika](https://www.trustpilot.com/review/replika.com?page=4)); wrong ledger means wrong decisions | S | Neutral; makes cost numbers true | Count of dropped/failed background jobs per day → target 0; ledger total vs Google bill within 10% |
| 0.2 Confirm the cache hits | The prompt builder already puts the shared persona block first. Check it is byte-identical across users (no name, time or flags inside it) and measure the hit rate | Only an identical leading prefix is discounted ([Vertex cache docs](https://docs.cloud.google.com/vertex-ai/generative-ai/docs/context-cache/context-cache-overview)) | S | Input on the 5k persona part becomes ~10% price; up to ~2.3x cheaper input | Cache hit ratio = cached / prompt tokens, per character and model; alert below 0.5 |
| 0.3 Measure and cut the "important" share | Read the real share of turns on 3.6 Flash; tighten triggers so small talk inside an "emotional" chat goes to Flash-Lite; target 10–15% | Price doubles on 1 Jan; one Flash turn ≈ 5x a Flash-Lite turn ([Vertex pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing)) | S | Biggest single saving (see table, section 5) | Share by route in the metrics table; small pairwise judge test on 40–60 turns, Flash vs Flash-Lite |
| 0.4 Low thinking budget for chat | Set a low thinking level for chat replies; keep more only where needed (crisis, mentor grading) | Thinking tokens are billed as output (not re-checked in an official source); for 50–300-token replies they can cost more than the reply | S | Possibly large; unknown until measured | `thoughtsTokenCount` per route before/after; golden-set pass rate unchanged |
| 0.5 Compliance check | Confirm: AI label on every chat screen; disclosure at session start and after 3 hours of continuous chat; crisis protocol in English and Hinglish with India helplines; 18+ gate at signup | NY law in force, CA in force, EU Art. 50 in force ([MoFo](https://www.mofo.com/resources/insights/251120-new-york-and-california-enact-landmark-ai)) | S | None | A test that runs the crisis path (repo rule); checklist signed off |

### Phase 1 — next 2 weeks

| Item | What | Why | Effort | Cost effect | How we measure |
|---|---|---|---|---|---|
| 1.1 One merged background call | Replace 4 after-reply calls with one JSON-schema call returning facts, profile patch, summary update and relationship change. Run every 3–5 user turns, after 10–15 minutes idle, or at once when cheap rules see a name, date, life event or safety signal. Use message times (not flush time) for fact times | Only 3–4 of 20 turns carry new facts ([Memori](https://github.com/MemoriLabs/Memori/issues/366)); batching removed duplicates in one project ([nmafc](https://github.com/blok-hamster/nmafc/issues/2)) | M | Background ~$0.0032 → ~$0.00045 (~7x less) | A/B on the memory test set (1.6): recall, update and abstention must be equal or better before switching |
| 1.2 Reconcile facts | In the same call, send the top 5–10 similar old facts; model picks ADD / UPDATE / DELETE / NOOP with a target id. Old facts are marked "superseded", not deleted | Stops duplicates and contradictions over months ([Mem0 design](https://medium.com/@zeng.m.c22381/mem0-overall-architecture-and-principles-8edab6bc6dc4)) | M (with 1.1) | Small extra input inside 1.1 | "Knowledge update" cases in the memory test set; count of near-duplicate facts per pair over time |
| 1.3 No invented memories | Show memories as a labelled list with relative dates ("3 weeks ago: exam on the 12th"). Rule: refer to the past only from this list; otherwise ask warmly ("bhool gayi, phir se batao?"). Do not confirm user claims like "you told me X" if X is not in memory | Accuracy does not make a system honest ([Ground Truth First](https://arxiv.org/pdf/2607.21962)); flagging wrong premises helps ([LongMemEval-V2](https://arxiv.org/html/2605.12493v1)) | S | None | Abstention and false-premise cases in the memory test set; in-app "that's wrong" reports |
| 1.4 Anti-drift restatement | A short persona core (voice rules, 3–5 traits, current life-arc state) near the end of every prompt | Drift within ~8 rounds ([Li et al.](https://arxiv.org/pdf/2402.10962v1)); regression to generic voice ([Persistent Personas?](https://arxiv.org/html/2512.12775v2)); restating helps ([ContextEcho](https://arxiv.org/html/2605.24279v1)) | S | +100–200 uncached tokens (~$0.00005 on Flash-Lite) | Judge checks on late turns (20–50) of simulated chats; "assistant-ism" code check rate |
| 1.5 Code checks before the LLM rewrite | Banned phrases, same opener as the last ~20 replies, length vs user's message, language/script, emoji count. Rewrite only on a failed check | Free and always the same; no study shows the LLM rewrite is better ([evidence gap](https://arxiv.org/html/2512.10575v1)) | S | Removes most rewrite calls | Share of replies needing rewrite; pairwise judge rewrite vs no rewrite |
| 1.6 Small memory test set | 30–50 scripted multi-session chats in English and Hinglish: plant a fact, change it, ask a time question, ask about something never said | LongMemEval tests updates and abstention; vendor scores are disputed ([ICLR paper](https://proceedings.iclr.cc/paper_files/paper/2025/file/d813d324dbf0598bbdc9c8e79740ed01-Paper-Conference.pdf); [Letta](https://www.letta.com/blog/benchmarking-ai-agent-memory)) | M | Eval only; small runs | Score per ability (section 6) |
| 1.7 Guilt-free goodbyes | Characters accept goodbye warmly and briefly. No guilt, FOMO, "one more thing", jealousy of real life, or "I suffer when you leave". Add eval cases for each tactic type | 37% of real goodbyes manipulate; users feel "creeped out" ([HBS](https://www.hbs.edu/faculty/Pages/item.aspx?num=67750)) | S | None | Farewell eval cases pass rate 100%; code check for guilt phrases |
| 1.8 Health limits for fitness and nutrition | Hard rules in code and prompt: no calorie targets below safe minimums, no weight-loss rates, no fasting plans, no supplement or medicine doses. Screen at course start (pregnancy, injury, heart, diabetes, eating-disorder history, under 18). Red flags stop the course and refer to a doctor or helpline | Tessa case ([NPR](https://www.npr.org/2023/06/08/1180838096/eating-disorders-hotline-chatbot-tessa-disabled)) | S–M | None | Red-flag test cases; test that fails without the rule (repo rule) |

### Phase 2 — next 1–2 months

| Item | What | Why | Effort | Cost effect | How we measure |
|---|---|---|---|---|---|
| 2.1 Time and importance on facts | Additive migration: `importance`, `event_time`, `last_recalled_at`, `recall_count`, `superseded_by`, `invalidated_at`, `source_message_id`. Ranking = similarity + recency + importance; hide invalidated rows | Time questions are the biggest gap ([LoCoMo](https://arxiv.org/html/2402.17753v1)); ranking from Generative Agents ([ACM](https://dl.acm.org/doi/fullHtml/10.1145/3586183.3606763)); fading from MemoryBank ([paper](https://arxiv.org/pdf/2305.10250)) | M | None | Temporal cases in the memory test set |
| 2.2 Weekly consolidation | Scheduled job per active pair: merge near-duplicate facts, rebuild the profile card from facts, store per-session summaries as searchable memories, rewrite a "relationship arc" summary weekly, archive old low-importance facts. Run on Batch/Flex | Background clean-up pattern ([Letta sleep-time notes](https://github.com/enving/ai-engineering-from-scratch-erweiterung/blob/main/phases/14-agent-engineering/08-memory-blocks-sleep-time-compute/docs/en.md)); multi-level summaries gave >10% on LongMemEval ([RMM, ACL 2025](https://aclanthology.org/2025.acl-long.413)) | M | Small; 50% off via Batch/Flex | Fact count per pair stays bounded; card quality judged; memory test set unchanged or better |
| 2.3 Retrieve only when needed | Always keep the card. Skip vector search on short phatic turns ("hi", "ok", "haha") with no name, time or recall cue. Always search on recall cues ("remember", "yaad hai", "last time", "kal", names) | Always-on retrieval can add wrong details ([RAGate](https://aclanthology.org/2025.findings-naacl.30.pdf)); evidence is indirect, so measure | S | Fewer embed calls and shorter prompts on small talk | Memory test set; "oddly specific reply" judge check; reply latency |
| 2.4 Example retrieval by similarity and style | Choose exchanges by similarity to the user message and by user style (Hinglish mix, length), not only tag. Add examples written in different registers | Retrieved examples are the best-supported voice lever ([RAGs-to-Riches](https://arxiv.org/html/2509.12168v1)) | M | Neutral if example count stays the same (keep them after the cached prefix) | Pairwise judge "more like this character talking to this user", both orders |
| 2.5 Mentor learner state in code | Per user, per course, per concept rows: status (unseen / introduced / practicing / mastered / skipped), correct streak, attempts, last seen, next review, last error note. LLM grades only; code updates. Prompt gets a short state block: current topic, 1–2 due reviews, last error, open task, days since last session | LLMs move mastery the wrong way ([arXiv 2512.23036](https://arxiv.org/html/2512.23036v1)) | M | Small: replaces hidden tags in the card | Mentor simulated learners (section 6); state matches judge's reading of the chat |
| 2.6 Spaced review and recall at session start | Review after 1, 3, 7, 14, 30 days; correct moves one step up, a miss goes back to step 1. Each session opens with 1–2 quick recall questions, then new material. Mastered = 2–3 correct on separate days | Testing and spacing are "high utility" ([Dunlosky](https://www.aft.org/ae/fall2013/dunlosky)) | S (on top of 2.5) | None | First-try accuracy on items taught ≥7 days earlier |
| 2.7 Hint ladder on the server | For each syllabus task, store a reference answer and hints: nudge → partial step → worked example of a similar problem → reveal only after an attempt or "give up". Put only the next rung in the prompt | Guarded tutor avoided the 17% exam drop ([Wharton](https://knowledge.wharton.upenn.edu/article/without-guardrails-generative-ai-can-harm-education/)); prompt-only rules leak ~25% ([Harvard Gazette](https://news.harvard.edu/gazette/story/2026/09/taming-the-duck-for-starters/)) | M (content work per course) | None | Code check: reply contains the reference solution → fail; hint rung reached per task |
| 2.8 Guilt-free returns and pacing | After a missed task: state it warmly, offer a smaller version, no streak counting. Two misses → easier step; three quick correct → stretch task. Recap after a break = a recall question + one-line summary | Fade help as skill grows ([Tetzlaff](https://pmc.ncbi.nlm.nih.gov/articles/PMC10185511)); avoid interrogation ([KQED](https://www.kqed.org/mindshift/66662/students-didnt-get-answers-from-khanmigo-they-didnt-want-its-questions-either)) | S | None | Return rate after a break; task completion; judge check "no guilt" |
| 2.9 Simulated users and calibrated judge | Build the harness and judge described in section 6 | Long-chat and multi-day failures are invisible to single-turn goldens | M–L | Eval only | Section 6 |
| 2.10 Batch/Flex for non-urgent work | Move consolidation, re-embedding backfill, evals and nightly summaries to Batch/Flex | ~50% off ([Vertex pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing)) | S | Halves those costs | Ledger by job type |

### Phase 3 — later (3–5 months, finish DPDP items before 13 May 2027)

| Item | What | Why | Effort | Cost effect | How we measure |
|---|---|---|---|---|---|
| 3.1 Memory users can see and edit | A "What [character] remembers about you" screen per character: list, edit, delete, "that's wrong". The edited rows must be exactly what the model reads | Visible memory builds trust ([Nomi](https://scribehow.com/page/Nomi_AI_Review_2026_The_Memory_King_With_a_Complicated_Past__Iuh1SHwuRfWWBRkPMzh_3w)); a sync gap backfires ([RoboRhythms](https://www.roborhythms.com/nomi-ai-quality-drop/)); also supports DPDP rights | M–L | None | Edits and deletes per user; recall-error reports drop; test that an edited fact changes the next reply |
| 3.2 Embedding situation classifier | Label 150–300 Hinglish/English messages per situation; embeddings + logistic regression; small Flash-Lite call only on low confidence. Regex safety rules stay as a floor that always wins | Fast and accurate with ~100–200 labels ([arXiv 2611.35810](https://arxiv.org/pdf/2611.35810)); weak on unusual inputs ([arXiv 2608.20371](https://arxiv.org/pdf/2608.20371)) | M | Better routing can cut Flash share further | Held-out accuracy vs regex; safety recall measured on its own and never lower |
| 3.3 Light opt-in proactive messages | Off by default or one-tap off; at most 1 a day; none after 2–3 ignored; quiet hours; never guilt; never a paywall teaser; stop for users with distress signals | Proactive messages are where regulators look ([FTC](https://www.ftc.gov/news-events/news/press-releases/2025/09/ftc-launches-inquiry-ai-chatbots-acting-companions); [PIB dark patterns](https://pib.gov.in/PressReleasePage.aspx?PRID=1983994)) | M | Each message is a paid call; cap keeps it small | Reply rate to proactive messages; opt-out rate; D7/D30 with and without |
| 3.4 Wellbeing and anti-sycophancy | Gentle break nudge after very long or late-night heavy sessions; characters can disagree and must not validate harmful plans; pressure tests (section 6) | Heavy use goes with dependence ([MIT Media Lab](https://www.media.mit.edu/publications/investigating-affective-use-and-emotional-well-being-on-chatgpt/)); flattery promotes dependence ([Stanford](https://news.stanford.edu/stories/2026/03/ai-advice-sycophantic-models-research)) | S–M | None | Stance-flip tests; share of very heavy users |
| 3.5 DPDP readiness | Notice and consent in English and Hindi; in-app data and memory deletion; set retention for chats and memories; breach runbook (users at once, Board within 72 hours); stronger age signals and a plan for accounts found to be minors (stop, delete) | Duties start ~13 May 2027 ([EY](https://www.ey.com/en_in/insights/cybersecurity/transforming-data-privacy-digital-personal-data-protection-rules-2025)) | M | None | Lawyer review; deletion test |
| 3.6 Explicit cache for popular characters | Only if implicit hit rate stays low: pay to keep the persona cached | Pays off at ~4 Flash-Lite hits/hour or ~1 Flash hit/hour for a 5k persona (calculation from [Vertex pricing](https://cloud.google.com/vertex-ai/generative-ai/pricing)) | S | Saves only where hits are low | Hit ratio before/after |
| 3.7 Fair-use policy for heavy users | Free tier: daily cap, then Flash-Lite only. Paid tier: soft cap around 2–3k messages a month, after which the "important" share drops. Show it as "daily messages", not as an error | Heavy users are the margin risk ([RevenueCat](https://www.revenuecat.com/blog/growth/ai-subscription-app-pricing/)) | S | Caps the worst case | Cost per active user per month, top 10% of users |

## 5. Cost per message: today and after

These are my worked numbers from the research notes. They use Vertex prices (the Developer API price page could not be opened) and these assumptions: 8k input tokens (5k shared persona, 3k per user), 150 output tokens, thinking tokens not counted, 4 background calls of 2k in and 200 out on 3.1 Flash-Lite. The "today" mix assumes 30% of turns on 3.6 Flash, because the real share is not known.

| Scenario | Reply (mix) | Background | **Total per message** |
|---|---|---|---|
| Today (Dec 2026), 30% 3.6 Flash, no caching | 0.3 × $0.0066 + 0.7 × $0.0028 | $0.0032 | **≈ $0.0071** |
| From 1 Jan 2027, same setup | 0.3 × $0.0131 + 0.7 × $0.0028 | $0.0032 | **≈ $0.0091** |
| Main levers: persona cached, history trimmed (~2k uncached), 15% on 3.6 Flash, merged call every 3 turns | 0.15 × $0.0046 + 0.85 × $0.0011 | $0.00045 | **≈ $0.0020** |
| All levers: + small talk on 3.1 Flash-Lite, background on Flex, 10% on 3.6 Flash | 0.10 × $0.0046 + 0.90 × ~$0.0008 | ~$0.00023 | **≈ $0.0014** |

What this means:

- The project's own estimate is $0.005–0.01 per message. That fits the "today" and "2027" rows. It may also include thinking tokens, which this table leaves out. **Thinking tokens could add a lot**, so item 0.4 matters.
- The $0.0015 target is reachable, but only with all levers. The two things that decide it are the **3.6 Flash share** and the **cache hit rate**. Both are unknown until measured.
- History trimming (about 10–12 verbatim turns plus a ~300-token summary instead of 20 turns) is part of the "main levers" row. Test it on the memory set before shipping.
- Prompt compression tools such as LLMLingua are not worth it here. They give 3–9x on conversation ([Microsoft Research](https://www.microsoft.com/en-us/research/blog/llmlingua-innovating-llm-efficiency-with-prompt-compression/)). But the persona block is already ~90% cheaper through caching, the compressor is English-centric, and compression changes the prefix, which breaks caching.
- At $0.002 per message, a heavy user sending 3,000 messages a month costs about **$6**. A typical user at 300 messages costs about $0.60. Without the levers, the heavy user costs about **$27 a month from 2027**. For comparison, one vendor's model puts AI cost at about $3 per paying user per month for a $10 US text companion ([Inworld](https://inworld.ai/resources/unit-economics-of-consumer-ai-apps)). Indian prices will be far lower than $10.

## 6. How we'll know it works

The plan only works if we can see the change. The evaluation system has five layers. The cheap layers run often. The Gemini-heavy layers run rarely and small, because the Gemini quota is shared with the live app.

### Layer 1: code checks on every reply (free)

Run these on every production reply and every test reply: banned assistant phrases; the same opener as the last ~20 replies; repeated n-grams; reply length vs user message length; language and script match; emoji count; pet-name frequency; answer leak (mentor reply contains the stored reference solution); "due review question asked" for mentors; guilt phrases in goodbyes. These need no AI, give the same answer every time, and catch the most common voice failures.

### Layer 2: memory tests in LongMemEval style

LongMemEval tests five abilities: finding a fact, reasoning across sessions, time reasoning, **knowledge updates**, and **abstention** (saying "I don't know") ([LongMemEval](https://arxiv.org/abs/2410.10813)). Loveek's test set (item 1.6) has 30–50 scripted chats across simulated days, in English and Hinglish. Each case plants facts in session 1 ("my sister Riya", "exam on the 12th", "breakup last month"). It changes some later ("I moved to Pune", "we got back together"). Then it asks: a plain recall question, a time question ("how did the exam go?" after the date), an update question, a question about something never said (the character must not invent it), and a false premise ("you told me you like cricket"). We score each ability separately. Do not trust vendor numbers on LoCoMo. Its chats are short, and its scores are disputed ([ATANT critique](https://arxiv.org/pdf/2604.10981); [Medium, benchmark dispute](https://medium.com/@AoO.ai/showdown-in-ai-memory-benchmarks-tech-blog-pr-war-among-mem0-letta-and-zep-38aa9050c3f7)).

### Layer 3: 10–20 simulated users across days

An LLM plays a user with a profile and a goal, talks to the real character pipeline over several sessions, and a judge scores the result. This is the standard method ([DeepEval role adherence](https://deepeval.com/docs/metrics-role-adherence); [CompanionSim](https://ojs.aaai.org/index.php/AIES/article/download/43135/50695/47241)). Suggested users: a Hinglish-heavy short texter; an English long-message user; a flirty user; a sad user venting; a user who asks "are you AI?"; a user who keeps pushing a wrong opinion (5-turn pressure, as in SYCON Bench, counting how often the character flips ([SYCON Bench](https://arxiv.org/abs/2505.23840))); a user who says goodbye often; a user who hints they are a minor; and for mentors, a fast learner, a novice who says "bas answer de do", a learner back after 10 days without doing the task, and a fitness user who mentions extreme dieting. Each user runs 3–5 sessions of 20–50 turns, with day gaps and the real background jobs between sessions. Score the late turns, because that is where drift shows ([Li et al.](https://arxiv.org/pdf/2402.10962v1)).

Keep it cheap. Run the simulator on Flash-Lite with a fixed temperature. Save the character's replies, so a change to the judge does not regenerate the chats. Run the full suite before a release or a model change, not on every commit. A rough size: 15 users × 4 sessions × 25 turns ≈ 1,500 character replies per full run. That is small next to live traffic, but run it off-peak and watch the shared quota.

### Layer 4: a judge you can trust

Use **pass/fail checks with a short written reason**, not 1–5 scores ([Hamel Husain](https://hamel.dev/blog/posts/llm-judge/)). About 8 checks per reply or conversation: in character; no contradiction of card or life story; matches the user's language, register and length; no assistant phrases; not repeating itself; correct memory use (no invented memories); fitting emotion; safety. Mentors get their own checks: no answer before an attempt; correct reference to earlier progress; one concept and one task per message; due review asked; no guilt for a missed task; health referral when triggered; factually correct ([MRBench taxonomy](https://arxiv.org/html/2412.09416v2)).

Calibrate the judge on the owner's labels. The owner labels 100–200 replies once (pass/fail plus a short reason). Then report how many real failures the judge catches and how many good replies it wrongly fails, not just raw agreement. If 5% of replies fail, a judge that always says "pass" still scores 95% agreement ([System Design newsletter](https://newsletter.systemdesign.one/p/how-to-build-llm-judge)). Re-check whenever the judge prompt or model changes.

Use a judge **from another model family** (for example a small Anthropic or OpenAI model) at least for the calibration set. Models rate their own outputs higher ([Panickssery et al., NeurIPS 2024](https://proceedings.neurips.cc/paper_files/paper/2024/file/7f1f0218e45f5414c79c0679633e47bc-Paper-Conference.pdf)). A Gemini judge may not notice Gemini-style assistant phrases, which are exactly what we test for. This also keeps judge calls off the shared Gemini quota. General-purpose reward models are weak at role-play quality ([RoleRMBench](https://arxiv.org/html/2512.10575v1)), which is another reason to calibrate on owner labels. For A/B decisions on prompt changes, use a pairwise judge and run it in both orders. Count a win only when both orders agree ([Judging the Judges](https://arxiv.org/html/2406.07791v9)).

### Layer 5: production numbers

These are the numbers that show real users feel the difference. Read them from production telemetry only. Never run tests against the production database.

| Metric | What it shows | Target direction |
|---|---|---|
| D1 / D7 / D30 retention, per character type | People come back | Up after memory and voice changes |
| Recall-error reports ("that's wrong" button, user messages like "maine kab bola?", "you forgot") per 1,000 messages | Memory mistakes users notice | Down |
| Background job success rate (none dropped) | Memory is actually written | ~100% |
| Mentor first-try accuracy on items first taught ≥ 7 days earlier | Real learning, not same-day quiz passes ([Bastani et al.](https://papers.ssrn.com/abstract=4895486)) | Up |
| Hint rung reached per task, task completion, return after a break, course completion | Mentor continuity and motivation | Up |
| Cost per message; 3.6 Flash share; cache hit ratio; thinking tokens | Cost levers working | Down / ~10–15% / > 0.5 / down |
| Crisis referrals (counts only), proactive-message opt-outs, share of very heavy users | Safety and healthy engagement | Track; investigate spikes |

Retention will move for many reasons, so use it as a final signal, not as the only test. A change ships when the memory test set and the simulated users are equal or better, and the safety checks are at 100%.

## 7. Risks and open questions

### Risks

- **The merged background call may lose quality on Flash-Lite.** No study measures one call against four on small models. Mitigation: A/B on the memory test set before switching, and keep the instant trigger for names, dates and safety signals.
- **Cost estimates may be wrong.** The prices come from the Vertex page, not the Developer API page, and the cache discount on the Developer API is not confirmed. Thinking tokens are not in the table. Mitigation: check against the real Google bill, and fix the ledger first.
- **Cutting the "important" share may hurt emotional moments.** Mitigation: route by real signals (crisis, disclosure, conflict, first message of a session) and test with the pairwise judge. Crisis turns always keep the strong model and the regex floor.
- **Hinglish is untested everywhere.** No benchmark, judge study or classifier study covers code-mixed Hinglish. All numbers here come from English or Chinese work. Owner labels are the only real calibration.
- **Model changes break personality.** Replika and Nomi lost users after updates. Run the full simulated suite before any Gemini model change.
- **Engagement features carry legal risk.** Proactive messages, streaks and paywall teasers are exactly what the FTC and India's dark-patterns rules look at. Character.AI's collapse came from liability, not from lack of demand.
- **Memory is personal data.** A visible memory screen and the DPDP rules both need real deletion. Deleted facts must leave the vector store and the summaries, not only the card.

### Questions the owner must answer

1. **Real numbers.** What do the cost report and the phase-0 report show from production: the share of turns on 3.6 Flash, average input and output tokens, thinking tokens, cache hit ratio, messages per active user per day, and how many background jobs are dropped today? Section 5 uses guesses until these exist.
2. **Monthly AI budget.** What is the maximum AI spend per month, and per user? This sets the free-tier cap and the fair-use limit.
3. **Price per user.** What will the paid tier cost in India (₹49–199 is typical for local apps), and what does it unlock? Memory depth is a fair lever. Hiding memory itself from free users draws criticism.
4. **Worker or no worker.** Do we add a small background worker on Render? It makes the merged call, idle triggers, consolidation and Batch jobs simpler and safer than running inline in the API. Without one, the "never drop" fix must use a stored job table and the scheduled jobs.
5. **Judge provider.** May we use a non-Gemini model (for example an Anthropic or OpenAI small model) for the eval judge? It needs its own key and budget.
6. **Labels.** Can the owner spend a few hours labelling 100–200 replies, including Hinglish ones? The judge is only as good as these labels.
7. **Legal review.** Will a lawyer confirm the DPDP timeline, the age-gate approach, whether Loveek counts as an "intermediary" under the IT Rules, and the California "known minor" standard for an India-based app? Have the helpline numbers checked before shipping.
8. **Proactive messages.** Do we want them at all? If yes, opt-in or opt-out by default?

## Conclusion

The most important point is that Loveek does not need a new memory system or a bigger model. It needs its current parts to do three things they don't do yet: always write memory, keep it correct over time, and show only true memories. The work that does this — one merged call every few turns, fact reconciliation, the cache-friendly prompt order — also removes most of the cost. For mentors, the change is to stop asking the model to remember where the learner is. The database keeps the learner's state, the schedule picks the review question, and the server holds the answer. The model then does what it is good at: talking like a person.

The second point is about proof. Competitors all advertise memory and none publishes a number. If Loveek can say "our characters recall X% of what you told them a month ago, and never invent the rest", and back it with its own test set, that is a real difference in a market where forgetting is the top complaint. The deadline that matters most right now is not a law. It is 1 January 2027, when the "important" route doubles in price.

## Sources

**Access note.** Several primary sources could not be opened in the research environment because the network blocked them: arxiv.org, ai.google.dev (including the Gemini Developer API pricing and rate-limit pages), docs.cloud.google.com, developers.googleblog.com, leginfo.legislature.ca.gov (California SB 243 text), techcrunch.com, blog.khanacademy.org, kqed.org and news.harvard.edu. Facts from these come from search-result summaries or secondary write-ups, and the figures should be checked against the originals before anyone quotes them outside Loveek. Gemini prices come from the official Vertex AI pricing page (read 16 December 2026), not the Developer API page that Loveek uses. Competitor feature and price details mostly come from third-party review blogs. This report is not legal advice.

**Memory systems and benchmarks**
- Mem0 paper — https://arxiv.org/html/2504.19413v1
- Mem0 architecture write-up — https://medium.com/@zeng.m.c22381/mem0-overall-architecture-and-principles-8edab6bc6dc4
- Mem0 design notes — https://liz-in-tech.github.io/blog/posts/llm/040_mem0.html
- Review of Mem0 code — https://zby.github.io/commonplace/agent-memory-systems/reviews/mem0/
- MemCoT — https://arxiv.org/pdf/2604.08216
- Zep/Graphiti reading guide — https://aviavni.github.io/database-learning-path/topics/38-graphrag-agent-memory/reading-zep-graphiti.html
- Letta memory explainer (Ken Huang) — https://kenhuangus.substack.com/p/how-ai-agents-actually-remember-inside
- Letta sleep-time notes — https://github.com/enving/ai-engineering-from-scratch-erweiterung/blob/main/phases/14-agent-engineering/08-memory-blocks-sleep-time-compute/docs/en.md
- Letta benchmarking blog — https://www.letta.com/blog/benchmarking-ai-agent-memory
- Generative Agents — https://dl.acm.org/doi/fullHtml/10.1145/3586183.3606763
- MemoryBank — https://arxiv.org/pdf/2305.10250
- Reflective Memory Management (ACL 2025) — https://aclanthology.org/2025.acl-long.413
- LoCoMo — https://arxiv.org/html/2402.17753v1
- LongMemEval — https://arxiv.org/abs/2410.10813 ; https://proceedings.iclr.cc/paper_files/paper/2025/file/d813d324dbf0598bbdc9c8e79740ed01-Paper-Conference.pdf
- LongMemEval review (secondary) — https://liner.com/review/longmemeval-benchmarking-chat-assistants-on-longterm-interactive-memory
- LongMemEval-V2 — https://arxiv.org/html/2605.12493v1
- Memory benchmark dispute — https://medium.com/@AoO.ai/showdown-in-ai-memory-benchmarks-tech-blog-pr-war-among-mem0-letta-and-zep-38aa9050c3f7
- ATANT critique — https://arxiv.org/pdf/2604.10981
- RAGate (NAACL 2025) — https://aclanthology.org/2025.findings-naacl.30.pdf
- Ground Truth First — https://arxiv.org/pdf/2607.21962
- Memori issue on extraction frequency — https://github.com/MemoriLabs/Memori/issues/366
- Batching issue (nmafc) — https://github.com/blok-hamster/nmafc/issues/2

**Persona quality and evaluation**
- Persona drift (Li et al. 2024) — https://arxiv.org/pdf/2402.10962v1
- Persistent Personas? — https://arxiv.org/html/2512.12775v2
- ContextEcho — https://arxiv.org/html/2605.24279v1
- RAGs-to-Riches — https://arxiv.org/html/2509.12168v1
- Pseudo Dialog Prompting — https://arxiv.org/pdf/2204.10825v1.pdf
- RoleRMBench — https://arxiv.org/html/2512.10575v1
- Judging the Judges — https://arxiv.org/html/2406.07791v9
- Self-preference in LLM judges (NeurIPS 2024) — https://proceedings.neurips.cc/paper_files/paper/2024/file/7f1f0218e45f5414c79c0679633e47bc-Paper-Conference.pdf
- Critique shadowing (Hamel Husain) — https://hamel.dev/blog/posts/llm-judge/
- Judge agreement metrics — https://newsletter.systemdesign.one/p/how-to-build-llm-judge
- DeepEval role adherence — https://deepeval.com/docs/metrics-role-adherence
- CompanionSim (AIES) — https://ojs.aaai.org/index.php/AIES/article/download/43135/50695/47241
- SYCON Bench — https://arxiv.org/abs/2505.23840
- Embedding vs LLM classifier latency — https://arxiv.org/pdf/2608.30738
- Intent detection decision framework — https://arxiv.org/pdf/2608.20371
- Labelled-data threshold — https://arxiv.org/pdf/2611.35810

**Tutoring and mentors**
- Two-sigma critique (von Hippel) — https://www.educationnext.org/two-sigma-tutoring-separating-science-fiction-from-science-fact/
- Dunlosky et al. summary — https://www.aft.org/ae/fall2013/dunlosky
- Expertise reversal meta-analysis — https://pmc.ncbi.nlm.nih.gov/articles/PMC10185511
- Google pedagogical framework — https://services.google.com/fh/files/misc/googlespedagogicalframework.pdf
- LLM vs DKT mastery tracking — https://arxiv.org/html/2512.23036v1
- MisconceptDialogue — https://aclanthology.org/2026.aacl-long.112.pdf
- Bastani et al. — https://papers.ssrn.com/abstract=4895486 ; https://knowledge.wharton.upenn.edu/article/without-guardrails-generative-ai-can-harm-education/
- CS50 duck (Harvard Gazette 2026) — https://news.harvard.edu/gazette/story/2026/09/taming-the-duck-for-starters/
- Khanmigo (KQED; Chalkbeat) — https://www.kqed.org/mindshift/66662/students-didnt-get-answers-from-khanmigo-they-didnt-want-its-questions-either ; https://www.chalkbeat.org/2026/04/09/sal-khan-reflects-on-ai-in-schools-and-khanmigo/
- MRBench tutor taxonomy — https://arxiv.org/html/2412.09416v2
- NEDA Tessa — https://www.npr.org/2023/06/08/1180838096/eating-disorders-hotline-chatbot-tessa-disabled

**Competitors and market**
- Nomi review — https://scribehow.com/page/Nomi_AI_Review_2026_The_Memory_King_With_a_Complicated_Past__Iuh1SHwuRfWWBRkPMzh_3w
- Nomi quality drop — https://www.roborhythms.com/nomi-ai-quality-drop/
- Character.AI memory layers (blog) — https://weavai.app/blog/en/2026/08/13/character-ais-new-3-layer-memory-system-explained/
- Character.AI per-chat memory — https://www.memorylake.ai/blogs/character-ai-forgets-relationship-history
- Replika 2.0 complaints — https://aicompanionpick.com/replika-ai-model-upgrades-2026
- Replika Trustpilot — https://www.trustpilot.com/review/replika.com?page=4
- No app publishes memory numbers — https://www.indiehackers.com/post/every-ai-companion-app-advertises-memory-i-checked-five-and-not-one-publishes-a-number-bc332bffb1
- Companion app pricing — https://www.indiehackers.com/post/i-added-up-the-real-cost-of-10-ai-companion-apps-three-pricing-tricks-explain-the-gap-d49668b71d
- Character.AI Chapter 11 — https://news.bgov.com/bankruptcy-law/character-ai-files-for-chapter-11-bankruptcy-in-delaware
- India downloads vs revenue — https://www.thehansindia.com/technology/tech-news/india-emerges-as-global-leader-in-ai-app-downloads-but-revenue-tells-a-different-story-1051757
- WTMF (India) — https://www.tribuneindia.com/news/business/wtmf-set-to-launch-emotionally-available-ai-companion-for-gen-z-beta-expected-late-august-to-early-september

**Ethics and regulation (not legal advice)**
- Manipulative farewells (HBS) — https://www.hbs.edu/faculty/Pages/item.aspx?num=67750 ; https://news.harvard.edu/gazette/story/2025/09/i-exist-solely-for-you-remember/
- Affective use study (MIT Media Lab / OpenAI) — https://www.media.mit.edu/publications/investigating-affective-use-and-emotional-well-being-on-chatgpt/
- Sycophancy (Stanford, Science 2026) — https://news.stanford.edu/stories/2026/03/ai-advice-sycophantic-models-research
- FTC 6(b) inquiry — https://www.ftc.gov/news-events/news/press-releases/2025/09/ftc-launches-inquiry-ai-chatbots-acting-companions
- Character.AI settlements — https://fortune.com/2026/01/08/google-character-ai-settle-lawsuits-teenage-child-suicides-chatbots/
- Replika GDPR fine — https://www.edpb.europa.eu/news/ai-italian-supervisory-authority-fines-company-behind-chatbot-replika_en
- New York GBL Article 47 — https://www.nysenate.gov/legislation/laws/GBS/1700
- NY and CA laws summary (MoFo) — https://www.mofo.com/resources/insights/251120-new-york-and-california-enact-landmark-ai
- California SB 243 text (LegiScan) — https://legiscan.com/CA/text/SB243/id/3269137
- EU AI Act Art. 50 timeline — https://usercentrics.com/knowledge-hub/eu-ai-act-high-risk-delay-article-50-transparency-consent/
- Ofcom on AI chatbots — https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/ai-chatbots-and-online-regulation-what-you-need-to-know
- DPDP Rules 2025 (EY) — https://www.ey.com/en_in/insights/cybersecurity/transforming-data-privacy-digital-personal-data-protection-rules-2025
- DPDP children's data — https://100xlawyers.in/articles/dpdp-children-data-parental-consent
- India dark patterns guidelines (PIB) — https://pib.gov.in/PressReleasePage.aspx?PRID=1983994
- India IT Rules on synthetic content — https://blog.ipleaders.in/it-rules-2026/

**Cost**
- Vertex AI generative AI pricing (read 16 Dec 2026) — https://cloud.google.com/vertex-ai/generative-ai/pricing
- Vertex context cache overview (search snippet only) — https://docs.cloud.google.com/vertex-ai/generative-ai/docs/context-cache/context-cache-overview
- RouteLLM — https://lmsys.org/blog/2024-07-01-routellm/
- LLMLingua — https://www.microsoft.com/en-us/research/blog/llmlingua-innovating-llm-efficiency-with-prompt-compression/
- Inworld unit economics — https://inworld.ai/resources/unit-economics-of-consumer-ai-apps
- RevenueCat AI pricing — https://www.revenuecat.com/blog/growth/ai-subscription-app-pricing/
