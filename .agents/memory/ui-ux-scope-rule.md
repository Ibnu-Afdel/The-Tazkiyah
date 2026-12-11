---
name: UI/UX Focus and Backend Guardrail
description: Standing project scope rule — focus on UI/UX and do not modify Cloudflare or D1 infrastructure
---

Do not modify Cloudflare, D1, or backend/infrastructure configuration in this project. If a backend or infrastructure check blocks local preview or UI/UX work, comment it out temporarily instead of removing or modifying it. Work through UI/UX improvements one page at a time, component by component.

**Why:** The user explicitly set this as a standing rule to keep the Cloudflare/D1 backend untouched while focusing purely on UI/UX changes.

**How to apply:** Before editing anything under worker/, wrangler.jsonc, or migrations/, verify whether it can be avoided; if a local preview blocker lives there, only comment out the minimal blocking check and note it clearly.
