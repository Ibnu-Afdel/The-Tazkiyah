# 07 IFTAR TOGETHER (Must: the feature the demo is built around)

## The idea
Someone with room at their table (a family, a student house, a mosque, a restaurant owner) **hosts an iftar**: a Ramadan date, a meeting area, a number of seats ("up to 2 people") and who it is for. People nearby see it, **ask to join**, and the **host accepts or declines**. Only accepted guests see the exact place. Nobody breaks the fast alone.

## Words used in the app
Host, guest, iftar, seats, "Ask to join", "Accepted", "Waiting for the host", "Full", "Cancelled". Keep them identical across screens. All strings in en, am, ar.

## Host an iftar
Form (one screen, sensible defaults, everything editable until the day):
| Field | Rule |
|---|---|
| Date | A day of Ramadan (from today to the end of Ramadan; in Ramadan preview, preview Ramadan days). Default: today, or the next Ramadan day |
| Meeting time | Default: 20 minutes before iftar (Maghrib) at the place; the app shows the iftar time for that place and date |
| Place | Picked on a map or "Use my location". Stored exactly (`lat`, `lon`) and also as an **area spot** rounded to 0.01° (about 1 km) |
| Area name | Short public label typed by the host, 3 to 40 characters, such as "Bole, near Edna Mall". Hint: "Don't write your house number." |
| Address details | Private, up to 140 characters (building, floor, gate). Shown only to accepted guests |
| Kind of place | `home`, `mosque`, `restaurant`, `other` (icon and wording only) |
| Who can join | `brothers`, `sisters`, `families`, `anyone` (families = women and children with their family, or a family together) |
| Seats | 1 to 20 (default 2). A request is for 1 to 4 people (the guest plus up to 3 with them) and uses that many seats |
| Note | Optional, pick up to 3 from a fixed list (no free text): "Vegetarian food available", "Children welcome", "Wheelchair accessible", "Prayer together after iftar", "Arabic spoken", "English spoken", "Amharic spoken", "Bring nothing", "Dates and water only" |
Limits: a host has at most 2 upcoming iftars at once and 1 per day. Host must have a display name (alias by default) and must choose their own `seeker_kind` (brother or sister) once, the first time they host or join (self-declared, private, used only to match "who can join").

## Find iftars nearby
- "Find an iftar near me": asks for location only after the tap (the browser prompt), or lets the user pick a city or move a map pin. The user's location is **sent once and not stored**.
- List (and an optional map) of open iftars within **10 km** for a chosen date (default today; date chips for the next days of Ramadan). Each item: area name, distance as whole km ("~2 km"), date, iftar time at the area, kind of place, who can join, seats left, notes, host's display name. No coordinates are sent to the browser, only the rounded area spot for the map and the distance.
- Filter by who can join; iftars the user cannot join (wrong audience, full, own) are shown dimmed with the reason, or hidden by a toggle.

## Ask to join
- "Ask to join" sheet: number of people (1 to 4, not more than seats left), optional pre-written note ("I'm new in the city", "I'm travelling", "First Ramadan as a Muslim", "Student", "Coming with my family"). No free text.
- A user has at most 5 pending requests and 1 accepted iftar per day.
- The host sees requests with the guest's display name, people count, note and how many iftars the guest has attended (no-shows are not tracked in v1).
- Host **accepts** (seats are reserved) or **declines** (guest sees "The host couldn't take more people this time", no reason). Requests on a full iftar wait; if a seat frees up the host can still accept.
- **Accepted guests see:** exact place (map link that opens the phone's maps app: `geo:` on Android, Apple Maps on iOS, Google Maps link as a fallback), address details, meeting time, host's display name, and a "Can't come anymore" button that frees the seats.
- Host can remove an accepted guest (seats return) or cancel the iftar (all guests are told). Changing date or place after someone is accepted is not allowed: cancel and host a new one.
- After the iftar's date passes, it moves to "Past iftars" for 7 days, then is deleted with its requests (privacy and storage).

## Status and notifications
- In the app: a dot on the Iftar Together entry and the Ramadan hub when something changed (new request for a host, accepted/declined for a guest), and a toast on open. This must work without push.
- With push (Could): "Someone asked to join your iftar", "You're in: iftar at Bole, 6:05 pm", "The host cancelled the iftar". These are allowed even when the daily cap is reached, but never between 22:00 and 06:00.

## Safety (Must, judges will ask)
1. Exact place only after acceptance; area label checked by a blocklist and a "no digits longer than 3" rule (blocks phone and house numbers).
2. No free text between people; no phone numbers or contact details in the app.
3. Audience setting and self-declared brother/sister are respected in search and requests.
4. **Report** an iftar or a guest (reasons: unsafe, fake, inappropriate, other). Once per person per iftar. **3 reports from different users hide the iftar** until an admin reviews it (`ADMIN_TOKEN` endpoints).
5. **Block** a user: they no longer see your iftars and cannot ask to join; you no longer see theirs.
6. Safety tips sheet shown once before the first host or join: meet in a public place first if unsure, tell someone where you are going, sisters' iftars should be hosted by sisters or families, leave if you feel unsafe. (Tips are general safety advice; keep them short and plain.)
7. Rate limits: create 3 a day, requests 10 a day, reports 10 a day per user.

## Demo mode (judges in December)
When `DEMO_MODE=1` and the user has Ramadan preview on:
- `GET /iftars/nearby` also returns **demo iftars** generated around the given location (6 to 8, deterministic from the rounded location, spread 1 to 8 km, mixed audiences, seats and notes), marked `demo: true` and shown with a small "Demo" tag. Demo hosts accept requests automatically after 5 seconds, so the judge sees the full flow (ask → accepted → place revealed). Demo iftars are never written to D1.
- The judge can also host a real iftar in the preview Ramadan; it appears in their own list.

## Data (see `03-DATA-MODEL.md`)
`iftars`, `iftar_requests`, `iftar_reports`, `user_blocks`, plus `users.seeker_kind`. Nearby search: index on `(status, date, area_lat)`; query a lat band (±0.1° for 10 km) and filter by distance in code (haversine), max 50 results.

## API (see `04-API.md`)
`POST /iftars`, `GET /iftars/nearby?lat&lon&date`, `GET /iftars/mine`, `GET /iftars/:id`, `PATCH /iftars/:id`, `POST /iftars/:id/cancel`, `POST /iftars/:id/requests`, `POST /iftars/:id/requests/:requestId/accept|decline|remove`, `POST /iftar-requests/:id/withdraw`, `POST /iftars/:id/report`, `POST /users/:id/block`, `GET /iftars/updates` (unseen changes, for the dot).

## Acceptance checks
- Two browsers (host and guest, two guest accounts) in the same area: host creates "2 seats, sisters"; a brother account sees it dimmed; a sister account asks for 1; host accepts; guest now sees the exact place and address details; seats left = 1; guest withdraws; seats left = 2.
- No API response to a non-accepted user contains `lat`, `lon` or address details (integration test).
- Report three times from three accounts → the iftar disappears from nearby.
- Ramadan preview + demo mode on a fresh account in a private window: iftars appear near any location; ask to join → accepted in about 5 s.
- Works in Arabic (right to left) and Amharic, at 320 px wide.
