# 02 FEATURES (canonical rules)

Every number here is a constant in `shared/constants.ts`. Every rule is a pure function in `shared/` with unit tests (no I/O), so other clients can reuse them later. Priorities (Must, Should, Could) are in `09-PHASES.md`.

## 1. Dates and the Hijri calendar
- The server computes the user's **local date** from `users.tz` (an IANA time zone sent by the app). The app never decides the date.
- **Hijri date:** calculated with the Umm al-Qura calendar (`Intl` `islamic-umalqura`), shifted by `HIJRI_OFFSET_DAYS` (server var) and by the user's own setting `hijri_adjust` (−1, 0, +1) for places where the moon is sighted a day apart. Show "Hijri dates are calculated; your local announcement decides."
- **Ramadan preview (demo):** when `DEMO_MODE=1`, a user can switch on "Ramadan preview" in Settings. The server then treats that user's today as a chosen day of Ramadan 1448 (default day 5), for every rule in this file (lessons, Ramadan hub, Iftar Together). A banner on every screen says "Preview: Ramadan day 5" with a button to turn it off. This lets judges see Ramadan features in December.
- Today shows three dates: Gregorian, Hijri and (in Amharic, or when the user turns it on) Ethiopian. The Ethiopian calendar is arithmetic: 13 months, the year starts on 11 September (12 September before a Gregorian leap year). Test vectors: 2023-09-12 = 1 Meskerem 2016; 2024-09-11 = 1 Meskerem 2017; 2026-09-11 = 1 Meskerem 2019; 2027-09-12 = 1 Meskerem 2020.
- Ramadan 1448 is expected to start between 2027-02-07 and 2027-02-09.

## 2. XP
| Action | XP | Notes |
|---|---|---|
| Daily check-in | 10 | Once per local day, whatever is ticked |
| Lesson completed (first time) | 10 + 2 per question right on the first try (max 5) + 5 if all right on the first try | Replays give 0 |
| Quick Review (5 questions from done lessons) | 20 if 3 or more right, else 10 | Once per local day; shown only after 3 lessons are done |
| Chapter Review (all review questions, pass at 70%) | 40 | First pass only; gives the chapter badge |
No XP for prayer, fasting, charity, Quran reading, Ramadan logs, hifz reviews or Iftar Together. They are private or social, never scored.
**League XP cap:** only the first 150 XP of a local day count toward the monthly league. Levels and all-time XP count everything.

## 3. Levels
Cumulative XP to reach level L: `xpForLevel(L) = 50(L−1) + 25(L−1)(L−2)/2`. L2 = 50, L3 = 125, L10 = 1,350, L30 = 11,600. Max level 99. `levelFromXp(xp)` is the inverse; also return progress inside the current level for the bar.

## 4. Daily goal
Light 20, **Steady 30 (default)**, Serious 50 XP. A day is **met** when the day's XP reaches the goal, or when a lesson or review is finished (D-017). A goal change applies from the next local day. Check-in plus one lesson meets Steady.

## 5. Streak with mercy
State per user: `streak_current`, `streak_best`, `streak_last_met` (local date), `freezes` (0 to 3, season rewards up to 5), `repair_open`, `repair_date`, `repair_target`, `rest_used`, `rest_period` (Hijri `YYYY-MM`).
- The streak counts consecutive local days that are met, rested or frozen.
- **Settle lazily** on the first request of a local day. Let `g` = days between `streak_last_met` and today:
| Case | Result |
|---|---|
| `g <= 1` | Nothing to do |
| `g == 2` and yesterday was a rest day | Streak kept |
| `g == 2` and `freezes >= 1` | Use one freeze, mark yesterday `frozen`, streak kept |
| `g == 2`, no freezes, `streak_current >= 3` | **Repair opens** today: reach `2 × daily goal` XP before midnight and the streak continues; otherwise it is lost |
| `g == 2`, no freezes, `streak_current < 3` | Streak resets to 0 |
| `g >= 3` | Use freezes if `freezes >= g − 1`; otherwise the streak is lost |
- A lost streak sets `streak_current = 0` and keeps `streak_best` ("Your best: 12"). Words never shame.
- Freezes: new users start with 1; +1 at each 7-day milestone (cap 3).
- **Rest days:** up to 5 per Hijri month, one tap, no reason asked, private. A rest day neither grows nor breaks the streak.
- Milestones 3, 7, 14, 30, 50, 100, 200, 365: a small celebration (and a badge if badges are built).

## 6. Learn
### Chapters and lessons (data in `content/learn/`, see `06-CONTENT.md`)
- `f00` **Foundations** (3 lessons: the Hijri year, the week, the day). Never locked.
- `m01` to `m12`: one chapter per Hijri month (2 or 3 lessons each).
- `e01` Muharram (10 days), `e07` Rajab (7), `e08` Sha'ban (7), `e09` **Ramadan (30 days)**, `e12` Dhul Hijjah (13): **event chapters** (`kind: "event"`) with one lesson per day.
- A chapter may have `days` (parallel to `lessonIds`): the Hijri day each lesson opens during the chapter's month.
- Lesson steps: `read` (title, body, optional Arabic), `choose` (one question, options by id), `truefalse` (options `true` / `false`). Lessons have 3 to 5 steps.

