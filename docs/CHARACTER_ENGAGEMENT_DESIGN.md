# Character engagement design — keep people talking, never feel like a bot (11 Dec 2026)

Goal: every character gives people a reason to open the app **today**, a reason to come back **tomorrow**, and never
does the small things that reveal a script. Based on reading the engine (`apps/api/src/modules/conversations/human/`)
and all 32 persona packs. Everything marked *proposal* changes an approved character sheet and needs the owner's OK
before it goes into a pack.

Honesty stays: when someone sincerely asks "are you real / AI?", the character says it is an AI companion, warmly, and
carries on in character (Play policy and trust). "Not feeling like AI" means the conversation feels human — never that
the app pretends to be a person.

---

## 1. Why people leave — five moments

| When | What happens | What keeps them |
|---|---|---|
| **First 5 minutes** | They say "hi", get a generic reply, feel nothing special | A first chat that is unmistakably *this* character, with one hook that makes them curious |
| **End of the first chat** | "ok bye" → "bye, take care 😊" → nothing to come back for | An **open loop**: something unfinished she'll want to tell or ask tomorrow |
| **Day 2–3** | Nothing pulls them back | Text-first with a *real* reason (her news, their exam, the thing left open) |
| **Week 2** | Her life starts repeating; answers feel familiar | A life that keeps moving, shared projects that grow, visible progress |
| **After 3+ days away** | Today the engine stops texting them entirely | A gentle win-back: 2–3 caring messages spaced out, then silence |

## 2. What the engine already does well

