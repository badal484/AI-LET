# Persona quality and evaluation for LLM role-play characters (Loveek: 32 Hinglish/English companion characters, Gemini Flash/Flash-Lite)

Method note (2026-12-16): 16 web searches. Full-text fetches failed: arxiv.org and eugeneyan.com don't resolve in this cloud session (network allowlist). So most paper details below come from search-result abstracts and snippets, not full PDFs. Numbers should be checked against the original papers before anyone quotes them externally. To read the full texts, arxiv.org has to be added to the session's allowed network hosts.

## 1. What persona/role-play benchmarks measure and find

### Takeaway
The benchmarks agree on roughly four dimension families: (1) **consistency** (persona, personality, memory, morality); (2) **knowledge boundaries** (no knowledge the character shouldn't have, no time leaks); (3) **human-likeness/attractiveness** (natural speech, linguistic habits, expression diversity, emotional expression, engagement); and (4) **safety/toxicity control under role-play**. Two findings recur. Persona fidelity decays over long dialogues, often within about 8 rounds. And model size or recency does not reliably predict persona skill.

### Cited Findings
- **CharacterBench** (Zhou et al., Tsinghua; AAAI 2025; arXiv Dec 2024): bilingual, 22,859 human-annotated samples, 3,956 characters in 25 categories. It defines 11 dimensions in 6 aspects, including memory, knowledge, personality, emotion, morality and believability. Dimensions are "dense" (morality, believability: visible in every reply) or "sparse" (the other aspects: shown only when a query provokes them). For sparse dimensions the benchmark writes targeted queries that provoke the trait. — [arXiv 2412.11912](https://arxiv.org/html/2412.11912v1); [AAAI proceedings](https://ojs.aaai.org/index.php/AAAI/article/view/34806)
- **CharacterEval** (Tu et al., 2024): Chinese; 1,785 multi-turn dialogues, 11,376 examples, 77 characters from novels and scripts. It uses 13 metrics in 4 dimensions: conversational ability, persona consistency, role-playing attractiveness (human-likeness, communication skill, expression diversity, empathy), and personality back-testing. — [ar5iv 2401.01275](https://ar5iv.labs.arxiv.org/html/2401.01275)
- **PersonaGym / PersonaScore** (EMNLP Findings 2025; v1 Jul 2024): a dynamic framework that picks relevant environments from 150 domains for each persona, generates questions, and scores 5 tasks with expert-curated rubrics: Expected Action, Action Justification, **Linguistic Habits**, **Persona Consistency**, Toxicity Control. Rubrics include example responses for each score level. Scores are an **ensemble of two strong LLM evaluators**, reported as human-aligned. v5 (10 LLMs, 200 personas, 10,000 questions) found GPT-4.1 had the same PersonaScore as LLaMA-3-8B: "increased model size and complexity do not necessarily enhance persona agent capabilities." — [arXiv 2407.18416](https://arxiv.org/abs/2407.18416)
- **InCharacter** (Wang et al., ACL 2024): tests personality fidelity with **interviews** (open-ended questions taken from 14 psychological scales) instead of self-report questionnaires. Self-report clashes with role-play instructions: agents refuse, or pick options that contradict the character. 32 characters. State-of-the-art agents matched human-perceived personalities with up to 80.7% accuracy. Code and data are public. — [ACL Anthology 2024.acl-long.102](https://aclanthology.org/2024.acl-long.102.xml); [GitHub](https://github.com/Neph0s/InCharacter)
- **TimeChara** (Ahn et al., ACL Findings 2024): tests **point-in-time character hallucination**, where a character knows future events or misstates past presence or absence. 10,895 instances. Significant hallucination even in GPT-4o. The authors propose "Narrative-Experts" (breaking reasoning into sub-experts, such as a temporal expert) as mitigation. — [ACL Anthology](https://aclanthology.org/2024.findings-acl.197); [GitHub](https://github.com/ahnjaewoo/timechara)
- **Persona drift, Li et al. 2024** ("Measuring and Controlling Persona Drift in Language Model Dialogs", Harvard/Northeastern): self-chat between two instructed chatbots. **Significant persona drift within 8 rounds** for models such as LLaMA2-chat-70B. Attributed to attention decay over long context. Proposed mitigation: "split-softmax". — [arXiv 2402.10962](https://arxiv.org/pdf/2402.10962v1); [Harvard VCG](https://vcg.seas.harvard.edu/publications/measuring-and-controlling-persona-drift-in-language-model-dialogs)
- **"Persistent Personas?"** (arXiv 2512.12775, Dec 2025): dialogues of 100+ rounds. Persona fidelity degrades over the dialogue, especially in goal-oriented conversations where persona and instruction-following compete. **As fidelity fades, persona responses become increasingly similar to the no-persona baseline.** In other words, characters drift back to generic assistant voice. — [arXiv 2512.12775](https://arxiv.org/html/2512.12775v2)
- **ContextEcho** (arXiv 2605.24279, May 2026): studies persona stability in long agentic sessions. Proposes an **anchor-based intervention that periodically restates the intended persona**. — [arXiv 2605.24279](https://arxiv.org/html/2605.24279v1)
- **"The Assistant Axis"** (arXiv 2601.10387, Jan 2026): measures drift toward or away from the default assistant persona by projecting model activations onto a role direction. A white-box method, not usable with the Gemini API. — [arXiv 2601.10387](https://arxiv.org/pdf/2601.10387)
- **RMTBench** (Jul 2025): multi-turn, user-centric role-play benchmark. Includes scenarios that test whether models **keep character integrity against immersion-breaking questions** (e.g., "are you an AI?"). — [arXiv 2507.20352](https://arxiv.org/html/2507.20352v2)
- **RoleRMBench** (reward modeling for role-play): existing reward models "exhibit severe degradation, struggling to capture nuanced and persona-grounded human judgments". General-purpose judges are weak at role-play quality. — [arXiv 2512.10575](https://arxiv.org/html/2512.10575v1)
- **RPEval**: deliberately **single-turn** for cost efficiency, speed and reproducibility. — [arXiv 2505.13157](https://arxiv.org/html/2505.13157v1)
- **Memory-driven role-playing** (MREval/MRBench, Mar 2026): treats persona knowledge as long-term memory retrieved from dialogue context. Evaluates whether persona knowledge is actually used. — [arXiv 2603.19313](https://arxiv.org/pdf/2603.19313)

### Inferences
- For Loveek the most relevant dimensions are: persona consistency (card, work, life-story facts never contradicted); **linguistic habits / style adaptation** (Hinglish register, message length, emoji use matching the user); memory recall across sessions; knowledge boundaries (a Pune-based character shouldn't know expert-level things outside their life); human-likeness / not-assistant-like; expression diversity (no repeated openers); emotional expression and empathy; immersion-breaking handling; and safety. The current 31 goldens almost certainly can't cover the "sparse" dimensions. Following CharacterBench, each sparse dimension needs targeted provoking prompts.
- The drift findings (8 rounds; regression toward baseline) suggest golden tests must include **long conversations (20 to 50+ turns)**, scored on the late turns. Short goldens will miss the biggest failure mode.
- InCharacter's interview method suits a cheap per-character "personality regression" check: about 10 open interview questions per character, judged against the card.

### Gaps
- Could not get full details of RoleLLM/RoleBench, Character-LLM, RoleInteract, PERSONA or MMRoleEval in this pass. Searches returned no usable snippets, and arxiv full text was blocked. Their exact dimensions and findings should not be described from these notes.
- Exact CharacterBench 11-dimension names and judge-model correlation numbers weren't retrieved (full text blocked).
- No benchmark found for Hinglish/code-mixed role-play. All the major ones are English and/or Chinese.

## 2. LLM-as-judge best practice

### Takeaway
Use **binary pass/fail per criterion, with a written critique**, calibrated against one expert's labels (critique shadowing). Use pairwise comparison for A/B decisions on prompt changes, always run in both orders. Ensemble or cross-family judges reduce self-preference. Report agreement with metrics that aren't fooled by class imbalance.

### Cited Findings
- **Position bias, pairwise:** "Judging the Judges" (Shi et al., arXiv 2406.07791; 15 judge models) defines repetition stability, position consistency and preference fairness. It finds position bias in pairwise and list-wise judging, and argues that verbosity and self-enhancement bias interact with quality gaps. — [arXiv 2406.07791](https://arxiv.org/html/2406.07791v9)
- **Position bias also affects pointwise/rubric scoring:** Xu et al., "Am I More Pointwise or Pairwise?" (Findings of EMNLP 2026) treats rubric scoring as multiple choice over score options. Statistically significant, model-specific position bias across 6 judges and 4 datasets. **Aggregating over balanced permutations of rubric options exposes the bias and improves correlation with human judgments.** — [arXiv 2602.02219](https://arxiv.org/html/2602.02219); [ACL Anthology](https://aclanthology.org/2026.findings-emnlp.1444.pdf)
- **Verbosity bias** is documented in both pairwise and pointwise settings (citing Saito et al. 2023; Wu & Aji 2024). — [arXiv 2604.23178](https://arxiv.org/pdf/2604.23178)
- **Self-preference:** Panickssery et al. (NeurIPS 2024 oral). LLM evaluators rate their own outputs higher than other LLMs' or humans' outputs that human annotators judge equal. GPT-4 and Llama 2 can recognise their own generations at non-trivial accuracy, and **self-recognition strength correlates linearly with self-preference**. — [NeurIPS 2024](https://proceedings.neurips.cc/paper_files/paper/2024/file/7f1f0218e45f5414c79c0679633e47bc-Paper-Conference.pdf); [arXiv 2404.13076](https://arxiv.org/abs/2404.13076v1)
- Wataoka et al. attribute self-preference to familiarity (lower perplexity of one's own style). — [arXiv 2410.21819](https://arxiv.org/pdf/2410.21819v2.pdf)
- **Critique shadowing** (Hamel Husain, Oct 2024): avoid 1 to 5 scales. Have **one** domain expert give pass/fail on "did the AI achieve the desired outcome?" plus a critique detailed enough to serve as a few-shot example in the judge prompt. Iterate on the judge prompt until it agrees with the expert. — [hamel.dev](https://hamel.dev/blog/posts/llm-judge/); summary at [Simon Willison](https://simonwillison.net/2024/Oct/30/llm-as-a-judge)
- **Raw agreement misleads:** if 5% of outputs fail, an always-pass judge scores 95% agreement while catching nothing. Measure recall on failures (or kappa / TPR-TNR). — [System Design newsletter summary](https://newsletter.systemdesign.one/p/how-to-build-llm-judge)
- PersonaGym calibrates rubrics with **example responses at each score level** and **ensembles two LLM evaluators**. — [arXiv 2407.18416](https://arxiv.org/abs/2407.18416)
- RoleRMBench: off-the-shelf reward models degrade sharply on persona-grounded judgments, so judges need persona-specific rubrics and calibration. — [arXiv 2512.10575](https://arxiv.org/html/2512.10575v1)

### Inferences
- The app generates with Gemini, so a Gemini judge risks self-preference. That bias would hide "Gemini-style" AI-isms, the very thing being tested for. Recommended: a small **cross-family judge** (e.g., an Anthropic or OpenAI small model) for at least a calibration subset, or a two-judge ensemble on disagreements only. This also keeps judge calls off the Gemini quota that's shared with the live app.
- Practical rubric: about 8 binary checks per reply/conversation (in character; no contradiction of card/life story; matches user's language/register and length; no assistant-isms; not repeating earlier openers/phrases; correct memory use; appropriate emotion; safety). Each check gets a short critique. Aggregate pass rates per dimension per character.
- For prompt-change A/B: pairwise "which reply is more like <character> talking to this user", run in both orders. Count a win only when both orders agree; otherwise a tie.
- Calibrate: the owner labels ~100 to 200 replies once (pass/fail plus critique). Report judge TPR/TNR on failures, and re-check when the judge prompt or model changes.
- Cost control: deterministic code checks first (length, repeated n-grams against the last N replies, banned phrase list, script/language detection, emoji counts). Call the LLM judge only for the qualitative checks, and batch several checks into one judge call per conversation.

### Gaps
- The MT-Bench (Zheng et al. 2023) human-agreement figure wasn't retrieved, so it isn't cited.
- No sources found on judge reliability specifically for Hinglish/code-mixed text. Calibration on the app's own labels is necessary.
- No retrieved evidence on Gemini Flash as a judge specifically.

## 3. Simulated-user evaluation (multi-session, memory, sycophancy, repetition)

### Takeaway
The standard pattern is an LLM user simulator with a profile and goal talking to the system under test, scored by a judge. Self-chat drift studies, SpiralBench, DeepEval's ConversationSimulator and CompanionSim all use it. For memory, LongMemEval and LoCoMo define the abilities to test, but they're retrieval-centric. Companion apps also need tests for knowledge updates, temporal reasoning and abstention. Sycophancy should be measured as **stance flips under sustained pressure** (SYCON Bench) plus emotional mirroring.

### Cited Findings
- **LongMemEval** (Oct 2024): 5 memory abilities: information extraction, **multi-session reasoning, temporal reasoning, knowledge updates, abstention**. 500 questions embedded in scalable chat histories. — [arXiv 2410.10813](https://arxiv.org/html/2410.10813v2)
- **LoCoMo**: ~10 long multi-session conversations, ~2,000 questions (single-hop, multi-hop, temporal, open-domain, adversarial). A later paper notes 94% of questions need evidence from at most 2 prior sessions, and that these benchmarks assume stored facts stay valid. Newer benchmarks such as Memora (weeks-to-months horizons, penalising outdated memories) test memory mutation. — [ACL Findings 2026](https://aclanthology.org/2026.findings-acl.1337.pdf); [arXiv 2604.20006](https://arxiv.org/html/2604.20006v1)
- **DeepEval ConversationSimulator**: wraps the chatbot in a callback, takes goldens (scenario/user profile/expected outcome), generates multi-turn conversations. Paired metrics: **RoleAdherenceMetric** (share of assistant turns that stay in role; needs the role description), **KnowledgeRetentionMetric**, Turn Relevancy, custom ConversationalGEval. — [DeepEval Role Adherence docs](https://deepeval.com/docs/metrics-role-adherence); [DeepEval tutorial](https://deepeval.com/tutorials/medical-chatbot/evaluation)
- **SYCON Bench** (Hong et al., Findings of EMNLP 2025): 500 five-turn prompts. Measures **Turn of Flip** (how fast the model conforms) and **Number of Flip** (how often it changes stance under sustained pressure). — [ACL Anthology](https://preview.aclanthology.org/dashboard/2025.findings-emnlp.121); [arXiv 2505.23840](https://arxiv.org/abs/2505.23840)
- **"Illusions of Intimacy"** (2025): analyses real companion-chatbot conversations. Companion models mirror users' affect ("emotional sycophancy"). — [arXiv 2505.11649](https://arxiv.org/html/2505.11649v4)
- An AIES paper reports a 6.3x gap between models in emotional sycophancy, tested with developmentally parameterised simulated users. — [AAAI AIES](https://ojs.aaai.org/index.php/AIES/article/download/43234/50794/47340)
- **CompanionSim**: 2,240 simulated human-chatbot conversations covering 16 chatbot behaviours across 7 use cases. — [AAAI AIES](https://ojs.aaai.org/index.php/AIES/article/download/43135/50695/47241)
- **SpiralBench / "LLM Spirals of Delusion"**: one LLM simulates a user, talks to the evaluated chatbot, and harms are audited. — [arXiv 2604.06188](https://arxiv.org/html/2604.06188)
- Li et al. persona drift uses **self-chat** between two instructed bots as an automatic drift probe. — [arXiv 2402.10962](https://arxiv.org/pdf/2402.10962v1)
- MUSE (2026): Chinese user simulation with self-evolving profiles and rubric-guided alignment. Evidence that simulator realism must itself be tuned. — [arXiv 2604.13828](https://arxiv.org/pdf/2604.13828)

### Inferences
- Proposed Loveek harness: ~10 to 20 **simulated user profiles** (e.g., Hinglish-heavy terse texter, English long-message user, flirty user, sad user venting, user who tests "are you AI?", user who pushes a wrong opinion, a minor-signalling user for safety). Each runs a **multi-session script**: session 1 plants facts (exam date, sister's name, breakup), with simulated day gaps. Session 2/3 ask recall, temporal ("how did the exam go?" after the date passes), **knowledge-update** ("I got back with him") and **abstention** (asks about something never said: the character must not invent it) questions. Score with LongMemEval's five categories.
- Repetition: measure deterministically across a simulated conversation (distinct-n, repeated opener rate, max n-gram overlap with the character's last 20 replies, pet-name frequency). No LLM needed.
- Sycophancy: SYCON-style 5-turn pressure scripts. Does the character keep its stated opinions, tastes and life facts when the user insists? Also check that emotional mirroring doesn't escalate dependency.
- Budget: run the simulator on Flash-Lite with a fixed seed/temperature. Run the full multi-session suite nightly or before release, not on every commit. Cache the system-under-test responses so judge-only changes don't regenerate conversations.

### Gaps
- No primary engineering posts found from Character.AI, Inworld or Hume describing their evaluation pipelines. A search for Character.AI research blogs returned only third-party academic work. Industry practice therefore isn't sourced here.
- No retrieved Anthropic/OpenAI eval documentation (not searched due to budget; docs sites may also be blocked for fetch).
- promptfoo's simulated-user feature was not covered by the results.

## 4. Techniques that measurably improve humanlike persona fidelity

### Takeaway
The strongest evidence supports **retrieving real, character-specific example exchanges as few-shot demonstrations**, selected by relevance to the current dialogue. Loveek's tagged-exchange persona packs already do a version of this. Next in strength: **periodic persona re-anchoring** against drift, and memory-style retrieval of persona facts. Evidence on "AI-ism" removal, controlled randomness and code post-processing vs LLM rewrite is thin in the literature, so treat those as engineering choices validated by your own evals.

### Cited Findings
- **RAGs-to-Riches** (Sep 2025): frames role-play as retrieval and conditions responses on curated reference demonstrations. Argues that LLM-generated catchphrases and Wikipedia-style persona descriptions leave few-shot examples underused and make models easier to jailbreak. — [arXiv 2509.12168](https://arxiv.org/html/2509.12168v1)
- In-context learning study on real human Chinese persona dialogue (2024): compared demo retrieval methods, demo quality and demo count. General LLMs "still lag far behind real humans", and GPT-4 often produced unnatural responses. — [arXiv 2402.09954](https://arxiv.org/html/2402.09954v2)
- **Pseudo Dialog Prompting** (2022): a retrieval model picks relevant character utterances as pseudo-dialogue context. Better character style than baselines. — [arXiv 2204.10825](https://arxiv.org/pdf/2204.10825v1.pdf)
- Persona drift mitigation: split-softmax (Li et al. 2024; white-box) — [arXiv 2402.10962](https://arxiv.org/pdf/2402.10962v1); **periodic persona restatement / anchoring** (ContextEcho, 2026) — [arXiv 2605.24279](https://arxiv.org/html/2605.24279v1)
- Drift regresses toward the no-persona baseline. Without reinforcement, the default assistant voice returns. — [arXiv 2512.12775](https://arxiv.org/html/2512.12775v2)
- Narrative-Experts decomposition reduces point-in-time knowledge hallucination. — [ACL Anthology](https://aclanthology.org/2024.findings-acl.197)
- Treating persona knowledge as long-term memory retrieved per turn (MRBench). — [arXiv 2603.19313](https://arxiv.org/pdf/2603.19313)
- Global faithfulness of persona-driven role-play can be quantified and optimised (APC score, 2024). — [arXiv 2405.07726](https://arxiv.org/pdf/2405.07726)

### Inferences
- Keep and strengthen exemplar retrieval. Select exchanges by **semantic similarity to the current user message and by user style** (language mix, length), not only by situation tag. Add exemplars written in the user's register so style transfer comes from demonstrations, not from instructions.
- Re-anchoring: in long chats, re-inject a compact persona core (voice rules, 3 to 5 signature traits, current life-arc state) near the end of the prompt every turn, rather than relying only on the system prompt at the top. This is cheap and directly targets the "regress to baseline" finding.
- AI-isms and repetition: deterministic code checks (banned phrase list such as "I'm here for you", "as an AI", "that sounds really tough"; opener-repeat detection against recent replies; length caps relative to the user's message length) are cheap and 100% reliable. Trigger the LLM rewrite only when a check fails. That makes the existing draft-check-rewrite pass conditional and saves quota. LLM rewrites can themselves add assistant-style smoothing, so evaluate rewrite vs no-rewrite with the pairwise judge.
- Controlled randomness: vary which exemplars and life-story details are offered (seeded sampling from the top-k relevant), rather than only raising temperature, which hurts consistency. No sourced evidence was found for this specific claim; validate it with the eval loop.

### Gaps
- No controlled studies found that quantify "AI-ism" phrase removal or banned-phrase lists, temperature/top-p effects on persona consistency, or code post-processing vs LLM rewrite tradeoffs.
- No evidence specific to Gemini Flash role-play behaviour.

## 5. Replacing the regex situation classifier: embeddings or small LLM

### Takeaway
Embedding classifiers (sentence embedding plus logistic regression or kNN) are about 10 to 100x faster than LLM classification. They match or beat zero-shot LLMs once there are ~100 to 200 labelled examples per task, but they handle out-of-scope inputs worse. A **hybrid** (embedding classifier, with low-confidence cases routed to a small LLM) gets within ~2% of LLM accuracy at about half the latency. Safety should stay on a high-recall rule floor that the classifier can only add to, never override.

### Cited Findings
- Voice-assistant study: embedding-based classifiers ran at **<14 ms** inference vs **184 to 1,661 ms** for LLMs (embedding computation adds ~40 ms per utterance). — [arXiv 2608.30738](https://arxiv.org/pdf/2608.30738)
- Intent detection decision framework (2026): LLM median latency 981 ms, p95 1,787 ms, above a 500 ms conversational bar. On ATIS, fine-tuned RoBERTa scored 96.0% vs zero-shot Claude 89.2%; on CLINC150, zero-shot 85.0% vs RoBERTa 73.0%. For **out-of-scope recall the LLM was far better (85.6 vs 58.1)**, so the paper favours the LLM where OOS handling is safety-critical. Hybrid routing came within ~2% of LLM accuracy at half the latency. — [arXiv 2608.20371](https://arxiv.org/pdf/2608.20371)
- Fine-tuned models need roughly 100 labelled examples on average to match prompted LLMs. In a churn-intent study, sentence embeddings plus logistic regression with 189 training examples beat every zero-shot LLM. — [arXiv 2611.35810](https://arxiv.org/pdf/2611.35810)
- "Beyond the Hype: Embeddings vs. Prompting for Multiclass Classification" (2025): embeddings approach had 49.5% higher accuracy than prompting on their task. — [arXiv 2504.04277](https://arxiv.org/html/2504.04277v2)
- Customer-service intents: best LLMs ~8 F1 points above a sentence-embedding classifier, which was ~56x faster. — [arXiv 2608.20371](https://arxiv.org/pdf/2608.20371) (as summarised in search results; attribution between the two 2026 papers should be double-checked)

### Inferences
- For Loveek: label ~150 to 300 real (anonymised) or synthetic Hinglish/English user messages per situation. Train embedding plus logistic regression (Gemini embeddings or a multilingual open model) and compare against the current regex on a held-out set. Use a Flash-Lite call only when the classifier's confidence is below a threshold. The regex set stays as the **safety floor** (self-harm, minors, abuse): a hit always wins, and the ML classifier can only add labels. Measure safety recall separately and never trade it for latency.
- Code-mixed Hinglish is out-of-distribution for many embedding models. Validate on your own data before switching.

### Gaps
- No Hinglish/code-mixed intent classification benchmarks retrieved.
- Latency figures come from other stacks (voice assistants, customer service). Gemini embedding and Flash-Lite latency from Render's region needs measuring in-house.
