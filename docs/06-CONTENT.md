# 06 CONTENT (the data in `content/` and how to use it)

`content/` holds data that has already been researched and checked for sources. **Do not edit it by hand** (except the version bump below), do not rewrite it, and do not generate more religious content. Read it, validate it, ship it.

Lesson and quiz sources were researched with Qaf's library of classical books (Quran, the six hadith books, and the scholars in `learn/sources/trusted_authors.json`). Everything religious is marked `needs_review: true` until a scholar signs it off; the app shows it (we ship with `ALLOW_UNREVIEWED=1`).

## Map
```
content/
  version.json                         {"version": "2026.12.12"}  bump on any content change (cache key)
  learn/
    en/ am/ ar/                        same ids in every language
      chapters.json                    18 chapters (Foundations, 12 months, 5 day-by-day seasons)
      lessons/<lessonId>.json          105 lessons
      questions/<chapterId>.json       210 questions in 18 files (NO answers here)
    keys/answers.json                  {"<questionId>": "<correct option id>"}  SERVER ONLY
    sources/learn_more.json            {"<questionId>": ["<Qaf passage id>", ...]}  1 to 3 ids per question, all 210
    sources/trusted_authors.json       Qaf author ids used for search filters
  journeys/<lang>.json                 seasonal journeys (Muharram, Sha'ban, Ramadan, Dhul Hijjah): one small action per day; draft_needs_review
  quran/
    index.json                         114 surahs (Juz' Amma first) + sources + basmala
    surahs/<n>.json                    ayahs: Arabic (QPC Hafs), English, Amharic
    words/<n>.json                     word by word (transliteration, English meaning)
    reciters.json                      Listen (17) and Memorize (18) reciters
    listen-timings/<reciterId>.json    whole-surah audio URL + ayah start/end times
    recitations.json                   surahs and ayahs tied to a time of day (morning/evening, sleep, Friday...) with their narration; needs_review
```

## Learn
### `chapters.json`
```json
{ "reviewPassRatio": 0.7,
  "chapters": [
    { "id": "e01", "month": 1, "kind": "event", "title": "Muharram, day by day",
      "theme": "The Hijrah and Musa, up to Ashura",
      "lessonIds": ["e01_d01", "...", "e01_d10"], "days": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      "reviewQuestionIds": ["q_e01_01a", "..."], "status": "needs_review" } ] }
```
- `month`: Hijri month 1–12, or `null` for Foundations (`f00`).
- `kind`: `"event"` for day-by-day seasons (`e01`, `e07`, `e08`, `e09`, `e12`); absent for normal chapters (`f00`, `m01`–`m12`).
- `days` (optional, same length as `lessonIds`): the Hijri day each lesson opens on in its month. In month chapters the day-13 lesson is the White Days lesson.
- Chapters are listed in Hijri order: Foundations, then each month followed by its event chapter.
- `reviewQuestionIds`: the Chapter Review set; pass at `ceil(reviewPassRatio × count)`.
The rules for locking and the event card are in `02-FEATURES.md` §6.

