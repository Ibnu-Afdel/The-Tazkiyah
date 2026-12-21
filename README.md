> **Retired (21 Dec 2026).** This was the BuildGood hackathon build of Tazkiyah. Its features (web sign-in, Iftar Together, web push) now live in the main Tazkiyah app, which runs in Telegram and in the browser from one codebase. [tazkiyah.isnaad.tech](https://tazkiyah.isnaad.tech) now serves that app. This repository is kept as the hackathon record and is no longer deployed.

<p align="center">
  <img src="public/icons/icon-192.png" width="96" height="96" alt="Tazkiyah logo" />
</p>

<h1 align="center">Tazkiyah</h1>

<p align="center">
  Grow a little every day through the Hijri year, and never break the fast alone.<br />
  <a href="https://tazkiyah.isnaad.tech">tazkiyah.isnaad.tech</a>
</p>

Tazkiyah is a free app for Muslims who want to learn their deen a little at a time and keep
going. It opens in any phone browser and installs to the home screen like a normal app. There is
no sign-up: tap **Try it now** and you are in. It works in English, Amharic and Arabic.

## What you can do

**Learn every day**
- A short lesson and quiz each day, following the Islamic (Hijri) months: Ramadan lessons in
  Ramadan, Hajj lessons in Dhul Hijjah, and so on.
- Earn XP, reach a daily goal, and keep a streak. The streak is forgiving: streak freezes, rest
  days, and a chance to repair it after a missed day.
- After a quiz, tap **Learn more** to read what the classical books say, and ask a follow-up
  question. Answers come from the books' own passages, with a link to each source.

**Read and recite the Quran**
- A full Quran reader with translation, word by word meaning, and audio from 18 reciters.
- A memorisation mode that repeats each ayah, and a review plan that shows what is due today.
- **Recite** cards for morning and evening, before sleep, after prayer and Friday.
- Connect your Quran.com account and your reading here counts toward your Quran.com streak.

**Ramadan and the special days**
- Countdowns to Ramadan and the two Eids, with a reminder to look for the new moon.
- A Ramadan hub: suhoor and iftar times, a private fasting log, a plan to finish the Quran, and
  the last ten nights.
- Short journeys for special seasons, a few minutes a day.

**Together**
- **Leagues:** a friendly league each Hijri month with people at your level.
- **Nearby:** mosques and halal food near you, and a live qibla compass.
- **Circles:** a small group of friends, family or classmates who keep each other going and send
  encouragement.
- **Iftar Together:** in Ramadan, host an iftar or find one nearby, so no one breaks the fast
  alone.

**Prayer times** are worked out on your phone for your city, with a choice of calculation methods.

## Privacy

You start as a guest with a random name; no email or phone number is needed. Fasting, prayer and
Quran progress are private and never scored or shown to others. Locations for Nearby and Iftar
are rounded and never stored against your name.

## Built with

Vue 3 and Tailwind on the front, a Cloudflare Worker (Hono) with D1 and KV behind it, installed as
a PWA. Quran text, translations and the Quran.com link use the Quran Foundation APIs. Book
passages come from [Qaf](https://qaf.ai). Places come from Makan (Isnaad's places data) and
OpenStreetMap.

## Run it yourself

```sh
npm install
cp .dev.vars.example .dev.vars   # fill in the keys you have; every one is optional
npx wrangler d1 migrations apply the-tazkiyah --local
npm run dev
```

Before a commit, run `npm run verify` (types, lint, format, tests, content checks).
`npm run deploy` builds and deploys the Worker.

Optional keys in `.dev.vars` (Worker secrets in production):

| Key | Turns on |
|---|---|
| `QF_CLIENT_ID`, `QF_CLIENT_SECRET` | Sign in with Quran.com and reading sync |
| `QAF_API_KEY` | Learn more and follow-up questions |
| `VAPID_PRIVATE_KEY` | Push reminders |
| `MAKAN_API_KEY` | Makan places in Nearby (otherwise OpenStreetMap only) |
| `ADMIN_TOKEN` | Admin endpoints |

## For developers

Read [`AGENTS.md`](AGENTS.md) first, then the docs in number order:

| File | What it covers |
|---|---|
| [00-OVERVIEW](docs/00-OVERVIEW.md) | Product, audience, scope |
| [01-ARCHITECTURE](docs/01-ARCHITECTURE.md) | Stack, structure, auth, limits, PWA |
| [02-FEATURES](docs/02-FEATURES.md) | Every feature and game rule |
| [03-DATA-MODEL](docs/03-DATA-MODEL.md) | Database tables |
| [04-API](docs/04-API.md) | HTTP API |
| [05-DESIGN](docs/05-DESIGN.md) | Look, feel, screens, accessibility |
| [06-CONTENT](docs/06-CONTENT.md) | Lessons, quizzes and Quran data in `content/` |
| [07-IFTAR-TOGETHER](docs/07-IFTAR-TOGETHER.md) | Host or join an iftar nearby |
| [08-SERVICES](docs/08-SERVICES.md) | Quran Foundation, Qaf, Workers AI, audio, maps |
| [DECISIONS](docs/DECISIONS.md) | Why things are the way they are |

## Credits

Lesson and quiz sources were researched with [Qaf](https://qaf.ai)'s library of classical books.
Quran text and word by word: Quran Foundation Content API. Translations: Saheeh International
(English), Sadiq & Sani Habib (Amharic). Recitations: mp3quran.net and cdn.islamic.network. Map
data © OpenStreetMap contributors.
