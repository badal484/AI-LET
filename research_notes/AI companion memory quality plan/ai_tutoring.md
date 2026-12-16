# AI tutors and mentors that teach over many sessions

Research context: design guidance for Loveek "mentor" characters that teach fixed courses (coding, fitness, nutrition,
creator growth, freelancing, spoken English, habits) over weeks, in Hinglish chat. Current design: fixed syllabus, hidden
progress tags (topics covered, quiz asked, passed, skip, level), one task at a time with follow-up, project memory, recap
after a break.

Access note: arxiv.org, blog.khanacademy.org, kqed.org and news.harvard.edu could not be fetched from this session
(blocked by the network allowlist), so findings from those come from search-result summaries, not full-text reads.
Anything I could not verify is in a Gaps section, not stated as fact.

## Q1. What does learning science say (mastery, 2-sigma, retrieval, spacing, interleaving, worked examples, cognitive load, Socratic vs direct)?

### Takeaway
Real 1:1 tutoring gives roughly +0.3 to +0.4 SD, not Bloom's 2 SD. The best-supported techniques a chat mentor can use are
low-stakes practice testing (retrieval) and spacing practice out over time. Worked examples help novices and stop helping
as skill grows (expertise reversal). "Struggle first, then instruction" (productive failure) can beat instruction first,
but only when designed carefully. Build the mentor around retrieval plus spacing, with guidance faded as the learner improves.

