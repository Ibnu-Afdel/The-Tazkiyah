# 00 OVERVIEW

## The product in one line
Tazkiyah ("purification and growth") is a calm, installable web app that helps a Muslim grow a little every day through the Hijri year (short lessons and quizzes, a forgiving streak, the Quran, Ramadan tools) and **not break the fast alone (Iftar Together)**.

## The Ramadan need (what we tell the judges)
Ramadan is the month people most want to grow, and the month many people spend alone: reverts, students abroad, workers far from family, travellers, new arrivals in a city. Two moments matter:
1. **Preparing.** People want to arrive in Ramadan ready, and to learn each day of it, but they don't know what to read and lose the habit after a few days. Tazkiyah gives one short lesson a day, tied to the Hijri calendar (Sha'ban prepares, Ramadan has a lesson for each of its 30 days), with a streak that forgives a missed day.
2. **Iftar.** Breaking the fast alone is hard. Families and mosques have room at their table, but no simple way to say so. **Iftar Together** lets someone host an iftar ("2 seats, sisters, near Bole") and lets people nearby ask to join; the host accepts. Locations stay private until a guest is accepted.

## Who it is for
- Muslims anywhere who want a gentle daily routine of learning; first users in Ethiopia (English and Amharic) and the Arabic-speaking world.
- People away from home in Ramadan (guests), and families and mosques who want to share their iftar (hosts).

## Principles
1. **Learning first.** XP rewards learning and reflection. Acts of worship (prayer, fasting, charity, Quran reading) are tracked privately and never scored or ranked.
2. **Mercy.** One missed day never erases a long streak (freezes, one-day repair, rest days).
3. **Quiet.** At most 2 notifications a day, never at night.
4. **Zero install friction.** A link opens the app; "Try it now" starts without an account; installing to the home screen is offered, not required.
5. **Three languages.** English, Amharic (አማርኛ) and Arabic (العربية, right to left) from the first screen.
6. **Content is data.** Lessons, quizzes, sources and Quran data live in `content/`; no religious text is written in code.
7. **Free to run.** Cloudflare's free tier.

## Scope
Features and their priority (Must, Should, Could) are listed in `09-PHASES.md`. In short:
- **Must:** app shell and install, accounts ("Try it now"), Today (dates, prayer times, check-in, streak), Learn (calendar lessons, quizzes, XP, levels), Ramadan hub (day counter, suhoor/iftar times, fasting log, khatm planner), **Iftar Together**, Quran reader, "Ramadan preview" for judges.
- **Should:** Quran Listen and Memorize, memorisation plan, leagues, circles, Nearby mosques, Learn more (classical sources with an AI summary), Quran.com sign-in (Quran ID).
- **Could:** push reminders, Qibla, badges, make-up fasts, encouragements.

Not in scope: payments, chat between users, free-text posts, user-written religious content.

## Deadline and team
- Hackathon build week: Mon 7 Dec to **Sun 13 Dec 2026, 11:59 pm ET** (Mon 14 Dec 07:59 in Addis Ababa).
- Build: Wed 9 Dec to Fri 11 Dec (phases in `09-PHASES.md`). Sat 12 Dec: freeze features, fix, record the demo. Sun 13 Dec: submit (`11-SUBMISSION.md`).
- Up to 4 people, each with an AI coding agent. Two humans review every change before it is merged.

## Judging (what every decision should serve)
1. Does a real person need this? 2. Did we see it work? 3. Does the demo explain it? 4. Is it a fresh take?
AI screens the first round, so the live link, the sign-in path and the write-ups must work without us.

## After the hackathon
The app keeps growing: more languages, push reminders, deeper Quran tools and a native mobile app on the same API. Keep the API versioned (`/api/v1`), identities provider-neutral, and game rules pure functions in `shared/`, so other clients can reuse them.
