# AGENTS.md: rules for every coding agent (Codex, Claude, Replit Agent, Cursor, or any other)

Read this file fully before you write anything. Then read `docs/` in number order (`00` to `11`). The docs are the specification. If the code and the docs disagree, the docs win; if you must change a rule, record it in `docs/DECISIONS.md` in the same commit.

## What you are building
**Tazkiyah**: a mobile-first Progressive Web App (installable, works offline) that helps a Muslim learn a little every day through the Hijri year, keep a gentle streak, read and memorise the Quran, prepare for Ramadan, and **find or host an iftar nearby (Iftar Together)**. Built for a global hackathon with a Ramadan theme. Details: `docs/00-OVERVIEW.md`.

## How to work
1. **Phases in order.** Work through `docs/09-PHASES.md` one phase at a time, task by task. Do not start a phase before the one it depends on passes its checks. If you were given only some phases or one track, do only those.
2. **Commit as you go.** One commit per finished task (or a small group of closely related tasks), with a Conventional Commit message: `feat(learn): lesson player`, `fix(api): ...`, `chore: ...`, `docs: ...`, `test: ...`. Never one giant commit at the end. Never commit a broken state.
3. **Verify before every commit.** `npm run verify` (typecheck, lint, unit and integration tests, content check) must pass. Fix the cause; do not skip tests, silence type errors, or delete checks.
4. **No pushing, no branches, no pull requests** unless a human asks for it in so many words. Work on the branch you were given. When your phases are done: stop, print a short report (what is done, what is not, anything blocked), and do nothing else.
5. **Keep state in files.** After each phase update `docs/PROGRESS.md` (done, not done, known issues). Record any choice the docs did not make in `docs/DECISIONS.md` (`D-NNN | decision | reason`).
6. **Look before you claim.** For UI work, run the app and look at the screen at 375 px wide, in light and dark, in English, Amharic and Arabic. A feature is done when it works in the browser, not when it compiles.

## Hard rules
1. **Never invent APIs.** Library, Cloudflare, Quran Foundation, Qaf and browser APIs change. Check the official docs (or the package's TypeScript types, or `npm view <pkg>`) before using a function, config key or endpoint. The external services we use are described in `docs/08-SERVICES.md`; if something there looks wrong, check the official docs and record what you found.
2. **No secrets in git.** Keys live only in `.dev.vars` (local) and Worker secrets (production). Never print, log or commit them. `.dev.vars` is in `.gitignore` from the first commit.
3. **No religious text of your own.** Do not write lessons, hadith, verses, rulings, translations or virtues. Religious content comes only from `content/` (already reviewed for sources and marked `needs_review`). Missing text is a placeholder marked `status: "draft"`, never something you made up. Quran text is never typed, changed or completed by hand.
4. **No hard-coded user-facing strings.** Every string goes through i18n (`en`, `am`, `ar`). English is the source; Amharic and Arabic drafts are marked for review.
5. **Server decides.** Quiz answers are graded on the server; answer keys never reach the browser. XP is awarded on the server only. The client never decides the date.
6. **Privacy.** Store no exact user location (round it, see `docs/07-IFTAR-TOGETHER.md`). Never log tokens or personal data. Every SQL query is parameterised.
7. **Free tier.** Cloudflare free-tier limits in `docs/01-ARCHITECTURE.md` are requirements.
8. **Small modules, no dead code, no commented-out code, descriptive names.** Game rules are pure functions in `shared/` with unit tests.
9. **Do not edit `content/`** except as `docs/06-CONTENT.md` allows. It is data that has already been checked.

## Definition of done (whole app)
Every Must item in `docs/09-PHASES.md` works on the live URL on a phone, `npm run verify` passes, `docs/PROGRESS.md` is current, and the judge path in `docs/11-SUBMISSION.md` works in a private browser window.