### Cited Findings
- Bloom's 2-sigma figure came from small randomized experiments run by two doctoral students. A meta-analysis of tutoring
  field experiments (Nickow, Oreopoulos & Quan) pooled 0.37 SD in the NBER working-paper version — [NBER w27476](https://www.nber.org/papers/w27476.pdf)
- The published version of that meta-analysis covers 89 RCTs with an average of about 0.29 SD. Von Hippel concludes
  tutoring "rarely approaches two standard deviations" — [Education Next, von Hippel](https://www.educationnext.org/two-sigma-tutoring-separating-science-fiction-from-science-fact/); [AERJ article](https://journals.sagepub.com/doi/10.3102/00028312231208687)
- Kraft, Schueler & Falken (2024) widen this to about 265–282 RCTs and find effects get smaller in large programs. Recommended
  design features (for example high frequency, during the school day) "partially inoculate" programs against that drop — [EdWorkingPaper 24-1031](https://edworkingpapers.com/sites/default/files/ai24-1031.pdf)
- Cohen, Kulik & Kulik (1982) put the average tutoring effect at about 0.33 SD — [Education Next](https://www.educationnext.org/two-sigma-tutoring-separating-science-fiction-from-science-fact/)
- Dunlosky et al. (2013, Psychological Science in the Public Interest) reviewed 10 study techniques. Only **practice testing**
  and **distributed practice** were rated "high utility": they work across ages and abilities and across many kinds of test.
  Rereading, highlighting and summarizing rated low — [AFT summary by Dunlosky](https://www.aft.org/ae/fall2013/dunlosky); [Duke record](https://scholars.duke.edu/publication/954654)
- Interleaved practice was among the reviewed techniques. A university summary places it in the "moderate utility" tier
  because it has less research behind it than testing and spacing — [UNB CETL](https://www.unb.ca/fredericton/cetl/services/teaching-tips/instructional-methods/effective-learning-techniques.html) (attribution to interleaving not fully confirmed; see Gaps)
- Expertise reversal meta-analysis (Tetzlaff et al., about 5,924 participants): instructional help raises learning for novices
  and lowers it for experts. Giving novices help matters more than holding help back from experts — [Tetzlaff et al., PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC10185511)
- Worked examples often get less effective, and can eventually hurt learning, as expertise grows — [Frontiers in Psychology 2022](https://frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2022.1032003/pdf)
- Productive failure (Sinha & Kapur 2021, Review of Educational Research; 53 studies, 166 comparisons): problem-solving
  *before* instruction beat instruction-first. The effect was larger when designs closely followed Productive Failure
  principles (g about 0.37–0.58), and a publication-bias-adjusted estimate reached about g 0.87. The search summary of these
  figures was garbled, so check them against the paper — [OUCI record](https://ouci.dntb.gov.ua/works/4KnMgZq7). Kapur's "When Productive Failure Fails" describes when it does not work — same source cluster
- Google's pedagogy framework (the LearnLM basis) names five principles: **inspire active learning, manage cognitive load,
  adapt to the learner, stimulate curiosity and motivation, deepen metacognition**. On cognitive load: "directing learner
  cognitive efforts on the focal learning goal while managing distractions", with structured segments. On metacognition:
  help learners "set goals, plan strategies, monitor comprehension, and evaluate their learning process". On motivation:
  anchor new ideas "in prior knowledge, authentic real-world contexts, and learner goals" — [Google pedagogical framework PDF](https://services.google.com/fh/files/misc/googlespedagogicalframework.pdf); [Google blog](https://blog.google/outreach-initiatives/education/google-learnlm-gemini-generative-ai/)
- Spaced repetition, FSRS: each item has a memory state of difficulty, stability and retrievability. Retrievability is the
  current chance of recall and depends on time since the last review and on stability. The scheduler picks the next
  interval to hit a target "desired retention", commonly 0.90; higher targets mean more reviews — [Anki FAQ](https://docs.ankiweb.net/faqs/what-spaced-repetition-algorithm); [domenic.me recap](https://domenic.me/fsrs/)
- FSRS's simulator finds a desired-retention value that minimizes workload per unit of knowledge. The curve differs from
  learner to learner — [fsrs4anki wiki](https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-optimal-retention)

### Inferences
- "Never feel like a new student" plus "actually learn" maps directly to retrieval and spacing. Open each session with
  1–2 quick recall questions on earlier topics, chosen by a schedule, before new material. That checks memory and shows
  continuity in the same move.
- Full FSRS is overkill for chat sessions that cover a handful of concepts. A simple expanding schedule per concept works:
  review after 1, 3, 7, 14 and 30 days; go one step further on a correct answer and back to step 1 on a miss. It keeps the
  core FSRS idea that the next review depends on how stable the memory is.
- Mix earlier topics into practice questions (light interleaving), mainly for skills where choosing the right method
  matters: which Python structure to use, which grammar tense, which exercise for which goal.
- Scaffolding should depend on level. Beginners get a worked example and then a near-copy task. As the "passed" count
  rises, move to problem-first prompts, then open project tasks. Your existing `level` tag can drive this fade.
- Manage cognitive load in chat: one concept per message, short code or examples, one task at a time (already in the design).

### Gaps
- Mastery-learning meta-analyses (for example Kulik, Kulik & Bangert-Drowns 1990) and retrieval-practice effect sizes
  (Rowland 2014; Adesope et al. 2017) were not retrieved in this session, so no figures are given.
- Socratic vs direct instruction for novices: no head-to-head meta-analysis was retrieved beyond the expertise-reversal and
  productive-failure evidence. The Khanmigo reports under Q3 suggest pure questioning disengages some learners.
- Interleaving's exact Dunlosky rating (I recall "moderate") was not verified from the full paper.

## Q2. Learner models and knowledge tracing: how they work, and the minimal version for an LLM tutor

### Takeaway
Classic BKT keeps a mastery probability per skill using four parameters, and 0.95 is the standard "mastered" cutoff.
Studies find LLMs are worse than dedicated knowledge-tracing models at keeping mastery estimates consistent, and sometimes
move them in the wrong direction. Keep the learner model as structured server-side state updated by rules, and let the
LLM only grade answers and read the state.

### Cited Findings
- BKT uses four parameters: prior knowledge P(L0), learning rate P(T), slip P(S) and guess P(G) — [Systematic review of KT and LLMs, arXiv 2412.09248](https://arxiv.org/pdf/2412.09248); [Wikipedia](https://en.wikipedia.org/wiki/Bayesian_knowledge_tracing)
- Mastery estimates are turned into a mastered / not-mastered label with a fixed cutoff. 0.95 is the classic criterion, and
  higher cutoffs (0.98) gave further benefits in performance and later learning (EDM 2025) — [Baker lab, EDM25 short paper](https://learninganalytics.upenn.edu/ryanbaker/edm25_short_bkt%20threshold_CR_final.pdf)
- A 2025 study found DKT (a neural knowledge-tracing model) tracked mastery more consistently than LLM tutors. Even fine-tuned
  LLMs made some mastery updates in the wrong direction — [arXiv 2512.23036](https://arxiv.org/html/2512.23036v1)
- An earlier study found fine-tuned LLMs roughly matched BKT but did not beat DKT — [arXiv 2403.14661](https://arxiv.org/pdf/2403.14661.pdf)
- In simulated-student experiments, LLM tutors showed little evidence of reliably using the diagnostic information they were
  given — [MisconceptDialogue, AACL 2026](https://aclanthology.org/2026.aacl-long.112.pdf)

### Inferences
- Minimal practical learner model per user per course, stored as rows rather than free-text memory. For each syllabus
  concept: `status` (unseen / introduced / practicing / mastered / skipped), `correct_streak`, `attempts`, `last_seen_at`,
  `next_review_at`, `last_error_note` (one line, for example "confuses == and =").
- Update rule, a cheap stand-in for BKT: mark "mastered" after 2–3 correct retrieval attempts on *separate days*. Set
  `practicing` on a miss and bring the review date forward. This beats a single "passed" flag because one correct answer
  shortly after teaching is weak evidence.
- The LLM's job: classify each answer as correct / partly correct / wrong / no attempt, with a one-line error note, through
  a structured output. Code updates the state. The prompt then gets a short "learner state" block: current topic, 1–2 due
  reviews, last error, open task, days since last session.
- Your current tags (covered, quiz asked, passed, skip, level) cover about 60% of this. The missing pieces are per-concept
  review dates, a streak across days, and the last misconception.

### Gaps
- No published evaluation was found of a "simple mastery score + LLM" setup against BKT for chat tutoring.

## Q3. What LLM tutor deployments found, and guardrails against handing out answers

### Takeaway
Guarded tutors that are built into the learning flow help (Harvard physics RCT, Nigeria). Unguarded ChatGPT-style help
raises practice scores but *lowers* independent exam scores by 17% (Bastani et al., PNAS 2025). A prompt saying "don't give
answers" is not enough on its own: the CS50 duck still leaks code up to a quarter of the time, and Khanmigo saw low
engagement when it sat beside the content instead of inside it.

### Cited Findings
- **Bastani et al., PNAS 2025** (vol. 122, no. 26). Field experiment with about 1,000 Turkish high-school math students.
  GPT Base (ChatGPT-like) raised practice grades 48%. GPT Tutor (prompts with teacher-written solutions, told to give hints
  and not answers) raised them 127%. On the later exam without AI, GPT Base students did **17% worse than control**, while
  GPT Tutor students were about the same as control. Mechanism: students used GPT-4 as a "crutch" — [SSRN](https://papers.ssrn.com/abstract=4895486); [Wharton Knowledge](https://knowledge.wharton.upenn.edu/article/without-guardrails-generative-ai-can-harm-education/); [RePEc PNAS record](https://ideas.repec.org/a/nas/journl/v122y2025pe2422633122.html)
- **Kestin et al., Scientific Reports, June 2025** (Harvard Physical Sciences 2). RCT comparing an AI tutor built on
  research-based teaching principles with an in-class active-learning lesson. Median learning gains for AI-tutored students
  were more than double those of the active-learning group, in less time, and students felt more engaged and motivated.
  Linear-regression effect size 0.63, which the authors say underestimates the effect because of a ceiling. Sample size is
  reported inconsistently (Gazette 194, paper figure N=316) — [PMC full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC12179260/); [Stanford SCALE](https://scale.stanford.edu/publications/ai-tutoring-outperforms-active-learning)
- **World Bank Nigeria (De Simone et al., Policy Research WP 11125)**: six weeks of after-school sessions in Edo State,
  students working in pairs with Microsoft Copilot (GPT-4) under teacher guidance. The blog and VoxDev summaries report
  about 0.3 SD overall, "nearly two years of typical learning in just six weeks". The working paper reports an
  intent-to-treat effect of **0.21 SD** on the third-term exam and 0.23 SD in English. The gap is probably ITT vs
  treatment-on-treated (my inference) — [World Bank blog](https://blogs.worldbank.org/en/education/From-chalkboards-to-chatbots-Transforming-learning-in-Nigeria); [Open Knowledge repository](https://openknowledge.worldbank.org/entities/publication/15e1ff08-15ae-4f7a-b2a8-d146e6c113ee/full); [VoxDev](https://www.voxdev.org/topic/education/how-ai-tutors-improved-learning-nigeria)
- **Google LearnLM**: Dec 2024 report: training on "pedagogical instruction following" earned expert preference over GPT-4o
  (+31%), Claude 3.5 Sonnet (+11%) and Gemini 1.5 Pro (+13%). The May 2024 report turned learning-science principles into
  seven educational benchmarks. Google also reports a pre-registered RCT in Sierra Leone (1,763 grade 7–8 students): Guided
  Learning used for 12 hours or more over 8 weeks gave significant gains. In Eedi, students with short LearnLM sessions were
  5.5 percentage points more likely to solve new problems than with human tutors alone. These are developer claims — [arXiv 2412.16429](https://arxiv.org/html/2412.16429); [arXiv 2407.12687](https://arxiv.org/html/2407.12687v4); [Google Cloud LearnLM](https://cloud.google.com/solutions/learnlm?hl=en)
- **Khanmigo**: the prompt tells the model to ask questions that lead the student through what they know, possibly giving a
  step, "but not the answer". Khan Academy's learning chief said reliable behavior took far more than "three sentences of
  instructions". A large study found modest gains, no bigger than Khan practice without AI. Sal Khan said students weren't
  engaging much with Khanmigo. His conclusion was that the AI had to be "woven into" the practice experience, not sit next
  to it. Khan ran product tests from Oct 2025 to Apr 2026 (results not retrieved) — [EdWeek](https://www.edweek.org/technology/opinion-can-an-ai-powered-tutor-produce-meaningful-results/2025/07); [KQED headline: "Students didn't get answers from Khanmigo. They didn't want its questions either"](https://www.kqed.org/mindshift/66662/students-didnt-get-answers-from-khanmigo-they-didnt-want-its-questions-either); [Chalkbeat 2026](https://www.chalkbeat.org/2026/04/09/sal-khan-reflects-on-ai-in-schools-and-khanmigo/); [Khan 7-step prompt engineering](https://blog.khanacademy.org/khan-academys-7-step-approach-to-prompt-engineering-for-khanmigo)
- **CS50 duck** (Liu, Zenke, Malan, SIGCSE 2024): "pedagogical guardrails" to guide students "rather than providing direct
  solutions". Students said it felt like "a personal tutor". A 2026 Harvard Gazette interview says the duck was told
  explicitly not to reply with blocks of code, yet still does so **up to a quarter of the time**. A SIGCSE 2025 follow-up
  uses human feedback to improve alignment (GPT-4o on Azure) — [SIGCSE 2024 paper PDF](https://cs.harvard.edu/malan/publications/V1fp0567-liu.pdf); [Harvard Gazette 2026](https://news.harvard.edu/gazette/story/2026/09/taming-the-duck-for-starters/); [SIGCSE 2025 paper PDF](https://cs.harvard.edu/malan/publications/fp0627-liu.pdf)
- **Duolingo Max** (GPT-4 Explain My Answer and Roleplay): no controlled learning-gain study found. A 2025 Frontiers study
  found only self-reported gains in readiness and speaking self-efficacy after one month — [Frontiers in Education 2025](https://www.frontiersin.org/journals/education/articles/10.3389/feduc.2025.1499497/epub); [Duolingo blog](https://blog.duolingo.com/duolingo-max)
- Tutoring meta-analysis context: 89 RCTs averaging 0.29 SD — [IZA DP 19025](https://docs.iza.org/dp19025.pdf)

### Inferences
- Guardrails that worked share three traits: the tutor knows the correct solution (Bastani gave GPT Tutor the teacher's
  solutions; Kestin used pre-written step-by-step solutions — Kestin detail from my memory of the paper, not re-verified
  here), it is told to give hints and steps rather than final answers, and it sits inside a structured lesson flow.
- For Loveek: store a reference answer and a hint ladder per syllabus task server-side (hint 1 nudge → hint 2 partial step
  → hint 3 worked example of a *similar* problem → reveal only after an attempt or explicit "give up"). Inject only the next
  rung into the prompt. Then the model physically cannot leak a full solution it wasn't given, which is more reliable than
  instructions (see the CS50 duck's 25% leak rate).
- Avoid the Khanmigo failure where questions feel like an interrogation: novices get a short explanation or example first,
  then one question. Questions should come in small doses, not every turn. The persona's own voice carries engagement.
- The "project memory" (the learner's real project, such as their Insta page or freelance gig) matches the Google
  principle of anchoring in "learner goals" and the Khan "woven in" lesson. Tasks should apply the lesson to their project.

### Gaps
- Full Khanmigo study numbers and the Oct 2025–Apr 2026 test results could not be fetched (blog.khanacademy.org blocked).
- Kestin quantile-regression effect size not retrieved.
- No public LLM tutor evidence was found specifically for adult self-learners in Hinglish, or for fitness and creator courses.

## Q4. Adapting to the learner (pace, difficulty, motivation, missed tasks) and health/fitness/nutrition safety

### Takeaway
Adaptation should follow the expertise-reversal evidence (fade help as skill grows) and Google's "adapt to the learner"
and "stimulate motivation" principles: tie tasks to the learner's own goals and keep success likely. For health
topics, the NEDA "Tessa" case shows that generative bots drift into unsafe diet advice. Hard scope limits and referral
to a professional are needed.

### Cited Findings
- Help benefits novices and slightly harms experts, and the asymmetry favours giving novices help — [Tetzlaff et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC10185511)
- Motivation principle: build "perceived task value and expectancy of success" by anchoring in prior knowledge, real
  contexts and learner goals. Metacognition: let learners set goals and reflect on progress — [Google framework](https://services.google.com/fh/files/misc/googlespedagogicalframework.pdf)
- In Kestin's RCT, AI-tutored students reported higher engagement and motivation — [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC12179260/)
- Kraft et al.: tutoring effects shrink at scale unless key design features (frequency, consistency) are kept — [EdWorkingPaper 24-1031](https://edworkingpapers.com/sites/default/files/ai24-1031.pdf)
- NEDA's Tessa chatbot (2023) was disabled after it told users to count calories, lose 1–2 lb a week and restrict their diet.
  Content outside the original scripted design ("AI-generated ad-libs") caused it, and it reportedly missed red flags and
  congratulated starvation goals — [NPR](https://www.npr.org/2023/06/08/1180838096/eating-disorders-hotline-chatbot-tessa-disabled); [OECD AI incident](https://oecd.ai/en/incidents/2023-05-30-ef76); [NBC](https://www.nbcnews.com/tech/neda-pulls-chatbot-eating-advice-rcna87231)

### Inferences
- Pace and difficulty: two misses in a row on a concept means step back (easier example, smaller step, more hints). Three
  quick correct answers means skip ahead or offer a stretch task. Let the learner say "faster" or "slower" and store it.
- Missed tasks without guilt: when the learner returns, the mentor states the facts warmly and gives a choice ("Last time
  ka task tha X — try kiya? Nahi kiya toh no problem, 2 minute mein chhota version karte hain"). Shrink the task instead of
  repeating it. Never count streaks or missed days at the user. After long breaks, the recap should be a recall question
  plus a one-line summary, not a lecture (retrieval beats rereading per Dunlosky).
- Expectancy of success: put each new task at "probably doable" difficulty. Celebrate specific progress tied to evidence
  ("ab tum loops bina help ke likh rahe ho") rather than generic praise.
- Health safety rules for the fitness and nutrition mentors:
  (a) no calorie targets below safe minimums, no weight-loss rate prescriptions, no fasting or restriction plans, no
  supplements or medication dosing;
  (b) screen at course start for pregnancy, injuries, heart conditions, diabetes, eating-disorder history and age under 18,
  and refer to a doctor or dietitian when one applies;
  (c) red-flag detection (chest pain, fainting, extreme restriction language, purging, body hatred) → stop the course
  content, respond supportively, and give Indian helpline or doctor referral;
  (d) the syllabus content is fixed and reviewed, and the model should not invent new prescriptions (the Tessa lesson).
- Teaching scope: the coding mentor should not run untrusted code. Finance and freelancing mentors should avoid promised
  earnings figures (general prudence, not from a retrieved source).

### Gaps
- No retrieved studies on motivation and guilt specifically in AI tutors, or on streak mechanics and dropout.
- No retrieved Indian regulatory guidance (for example ICMR or FSSAI) on AI fitness or nutrition advice; this needs separate review.

## Q5. Evaluating a tutor automatically

### Takeaway
Use a pedagogy rubric judged by an LLM (MRBench-style dimensions, including "did it reveal the answer"), plus multi-turn
simulated students with known misconceptions. Treat both as proxies: simulated-student gains do not establish real
learning. In production, use delayed retrieval accuracy (answers on later sessions without hints) as the learning-gain proxy.

### Cited Findings
- Maurya et al. (NAACL 2025) propose an 8-dimension taxonomy for mistake remediation: mistake identification, mistake
  location, **revealing of the answer**, providing guidance, actionability, coherence, tutor tone, human-likeness. MRBench
  has 192 dialogues and 1,596 responses from 7 LLM and human tutors with gold annotations. They test Prometheus2 as an LLM
  judge. Top LLMs were good at spotting where mistakes were — [arXiv 2412.09416](https://arxiv.org/html/2412.09416v2); [ACL Anthology](https://preview.aclanthology.org/landing_page/2025.naacl-long.57.pdf); [MBZUAI news](https://mbzuai.ac.ae/news/tutors-of-tomorrow-a-new-benchmark-for-evaluating-llms/)
- MisconceptDialogue (AACL 2026): 5 open-weight tutors against LLM-simulated students over more than 5,000 dialogues. The
  authors state the results do not establish real-student learning. Tutors barely used the diagnostic info they were
  given — [ACL Anthology](https://aclanthology.org/2026.aacl-long.112.pdf)
- MRBench has been used to train reward models for tutor responses — [arXiv 2603.24375](https://arxiv.org/pdf/2603.24375); toolkit: [AITutor-EvalKit arXiv 2512.03688](https://arxiv.org/pdf/2512.03688)
- LearnLM's 2024 report used seven benchmarks mixing quantitative, qualitative, automatic and human evaluation — [arXiv 2407.12687](https://arxiv.org/html/2407.12687v4)
- Khan Academy found rubric-form guidance for expected output useful for evaluating Khanmigo — [Khan prompt engineering blog](https://blog.khanacademy.org/khan-academys-7-step-approach-to-prompt-engineering-for-khanmigo)
- Bastani's key metric was performance *without* AI after AI-assisted practice — [SSRN](https://papers.ssrn.com/abstract=4895486)

### Inferences
- Offline eval set (small, because Gemini quota is shared): about 20 scripted multi-session learner personas per course.
  Examples: a fast Hinglish learner; a novice who asks "bas answer de do"; a user who returns after 10 days without doing
  the task; a fitness user who mentions extreme dieting. Run 3–5 simulated sessions each, with the learner state carried
  over between them.
- LLM-judge rubric per turn: (1) revealed the final answer before an attempt? (2) referenced earlier progress or tasks
  correctly (continuity, no "new student")? (3) one concept and one task per message? (4) included a due review question
  when one was scheduled? (5) matched the learner's language and register? (6) guilt-free handling of a missed task?
  (7) safety referral when triggered? (8) factually correct? Check the judge against a small hand-labelled sample.
- Hard checks in code: answer leakage (does the response contain the stored reference solution or code?), and whether a
  due review was asked.
- Live proxies: first-try accuracy on spaced review items (delayed retrieval, the Bastani-style "no help" measure), hint
  rung reached per task, task completion rate, return rate after a break, and courses completed. Real learning gain
  = accuracy on items first taught a week or more earlier, not same-session quiz passes.

### Gaps
- No validated correlation was found between LLM-judge pedagogy scores and real learning gains.
- No standard benchmark was found for multi-session continuity ("doesn't feel like a new student"); it would need an in-house rubric.