### When chapters and lessons open
1. **Locked months:** a month's chapters open when that Hijri month comes and stay open for the rest of the Hijri year. Later months are locked (shown, but not openable, with "Opens in <month>"). Foundations never locks. A new Hijri year locks them again in order.
2. **Lesson days:** during the chapter's own month, a lesson with a day stays closed until that Hijri day. In later months of the year the whole chapter is open (to catch up or review).
3. **Event card** at the top of Learn, at most one, in this order:
   - **Season:** an event chapter of this month shows on its lesson days, and also on later days while its latest open lesson is not done. Missed earlier days fold into one "Catch up (n)" row.
   - **White Days:** on the 13th to 15th, a month chapter's day-13 lesson.
   - **Surprise:** about two months in three, on a day between the 16th and the 24th picked per learner, one lesson they have not done comes back for 3 days.
4. **Surprise rule (deterministic, no storage):** seed = `"<userId>:<hijriYear>:<hijriMonth>"`, hash with FNV-1a (32-bit) to `h`. If `h % 3 == 0`, no surprise this month. Otherwise it starts on day `16 + ((h >>> 2) % 9)` and lasts 3 days. Candidates: lessons of non-event month chapters, not in this month or next month; prefer months already open this year, else any. Lessons completed in the last 6 days still count as candidates, so the pick does not change once done. Pick candidate `h % candidates.length`. If none, no surprise.