### `lessons/<id>.json`
```json
{ "id": "e09_d01", "chapter": "e09", "title": "Intend from the night", "needs_review": true,
  "steps": [
    { "type": "read", "title": "The intention", "body": "…", "arabic": null },
    { "type": "choose", "questionId": "q_e09_01a" },
    { "type": "truefalse", "questionId": "q_e09_01b" } ] }
```
`arabic` is an optional exact Arabic phrase (a du'a or a short text); show it right to left in Naskh at 1.15× size above the body. Ids: `f00_l1`, `m01_l1`, `e09_d01` (event lessons are numbered by day).

### `questions/<chapterId>.json`
```json
[ { "id": "q_e09_01a", "type": "choose",
    "prompt": "For the Ramadan fast, when is the intention made?",
    "options": [ {"id": "a", "text": "From the night, before Fajr"}, {"id": "b", "text": "…"} ],
    "explanation": "Whoever does not intend the fast from the night has no fast.",
    "source": "Sunan Abi Dawud; Sunan al-Nasa'i (sahih per al-Albani); Ibn Uthaymin, …",
    "needs_review": true } ]
```
- `type`: `choose` (options `a`–`d`) or `truefalse` (options `true`, `false`).
- Option ids are the same in every language; shuffle visually, always submit the id.
- `explanation` and `source` are shown in the verdict sheet after answering.
- The correct option is **only** in `keys/answers.json`, which is compiled into the Worker and never copied to the public build.

### `sources/learn_more.json` and `trusted_authors.json`
Each question has 1 to 3 Qaf passage ids chosen ahead of time. The Worker reads them with `GET https://api.qaf.ai/v1/passages/{id}?locale=ar|en` (no search quota used). Search (`POST /v1/search`, filtered to `trusted_authors.json`) is only a fallback when a read fails. Only ids are stored, never passage text. See `08-SERVICES.md`.

## Quran
### `index.json`
`{ "_source": {...}, "basmala": "…", "surahs": [ { "n": 114, "nameAr": "سُورَةُ النَّاسِ", "name": "An-Naas", "meaning": "Mankind", "ayahs": 6, "basmala": true }, … ] }`. Juz' Amma comes first in the list; sort by `n` where needed. `basmala: false` for Al-Fatihah (the basmala is its first ayah) and At-Tawbah.

### `surahs/<n>.json`
`{ "n": 1, "ayahs": [ { "n": 1, "g": 1, "ar": "بِسۡمِ …", "en": "In the name of Allah, …", "am": "በአላህ ስም …" } ] }`. `g` is the global ayah number (1–6236) used by Memorize audio URLs. `ar` is the QPC Hafs text: show it **only** in the Quran font (`08-SERVICES.md`), never in Naskh or Manrope (the marks will break). Never trim, edit or re-type it. Arabic UI shows no translation.

### `words/<n>.json`
`{ "n": 1, "lang": "en", "ayahs": [ [ ["bis'mi", "In (the) name"], ["l-lahi", "(of) Allah"] ], … ] }`: per ayah, a list of `[transliteration, English meaning]` in word order. Shown when a word is tapped in the reader. English only for now.

### `reciters.json`
- `listen[]`: `{ id, name, nameAr, popular, mp3quranRead, missingSurahs[] }` (plus `quranComTimingsRecitation` for one reciter). The audio URL and timings are in `listen-timings/<id>.json`. If the surah is in `missingSurahs`, fall back to `alafasy`.
- `memorize.reciters[]`: `{ id, bitrate, name, nameAr, popular }`; audio URL = `memorize.urlPattern` with `{bitrate}`, `{id}`, `{globalAyah}` filled in.
- Show `popular` reciters first.

### `listen-timings/<id>.json`
`{ "_source": "mp3quran.net recitation 123 (audio and ayah timings).", "surahs": { "1": { "url": "https://cdn.mp3quran.net/…/001.mp3", "times": [[0, 11120], [11120, 17640], …] } } }`: one `[startMs, endMs]` per ayah, in order. Highlight the ayah whose range contains `audio.currentTime × 1000`. Some reciters have a few surahs missing (see `missingSurahs`).

## Build step (`scripts/build-content.ts`, Phase 2)
1. Validate every file against its schema (write small validators or `valibot` schemas in `shared/contentSchema.ts`) and cross-references: every `lessonIds` file exists in every language, every `questionId` in a lesson exists in that chapter's question file, every question has a key in `answers.json` whose value is one of its option ids, every question has an entry in `learn_more.json`, ids match across `en`, `am`, `ar`.
2. Copy `content/learn/{en,am,ar}`, `content/quran` and `content/version.json` into the build output under `/content/` (Vite: copy to `public/content/` in a gitignored folder, or emit with a plugin). **Never copy `content/learn/keys/`.**
3. Generate `worker/generated/answers.ts` (gitignored) from `keys/answers.json` and the Learn more ids, imported by the Worker.
4. Fail the build on any error. `npm run verify` runs this in check-only mode.

## What is NOT in `content/` (the team writes these, in i18n or small JSON, marked `needs_review` where they touch religion)
| Need | Where | Note |
|---|---|---|
| Hijri month names | i18n | en/ar from the standard list in `02-FEATURES.md`; Amharic drafted and marked |
| Check-in habit labels | i18n | 5 prayers, morning adhkar, evening adhkar, Quran, fasting, charity |
| League names and descriptions | i18n | Names in `02-FEATURES.md` §12 |
| Alias word lists | `shared/aliasWords.ts` | Adjectives and plants per language; no religiously weighty words |
| Iftar notes, request notes, report reasons | i18n | Lists in `07-IFTAR-TOGETHER.md` |
| Safety tips | i18n | Plain safety advice, no religious claims |
| Prayer city list | `shared/cities.ts` | 20–40 cities with lat, lon, time zone (start with Addis Ababa, Dire Dawa, Mekelle, Bahir Dar, Hawassa, Jimma, Harar, Nairobi, Cairo, Riyadh, Makkah, Madinah, Dubai, Istanbul, London, Toronto, Washington DC, Minneapolis, Kuala Lumpur, Jakarta) |
| Special days list (Ashura, Arafah, Eids, White Days, last ten nights) | `shared/specialDays.ts` | Dates only, by Hijri month/day; no virtue text |
| Badge names | i18n | Streak milestones, chapter badges, season badges, first lesson |
| Encouragement phrases | i18n | Simple kind words ("Keep going", "Proud of you"); religious phrases only if a reviewer adds them |
If something needs religious wording that is not in `content/`, leave a placeholder (`status: "draft"`) and list it in `docs/PROGRESS.md` for a human reviewer.

## Changing content later
Bump `content/version.json`, run the build step, commit. Lessons are added only by a human with sources, then marked `needs_review` until reviewed.