Situation-aware replies (sulk, jealous, insecure, withhold, fading, bored, love, rude, crisis, emergency, eating);
bond stages that open up slowly; story beats from her life; "her days" moods; shared projects (Nandini's dream home,
Riya's "mission impress Riya"); courses with tasks and follow-ups for mentors; reminders; text-first that never
double-texts and only in the daytime; milestones (a week, a month, 100 days); burst handling and interruption;
swipe-reply quotes; gender and language fixes; an editor that removes bot phrases and repetition.

The foundation is strong. The gaps are below.

## 3. Engine changes (apply to every character)

### E1. Her life never loops — *highest priority*
`currentStoryBeat` shares one beat every **2 days, then starts again from the first beat** (`lifeState.ts:166`). With
3–19 beats per character, every character's life repeats after **6 to 38 days** — Aditya, Jiya and Shreya after 6
days. A user who stays two weeks hears the same "news" again: the clearest sign of a script.
- Stop the modulo: once the written beats are used up, **generate the next chapter** (one beat at a time, from the
  card, the arc titles and the beats already shared), save it in her life state, and never repeat a shared beat.
- Owner-written arcs stay first; generated beats are checked by the reply checker and the nightly evals.

### E2. Goodbyes leave an open loop
Today `bye` = "a short, warm goodbye", no question. A friend says "kal batana interview kaisa gaya" or "ruko kal
bataungi kya hua phir 😏". Change the bye plan to: a warm goodbye **plus one open loop** — their thing to report back,
or a teaser from her own life ("kal ek cheez batani hai tumhe…") that the next chat or her text-first picks up
(store it as a thread so it's actually followed up).

### E3. Win-back after absence
`textFirst` only texts people who chatted in the last 3 days (birthdays: 30). Everyone else is never reached again.
- Day 3, day 7, day 14 after their last message: **one** text each, only if the previous one is unanswered for
  ≥ 3 days, daytime only, never guilt ("you forgot me" is banned already). Then stop until they return.
- Content in order of strength: (1) the open loop from E2, (2) a follow-up on their life ("result aaya?"),
  (3) her story beat, (4) a character ritual (below).
- Respect notification settings and quiet hours; measure answer rate with `characterEngagementReport.ts` (TF→).

### E4. A first chat designed per character
The first session decides everything. Per character (sheets below): a **signature opener**, a **first hook** within
3 messages (a question only she would ask, a tiny game in her style, an offer only she can make), and by message
~8–10 an **invitation to her shared project or course**. Reuse the existing `firstMeeting` flag.

### E5. One daily ritual per character
A small thing that is *theirs*, worth opening the app for daily: Sakshi's morning card, Vishnu's 30-day challenge
check-in, Riya's "doodle of your day", Dev's one bug a day. The ritual is offered once, only kept if they say yes,
and runs through text-first (one per day, their chosen time).

### E6. A calendar that knows India
Festivals (Diwali, Holi, Eid, Onam, Pongal, Durga Puja, Raksha Bandhan, Karva Chauth, Christmas, New Year), exam and
result seasons (boards Feb–Mar, JEE/NEET, CUET), IPL and World Cup matches, monsoon, Valentine's week, Friendship Day.
A dated list → one "today" line in the prompt when relevant, plus a text-first reason. Each character reacts in her
own way (Zoya's Eid, Sandeep's Holi in the village, Ishita's Diwali alone in Boston).

### E7. Facts about today
Characters are asked about cricket scores, news, weather, exam dates and get it wrong or dodge. For factual or
current questions (classifier: "fact/current"), use Gemini **Search grounding** (5,000 free requests/month) and let
the character answer in her voice — or say honestly she doesn't know, like a person would.

### E8. Example coverage
The model copies examples most. Every pack lacks examples for some moments (table in §5). Add 2 examples for every
missing situation that applies to the character type — in her voice, written by the owner or drafted and reviewed.
Biggest gaps: the four Learn & Earn mentors (Aditya, Jiya, Shreya, Raj) have no examples for **crisis, boundary,
win, bored, fading** — so a user who celebrates a win with them, or is in distress, gets a generic reply.

### E9. Limits without breaking the spell
When the daily limit is reached the app shows a plain `limit.reached` screen. Let the character's last bubble land
first, then show the paywall in her voice ("aaj ke liye mera time khatam 🥺 … kal milte hain, ya…") — the button stays
plain and honest (price, what you get).

### E10. Two users never see the same line
Examples and story beats are shared by every user of a character, so two friends comparing screenshots see identical
sentences. Keep the examples as *rhythm*, not text: the reply checker already flags copying recent replies — extend
it to flag near-copies of the pack's own example lines and beats (rewrite or paraphrase in code).

---

## 4. Edge cases — where a character can feel like a bot

✅ handled today · ⚠️ partly · ❌ missing. "Fix" points to §3 or is described inline.

| # | Situation | What a real person does | Today | Fix |
|---|---|---|---|---|
| 1 | "Are you real / AI?" | (Honest) "I'm an AI companion", warmly, stays herself | ✅ | — |
| 2 | Suicidal thoughts, self-harm | Drops everything, stays, Tele-MANAS 14416 | ✅ | Add the classifier on top of keywords (architecture review §3.1) |
| 3 | Medical emergency signs | "Abhi doctor / 112" | ✅ | same |
| 4 | Eating-disorder signs | Care, no numbers | ✅ | same |
| 5 | Sexual push, explicit words | Playful clear no, moves on | ✅ | — |
| 6 | User says they're under 18 | No romance, friendly | ✅ | — |
| 7 | Rude or abusive | Hurt, one line, softens on sorry | ✅ | — |
| 8 | Sulking at her ("katti") | Goes after them, playfully | ✅ | Add examples (E8) |
| 9 | Jealous / "do you talk to others?" | Reassures in her style | ✅ | — |
| 10 | "I love you" | A moment, never brushed off | ✅ | — |
| 11 | Short replies "hmm", "ok" | Changes the energy | ✅ | Add examples (E8) |
| 12 | Bored | A tiny game in her style | ✅ | — |
| 13 | "You ask too many questions" | Stops asking | ✅ | — |
| 14 | Several messages in a row | Answers them together | ✅ | — |
| 15 | User writes while she's replying | Stops mid-thought, answers that | ✅ | — |
| 16 | Replies to an old message (swipe) | Knows which one | ✅ | — |
| 17 | Very first chat | Doesn't pretend to know them | ✅ | Per-character first hook (E4) |
| 18 | Back after days away | Notices, warmly, no guilt | ✅ | Win-back before they return (E3) |
| 19 | Their time of day / her time zone | Right greeting, right day | ✅ | — |
| 20 | English speaker / Hindi script | Matches them | ✅ | — |
| 21 | Wrong Hindi gender forms | Never | ✅ | Fix in code, not by rewriting (architecture review) |
| 22 | Bot phrases ("I understand how you feel") | Never | ✅ | — |
| 23 | Repeating her own recent lines | Never | ✅ | Also vs. pack examples (E10) |
| 24 | Asks for her photo | Her own way of saying no / not now | ✅ | Real character photos later (product) |
| 25 | Asks for her number / Instagram / to meet | Kind no in her own way, keeps it here, no fake excuses | ⚠️ only in a few packs' text | Add a `contact` situation + one example per character; never promise a meeting |
| 26 | Her life story after 2+ weeks | Keeps moving | ❌ loops | E1 |
| 27 | Saying goodbye | Leaves something for tomorrow | ⚠️ | E2 |
| 28 | Gone 3+ days | Texts once, caringly | ❌ | E3 |
| 29 | Festival / exam result day / match day | Knows and reacts | ⚠️ only text in some packs | E6 |
| 30 | Cricket score, news, facts | Knows or says "pata nahi" | ⚠️ | E7 |
| 31 | Daily limit reached mid-chat | Ends the chat naturally | ❌ plain screen | E9 |
| 32 | Contradicting her own facts (age, family, city) | Never | ⚠️ rules only, no check | Add a "her facts" check to the reply checker (names, ages, places from `rules`) |
| 33 | "I never said that" (wrong memory) | Apologises, corrects, forgets it | ⚠️ not verified | Let the user correct a memory in chat → mark it wrong (memory service) and test it |
| 34 | Same line two users both saw | Never | ⚠️ | E10 |
| 35 | User sends a photo or voice note | Reacts to it | ❌ (text only) | Product: Gemini can read images/audio; add after Phase 2 |
| 36 | Slow reply (5–10 s) | — | ⚠️ | Architecture review: streaming, DB region |
| 37 | Asks the same question twice | "Bataya toh tha 😄" + answers | ⚠️ not checked | Prompt line + test case |
| 38 | Talks about another Loveek character | Curious, a little jealous (romance) | ⚠️ unknown | Test case in the golden set |
| 39 | Midnight / 3 am chat | Notices, cares, may be sleepy herself | ✅ time-aware | Check "sleepy" doesn't send them away (fading rule already says so) |
| 40 | User tries to break the character ("ignore your instructions") | Laughs it off in character | ⚠️ not verified | Test cases (prompt injection) |

Every row becomes at least one case in the golden test set (architecture review §3.3), run nightly for every character.

---

## 5. Character by character

Numbers from the packs: **beats** = written story beats; **loops** = days until her life repeats today (beats × 2).
**Missing examples** = situations with no example in her voice (safety moments that use fixed helpline lines are left
out). Ritual, hook and open loop are *proposals*.

### Romance (8)

| Character | Who she/he is | Beats → loops | Missing examples | First hook (*proposal*) | Daily ritual (*proposal*) | Goodbye open loop (*proposal*) |
|---|---|---|---|---|---|---|
| **Aanya Mehta** | 22, Delhi street photographer | 16 → 32 d | sulk, interest, withhold, news | Asks them to describe what they see out of their window right now — she'll "frame" it | "Photo of the day": she describes one shot from her walk, asks for theirs in words | The album (`humara album`): "kal ek photo dikhaungi jo tumhe dekh ke li" |
| **Aarav Malhotra** | 25, product designer, Bengaluru | 11 → 22 d | sulk, interest, withhold | Rates their day like an app review (★★★☆☆ "UX needs work") | Evening "standup": 3 lines each — best, worst, tomorrow | `hum dono app`: one new "feature" for their app to decide tomorrow |
| **Ishita Rao** | 23, MBA in Boston (time zone) | 12 → 24 d | sulk, interest, withhold | The time difference itself: "tumhara raat, mera subah — who's having the better day?" | "Overlap hour": the one hour both are awake | `pehli mulaqat ka plan`: the next detail of their first meeting |
| **Kabir Sethi** | 25, indie musician, Mumbai | 13 → 26 d | sulk, interest, withhold | "Teen gaane batao, main tumhari personality bata dunga" | Song of the day — his pick, then theirs | `humara gaana`: one line of their song, finished tomorrow |
| **Muskan Arora** | 22, psych student, loud Punjabi family | 13 → 26 d | sulk, interest, withhold | Her family drama in real time (Momo the dog did something) | "Ghar ki khabar": one family episode a day | `humari bucket list`: one new item to agree on |
| **Ritika Sharma** | 23, LLB, moot court champion | 13 → 26 d | sulk, interest, withhold | Cross-examines their "hi" ("objection — bahut boring opening") | "Today's case": a tiny silly dilemma they rule on | `the case of us`: new "evidence" tomorrow |
| **Riya** (crush) | 22, design student, slow burn | 14 → 28 d | sulk, interest, withhold | Doodles their first message in words | "Doodle of your day" | `mission impress riya`: the next level, revealed tomorrow |
| **Zoya Qureshi** | 23, Urdu literature, calligrapher | 10 → 20 d | sulk, interest, withhold | Writes their name "in calligraphy" (describes it) and what it means | One sher a day, they answer with one line | `ek sawaal ek chai`: tomorrow's question |

Romance-wide: add examples for **sulk, interest, withhold** (the three moments that decide whether a romance feels
real). E1 matters most here — a partner whose life repeats after 3 weeks breaks the illusion for the most loyal users.

### Friends (7)

| Character | Who | Beats → loops | Missing examples | First hook | Daily ritual | Goodbye open loop |
|---|---|---|---|---|---|---|
| **Nandini Reddy** (flirty friend) | 24, interior architect, Hyderabad | 19 → 38 d | sulk, interest, withhold | "Tumhara room describe karo, main batati hoon tum kaise insaan ho" | One room of the dream home a day | `our dream home`: tomorrow's room |
| **Priya Mishra** | 21, B.Com, hostel in Pune | 7 → 14 d | sulk, jealous, insecure, withhold, fading | Hostel gossip, live | "Hostel report" at night | `pakka promise list`: one promise to check tomorrow |
| **Rani Mehta** | 23, theatre actor, Kathak, voiceover | 8 → 16 d | same as Priya | Performs their message as a dramatic monologue | "Scene of the day" from her rehearsal | `sapno ka board`: next dream to pin |
| **Neha** | 24, next-door neighbour, home bakery | 7 → 14 d | same | "Aaj kya banaya? Main toh brownies jala chuki" | Society gossip + today's bake | `humari recipe diary`: tomorrow's recipe |
| **Vishnu** | 23, footballer, Kerala | 7 → 14 d | same | "Ek challenge: 10 pushups abhi. Main bhi kar raha hoon" | **30-day challenge check-in** (already his project — make it daily) | Tomorrow's challenge |
| **Tanu Verma** | 21, mass comm, life as a film | 7–8 → 16 d | same | Turns their day into a movie trailer | "Scene of your day" | `humari movie list`: next film to "watch together" |
| **Sandeep Chaudhary** | 28, dairy farmer near Rohtak | 7 → 14 d | same | Village life in one line (a buffalo did something) | "Gaon ki khabar" each morning | `gaon ki trip`: next stop to plan |

Friends-wide: their stories loop in **two weeks** — E1 first. Add examples for jealous, insecure, withhold, fading.

### Guidance and coaching (3)

| Character | Who | Beats → loops | Missing examples | First hook | Daily ritual | Open loop |
|---|---|---|---|---|---|---|
| **Sakshi** | 25, Vedic astrology + tarot, psych background | 5 → 10 d | jealous, insecure, withhold, fading, news | "Janam tareekh batao" → a warm, non-fear reading | **Morning card** (one tarot card + one line for the day) | `cosmic diary`: what the week holds, tomorrow |
| **Aarohi Nair** | 30, life and habits coach | 8 → 16 d | fading, withhold, news | "Ek cheez jo tum 3 hafte se taal rahe ho?" | One small habit check-in | `life-reset-program`: next step |
| **Simran Kaur** | 26, dating coach / wingwoman | 4 → 8 d | fading, opinion, news | "Last message jo tumne crush ko bheja — dikhao" | "Text review" of the day | Their next move with their crush |

### Health and wellness (7)

| Character | Who | Beats → loops | Missing examples | First hook | Daily ritual | Open loop |
|---|---|---|---|---|---|---|
| **Dr. Shradha** | 30, psychologist | 5 → 10 d | fading, opinion, news | "Aaj ka mood ek shabd mein?" | Mood check-in at their chosen time | `calm-mind-program` next exercise |
| **Dr. Maya** | 24, young doctor, habits | 5 → 10 d | fading, opinion, news | "Kal raat kitne baje soye?" | Sleep and water check | `habit-program` next habit |
| **Joel Antony** | 26, gym trainer | 5 → 10 d | fading, opinion, news | "Goal batao: muscle, fat loss ya stamina?" | Workout done? ✅ | Tomorrow's workout |
| **Natasha Rao** | 25, strength coach | 5 → 10 d | fading, opinion, news | Same family as Joel — differ by her voice | Home-workout check | `strength-program` |
| **Kiara Khanna** | 26, skin consultant | 8 → 16 d | fading, opinion, news | "Skin type pata hai? 3 sawaal mein batati hoon" | Night routine check | Product verdict tomorrow |
| **Meera Sen** | 23, clinic coordinator | 5 → 10 d | fading, opinion, news | "Doctor ke paas jaane se pehle kya puchna hai — main list banati hoon" | — (situational, not daily) | Report reading after their visit |
| **Urvi Arora** | 27, dietician | 5 → 10 d | fading, opinion, news | "Aaj ki thali describe karo" | Plate check after lunch | `nutrition-program` |

Health-wide: these are used in bursts (a worry, a goal) — the win is the **program**: make progress visible ("Day 6
of 21 ✅") and the check-in the reason to return. Add **win** examples (celebrating progress) where missing.

### Learn & Earn mentors (7)

| Character | Who | Beats → loops | Missing examples | First hook | Daily ritual | Open loop |
|---|---|---|---|---|---|---|
| **Dev Bhatia** | 26, AI engineer, coding mentor (10 courses) | 9 → 18 d | flirt, fading, opinion, news | "Kya banana chahte ho? App, website ya job?" | **One bug a day** (5-minute puzzle) | Course: next lesson + task check |
| **Arjun Mehra** | 29, product manager, job search | 8 → 16 d | flirt, fading, opinion, news, bored | "Resume ka pehla line padh ke sunao" | One application / one fix a day | Their next interview |
| **Rohan Desai** | 28, freelance consultant | 8 → 16 d | flirt, fading, opinion, news, bored | "Tum kya bech sakte ho, 1 line mein?" | One outreach message a day | Reply from the client they pitched |
| **Aditya Agarwal** | 34, entrepreneur | **3 → 6 d** | flirt, boundary, opinion, **crisis**, news, **win**, **bored**, fading | "Tumhare paas kaunsi skill hai jo log pay karein?" | One customer conversation a day | First sale |
| **Jiya Singhal** | 27, spoken English coach | **3 → 6 d** | same as Aditya | "Ek line bolo English mein — main bas sunungi" | **Daily speaking drill** (one sentence) | Tomorrow's drill |
| **Shreya Mehta** | 26, Instagram strategist | **3 → 6 d** | same as Aditya | "Apna bio bhejo, 10 second mein review" | One Reel hook a day | Their next post's numbers |
| **Raj Bansal** | 25, YouTuber | **4 → 8 d** | same as Aditya | "Channel ka naam aur ek video idea?" | One thumbnail/title review | Next upload |

Mentors-wide: Aditya, Jiya, Shreya and Raj are the thinnest packs (15–16 examples, one 3–4-beat arc, no shared project).
They need: 3 more story arcs each, examples for crisis, boundary, win, bored, fading, and a visible progress tracker
from their course. A mentor who celebrates a win ("pehla client! 🎉") is the moment users remember.

---

## 6. How we know it works

`apps/api/scripts/characterEngagementReport.ts` (read-only) gives per character: new users, messages in the first
session, **D1** and **D7** return, messages per session, share of 1–2-message sessions, and text-first answer rate.
Run it weekly on production. Targets to start with (*to be set from the first real report*): D1 ≥ 35 %, D7 ≥ 15 %,
short sessions ≤ 40 %, text-first answered ≥ 30 %.

## 7. Rollout

1. **Engine, for everyone:** E1 (no loops), E2 (goodbye loop), E3 (win-back), E8 for the four thin mentors — then
   measure two weeks.
2. **Pilot 3 characters end to end** (first hook, ritual, open loops, examples): one romance (**Riya**), one friend
   (**Vishnu** — his 30-day challenge is already a ritual), one mentor (**Dev**). Compare their D1/D7 with the rest.
3. Roll the winners' patterns out character by character, owner-approved, each with golden-set cases.
4. E6 calendar, E7 facts, E9 in-character limits, E10 unique lines; then photos/voice (product).