### Learn screen layout
Event card; **This month** (this month's chapters, plus Foundations until it is finished); Quick Review as a slim row (only after 3 lessons are done; hidden once done today); **Next month** (its chapters, locked); then one **Other months** row that expands to every other month in calendar order starting from the month after next (open months expand in place; locked ones show a lock). Finished Foundations moves to the end of Other months.

### Lesson player
Top progress bar and close button; one step at a time; bottom primary button. Answer → instant verdict (correct / not quite) with the explanation and its `source` line. A wrong answer allows one retry, then reveals the answer. End: summary with accuracy, XP breakdown, level progress, streak status, and the next action. Option order is shuffled with a seeded shuffle (seed: user id + question id); the app always sends option ids.

### Grading
`POST /learn/answer` grades one answer (no writes). `POST /learn/lessons/:id/complete` re-grades all submitted answers and awards XP. Never trust the client's verdicts.

### Learn more (Should; see `08-SERVICES.md`)
After an answer, the verdict sheet offers **Learn more from the books**: up to 3 passages from classical books (via Qaf), quoted exactly as returned with book, author, volume/page and a link; above them a short **AI summary** in the learner's language written only from those passages, labelled "AI summary". The summary never quotes or translates a verse or hadith and gives no ruling. Passage ids for every question are already chosen (`content/learn/sources/learn_more.json`). Cached per question, language and content version for 30 days (KV).

## 7. Today
1. Header: greeting, dates, streak capsule (flame filled once today counts).
2. Today card: growth ring (XP vs goal), level bar, and the day's path as rows: Check-in (todo/done), Next lesson.
3. Seasonal card when it applies: Ramadan countdown (last 30 days before), Ramadan hub entry (in Ramadan), Eid countdowns (last 10 days).
4. Streak card: freezes, rest day button, repair progress when open.
5. Prayer times row (five prayers fit in one row down to 320 px; next prayer highlighted, countdown).
6. Upcoming special days (next two; "Show N more").
**Check-in:** a sheet to tick what you kept today (5 prayers, morning adhkar, evening adhkar, Quran, fasting, charity). Private, never shown to others, 10 XP whatever is ticked, with a gentle line ("May Allah accept from us and help us improve").

## 8. Prayer times
On the device with `adhan`. Location: the browser's geolocation after a tap ("Use my location"), rounded to 2 decimals and kept on the device; or a city picked from a short list; or typed coordinates. Methods: Muslim World League (default), Umm al-Qura, Egyptian, Karachi, ISNA; Asr standard (default) or Hanafi. Show "Times are calculated. Follow your local mosque if different." Iftar = Maghrib, suhoor ends at Fajr.

## 9. Ramadan hub (Must)
Shown from Today during Ramadan (or Ramadan preview), and reachable any time from Learn's Ramadan chapter.
- Day counter ("Ramadan day 5 of 30"), today's suhoor end (Fajr) and iftar (Maghrib) with a countdown to iftar.
- Today's Ramadan lesson (from `e09`).
- **Fasting log:** each day `fasted | excused | missed` (private). Excused and missed days add to the make-up count.
- **Khatm planner:** finish the Quran (604 pages) by a target day; pages per day, today's pages, catch-up if behind; progress kept on the server (private).
- Qiyam tick per night; the last ten nights listed with odd nights marked.
- Iftar Together entry ("Iftars near you tonight").
- No XP for any of these (Section 2).

## 10. Iftar Together (Must)
Full spec in `07-IFTAR-TOGETHER.md`.

## 11. Quran (Must reader; Should Listen, Memorize, plan)
Data in `content/quran/` (`06-CONTENT.md`).
- **Surah list** with search (name, number, meaning); Juz' Amma first.
- **Reader:** Quran text (QPC Hafs) in the Quran font, translation in the app language (Arabic users see the text only), ayah numbers, word by word on tap (English meaning and transliteration). Text is never edited.
- **Listen:** one continuous recording per surah from the chosen reciter (17 reciters), the playing ayah highlighted from the timings. Reciters missing a surah fall back to the default (Alafasy). Loop, speed, and it keeps playing with the screen off (Media Session API).
- **Memorize:** ayah by ayah audio (18 reciters, `cdn.islamic.network`), repeat each ayah 1, 2, 3, 5 or 10 times, pause after each play (off, 3, 5, 10 s, or as long as the ayah, max 30 s), loop the range.
- **Memorisation plan:** add surahs; self-graded review (again, hard, good, easy) sets the next due date (SM-2 style: `interval` and `ease`); a "due today" count on Today. No XP.

## 12. Leagues (Should)
- One **season per Hijri month**. Users who earn league XP in a season join a **cohort** of up to 30 people of their tier.
- Seven tiers with their own names and emblems (plants and geometry only, never people or animals):
| Tier | Key | English | Arabic | Promote (of 30) | Demote (of 30) |
|---|---|---|---|---|---|
| 1 | seed | Seed | بذرة | top 15 | none |
| 2 | sprout | Sprout | نبتة | top 12 | bottom 5 |
| 3 | sapling | Sapling | شتلة | top 10 | bottom 5 |
| 4 | olive | Olive | زيتونة | top 8 | bottom 5 |
| 5 | palm | Palm | نخلة | top 6 | bottom 5 |
| 6 | cedar | Cedar | أرزة | top 5 | bottom 5 |
| 7 | orchard | Orchard | بستان | none | bottom 5 |
Amharic names are drafted by the team and marked for review.
- Ranking by season league XP, ties broken by who reached it first.
- **Rollover** (cron, when the Hijri month changes): only users with at least 20 league XP move. Bands scale with cohort size `n`: `promote = round(P × n / 30)`, `demote = round(D × n / 30)`; if `n < 10`, no demotion and at most 1 promotion; if `n < 3`, no changes. Rank 1 to 3 in cohorts of 10 or more get trophies (+30, +20, +10) and freezes (3, 2, 1), claimed in the app.
- **Boards:** My league (cohort, promotion and demotion zones, time left, own row pinned) and All-time (top 50 by XP from a KV snapshot, plus own rank or "50+").
- **Names on boards:** a generated alias by default ("Quiet Olive 42": adjective + plant + number 10 to 99, deterministic from the user id; word lists per language, no religiously weighty words), or a nickname (3 to 20 characters, blocklist), or the Quran.com name when linked.

## 13. Circles (Should)
Private groups for family, friends or a class (up to 50 members; a user is in at most 5 circles). Joined by invite link (`/join/<code>`), only the owner sees and rotates the invite. Circle board by this week's XP with "done today" marks and a cooperative weekly goal (sum of members' daily goals × 5). Owner can rename and remove members; when the owner leaves, the earliest member becomes owner; the last member leaving deletes the circle. Friends and class circles can opt in to be **found nearby** (a spot rounded to 0.01°, about 1 km; people ask to join and the owner approves). Family circles are never listed. No free text between users; optional pre-written encouragements (Could): 1 per sender per recipient per day, 3 received per day.

## 14. Me and Settings
- **Me:** name, level, XP bar, trophies, streak and freezes, activity calendar (last 13 weeks, one square per day), badges (Could), make-up fasts counter (Could), share button (Web Share API with a link), delete my data.
- **Settings:** language (English / አማርኛ / العربية), appearance (light, dark, auto), daily goal, rest day, Hijri adjustment, prayer location / method / Asr, name on boards, reminders (if built), Ramadan preview (demo only), connect Quran.com, sign out, delete account.

## 15. Notifications (Could)
Web Push, at most 2 a day, never between 22:00 and 06:00 local: streak save-nudge (20:30 if streak ≥ 3 and today not met), Iftar Together updates (request received, accepted; these count toward the cap but are always allowed), daily lesson reminder at the user's chosen hour. On iPhone, push works only after the app is installed to the home screen (iOS 16.4+). In-app indicators (a dot on Iftar Together, a toast) must work without push.

## 16. Privacy
Stored: internal id, provider ids, chosen display name, language, time zone, settings, XP, streak, day logs (with private check-in ticks), lesson progress, league membership, Ramadan logs, plan progress, iftars hosted and requested. Not stored: exact user location (only an iftar's place, shown to accepted guests), phone numbers, emails (unless Quran ID returns one; then do not store it). Delete removes everything.
