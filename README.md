# CampusFest Growth Center: Attendee Growth (Challenge A)

**RISA Labs · Growth APM assignment · Mehul Agarwal (IIT Kharagpur)**

A working command center for growing verified attendance at CampusFest 2026 in Bengaluru. It has three parts:

1. **An analytics dashboard** that measures and diagnoses performance on any snapshot date.
2. **A campaign and task manager** where the plan, owners, deadlines and data can be edited. Every edit is saved and recalculates the analytics.
3. **An embedded AI Growth Analyst & Copilot.** It answers from live app data through tools, runs calculations, recommends actions and turns them into tasks or plan changes, but only after the user confirms.

> **Live demo: https://campusfest-growth-center-sepia.vercel.app**  ·  Strategy deck: [RISA_Growth_APM_Mehul_Agarwal.pdf](RISA_Growth_APM_Mehul_Agarwal.pdf) (3 slides)

---

## 1. What the product does (mapped to the brief)

| Brief requirement | Where it lives |
|---|---|
| **Measure**: funnel, campaign KPIs, targets vs actuals, conversion rates, budgets, projected outcomes | **Dashboard**: KPI tiles against the targets in force on the selected date; funnel from sessions to verified visitors; status mix; campaign table (spend, identified, registrations, visitors, show %, cost per identified/registration/visitor, opt-outs); weekly trend against required pace; in-season projection; 2026 forecast |
| **Diagnose**: winners, laggards, bottlenecks, drivers | **Diagnosis panel** (computed by rules): bottleneck stage, run-rate alarm, no-shows, best and worst campaigns, opt-out concentration, engagement, budget pacing. Each campaign gets a **scale / change / stop flag**, with the reason shown on hover |
| **Support decisions**: prioritise, allocate, scale/change/stop | **Campaigns & 2026 Plan**: edit budget, status, decision, owner and notes per campaign; the forecast (base and stretch) re-runs on save. The copilot runs what-if budget moves without saving |
| **Manage execution**: campaigns, tasks, owners, deadlines; edits update analytics | **Tasks** board (create, edit, change status, delete) plus **Data & Assumptions**: edit daily spend and traffic, add registrations, change registration status, record check-ins, edit model assumptions and thresholds, import a new workbook, reset, view the change log |
| **AI copilot** (understand, analyse, recommend, connect to execution, handle uncertainty) | **✦ Copilot** drawer on every page, plus "Ask ✦" shortcuts on each campaign row. Gemini calls 10 tools on live data. Proposals render as **Confirm / Dismiss** cards and nothing is written without a click. It says when the data cannot answer |

---

## 2. Architecture

```
Next.js 14 (App Router, React, Tailwind, Recharts)  ──►  /api/* route handlers (Node runtime)
                                                          │
                ┌─────────────────────────────────────────┼────────────────────────────────┐
                ▼                                         ▼                                ▼
     lib/metrics.ts (all KPI maths)            lib/tools.ts (copilot tools)       lib/importer.ts (xlsx → tables)
                │                                         │
                ▼                                         ▼
     PostgreSQL: raw source tables (duplicates kept) → materialized, deduplicated clean views
                 + app tables: plan_2026, tasks, settings, change_log
     (Supabase in production · embedded PGlite for local dev, same SQL)
                                                          ▲
     lib/copilot.ts ── Gemini (function calling) ─────────┘   tool loop, max 8 steps per answer
```

- **One source of truth.** The dashboard and the copilot call the same functions in `lib/metrics.ts`, so their numbers always agree.
- **Persistence.** All edits are written to Postgres and logged in `change_log`. Clean views are refreshed after every data change.
- **Snapshot dates.** Every metric takes a date and uses only records dated up to the end of that day (IST).

---

## 3. Data cleaning rules (from the workbook's "Read me")

1. **Deduplicate import copies** on stable IDs: `activity_id`, `history_id`, `event_id`, `interaction_id`, `registration_id`, `person_id`. Raw duplicates are kept in the source tables, and every metric reads from deduplicated views (`v_*`).
2. **External people only.** 60 internal, staff and test people are excluded from identified people, registrations and visitors.
3. **A snapshot date is the end of that day in IST.** No later record appears in an earlier snapshot.
4. **Registration status** is the latest history version with `effective_at <= snapshot`. A new status is not a new person.
5. **A verified visitor** is a distinct external person with an **admitted + verified** check-in. Denied, pending and unverified records are excluded (80 on the original data). Repeat admissions count once.
6. **Spend** is the net ledger amount; negative rows are vendor credits.
7. **Impressions, clicks, reach and sessions** are anonymous counts. They are never summed into "unique people" and never treated as proof of attendance.
8. **Targets** are the version in force on the snapshot date: the launch plan before 15 Mar 2025, the revised plan after.

**Verification.** On the original data the app reproduces the deck exactly:
- 3,625 identified people
- 2,800 registrations
- 2,500 confirmed
- **2,050 verified visitors** (1,925 registered + 125 walk-ins)
- ₹2,74,000 spend, ₹134 per visitor
- 575 confirmed no-shows
- 88 waitlisted, 0 of whom attended
- Paid Social = 51% of opt-outs

---

## 4. Metric definitions

| Metric | Definition |
|---|---|
| Identified people | External people with `first_seen_at <= snapshot` |
| Registrations | External registrations with `registered_at <= snapshot` |
| Confirmed / cancelled / waitlisted / interested | Latest status at the snapshot |
| Verified visitors | Unique external people with admitted + verified check-in by the snapshot |
| Show rate (campaign) | Registrants of the campaign who became verified visitors ÷ campaign registrations (only after the event) |
| Visitor attribution | Campaign of the person's first registration; else `first_campaign_id`; else "walk-in / no campaign" |
| Cost per identified / registration / visitor | Net campaign spend ÷ outcome |
| Engaged share | Registrants with a brochure download, question or nurture-email click ÷ registrants |
| Opt-out rate | Distinct people who opted out ÷ identified people (per campaign) |
| Run-rate alarm | (registration goal − current registrations) ÷ days to event; alarm if the trailing 14-day rate is below 85% of that |
| In-season projection | Registrations + trailing 14-day rate × days left; visitors = registrations × assumed show rate (69%, [A]) + walk-ins (125, [A]) |

---

## 5. Targets and forecast model (detailed calculations)

### 2025 baseline per campaign [D]

| Campaign | Spend | Identified | Regs | Visitors | ₹/identified | Ident→reg | Show % | ₹/visitor |
|---|---|---|---|---|---|---|---|---|
| Student Referrals | 19,000 | 410 | 350 | 275 | 46 | 85% | 79% | **69** |
| Organic Search | 14,000 | 290 | 250 | 195 | 48 | 86% | 78% | 72 |
| College Partnerships | 31,000 | 500 | 450 | 385 | 62 | 90% | **86%** | 81 |
| Community Groups | 16,000 | 250 | 200 | 165 | 64 | 80% | 83% | 97 |
| Campus Ambassadors | 42,000 | 600 | 520 | 390 | 70 | 87% | 75% | 108 |
| Paid Social | 93,000 | 960 | 680 | 340 | 97 | 71% | 50% | **274** |
| Creator Partners | 59,000 | 490 | 350 | 175 | 120 | 71% | 50% | **337** |

### 2026 forecast method

For each campaign with a 2026 budget `B` and 2025 spend `S`:

- `CPI = S ÷ identified_2025`. If `B < S`, multiply by the plan row's `cpi_factor`, since the least efficient spend is cut first. Paid Social uses 0.8 [A].
- If `B ≤ S`: identified = `B ÷ CPI`.
- If `B > S`: identified = `S ÷ CPI + (B − S) ÷ (CPI × 1.6)`. The **1.6× multiplier** models diminishing returns on new spend [A].
- Registrations = identified × 2025 identified→registered rate [D].
- Visitors = registrations × (2025 show rate + **4-point show-up engine lift** [A]), capped at 95%. Paid Social uses a 62% retargeting show rate [A].
- Base = Σ visitors + 125 walk-ins [D-based] + 50 waitlist saves [A].
- Stretch = base + ₹1.5L sponsor-funded reach at ₹337/visitor (445) + 250 club bulk passes + an extra 4-point show lift on registrations (130).

### Saved plan (₹3,00,000 = ₹2,80,000 media + ₹20,000 show-up engine)

| Campaign | 2025 → 2026 budget | Identified | Regs | Visitors |
|---|---|---|---|---|
| College Partnerships | 31k → **75k** | 944 | 849 | 760 |
| Student Referrals | 19k → **60k** | 963 | 822 | 679 |
| Campus Ambassadors | 42k → 50k | 671 | 582 | 460 |
| Paid Social (retargeting only) | 93k → **35k** | 452 | 320 | 211 |
| Creator Partners | 59k → **20k** | 166 | 119 | 64 |
| Organic Search | 14k → 20k | 368 | 317 | 260 |
| Community Groups | 16k → 20k | 289 | 231 | 200 |
| **Total** | 274k → 280k | **3,853** | **3,240** | **2,634** |

**Base = 2,634 + 125 + 50 = 2,809 → presented as 2,800 (+37% vs 2,050), ₹107 per visitor.**
**Stretch ≈ 3,634 → presented as 3,600 (+76%).**

**Bridge from 2025 to the base case:**
- Start: 2,050
- \+ 579 from reallocation (same channel rates, new mix)
- \+ 130 from the show-up engine
- \+ 50 waitlist saves
- = **2,809**

**Funnel check:**
- Landing sessions needed ≈ 3,853 ÷ 14.2% (2025 session→identified rate) ≈ 27.1k
- Capacity at stretch: 3,600 × 1.35 visit-days per visitor [D] ≈ 4,860 visit-days, so about 2,500 on the peak day
- Peak hour ≈ 700 per hour, based on 28% of day-1 admits arriving in the 6 pm hour [D]

Every assumption is editable under **Data & Assumptions → Assumptions & thresholds**; the forecast updates immediately.

### City choice: Bengaluru [S]
- Bengaluru Urban has the most colleges of any Indian district: 1,106 (AISHE 2021-22), against Jaipur 709, Hyderabad 491 and Pune 475.
- Karnataka has the highest college density: 69 colleges per lakh people aged 18–23 (AISHE 2023-24).
- Student pool ≈ 1,106 × ~433 average enrolment ≈ 4.8 lakh [S+A].

---

## 6. Prioritisation framework (RICE) and thresholds

RICE score = Reach × Impact × Confidence ÷ Effort (person-weeks). Impact, Confidence and Effort are judgement scores, informed by the 2025 evidence.

| # | Bet | R | I | C | E | Score | Δ visitors |
|---|---|---|---|---|---|---|---|
| 1 | Show-up Engine (WhatsApp cadence, confirm-or-release, waitlist auto-promotion) | 3,240 | 2 | 80% | 2 | 2,592 | +180 |
| 2 | Squad Referrals (rewards only on verified check-in) | 2,800 | 3 | 75% | 3 | 2,100 | +371 |
| 3 | Club Squad Passes (group passes via clubs) | 1,500 | 3 | 70% | 4 | 788 | +342 (+250 stretch) |
| 4 | Sponsor-Powered Reach (sponsor-funded creators) | 5,000 | 1 | 40% | 5 | 400 | +445 (stretch only) |
| 5 | Ambassador 2.0 (paid on verified check-ins) | 1,500 | 1 | 60% | 3 | 300 | +46, show rate 75% → 82% |

**Deprioritised:**
- broad Paid Social prospecting (₹274/visitor, 50% show, 12% opt-outs)
- creators on our own budget (₹337/visitor)
- a celebrity headliner (cost, can't be tested early, capacity risk)
- early-bird discounts (people who register 30–60 days out show up least, 63%)

**Decision flags in the app** (editable):
- **After the event:**
  - scale if ₹/visitor ≤ ₹110 **and** show rate ≥ 78%
  - stop if ₹/visitor > ₹150
  - otherwise change
- **Before the event:** show rates are unknown, so cost per registration is compared with the blended average:
  - scale if ≤ 0.8× the blended average
  - stop if > 1.5× the blended average
  - otherwise change
- **Opt-out guardrail:** above 5% of identified people downgrades a scale flag to change; above 10% forces stop.

---

## 7. The AI copilot

**Model:** Gemini (`gemini-3.8-flash` by default, set with `GEMINI_MODEL`) through Google AI Studio, with native function calling.

**Tools** (all read live data unless noted):

| Tool | Purpose |
|---|---|
| `get_overview` | Funnel, targets in force, attainment, rates, pacing, projection at a date |
| `get_campaign_metrics` | Per-campaign KPIs plus the flag and its reason |
| `get_trend` | Weekly or daily series with period-on-period change |
| `get_insights` | The rule-based diagnosis |
| `get_plan_forecast` | Saved plan and forecast, or a what-if with budget and assumption overrides (not saved) |
| `list_tasks` | Tasks, filtered by status, campaign or owner |
| `run_sql` | One read-only `SELECT` on the clean views, for questions the other tools don't cover. It is checked for a single statement, SELECT/WITH only and no forbidden keywords, then wrapped in `SELECT * FROM (…) LIMIT 200` |
| `propose_task` / `propose_plan_change` | Draft actions shown as Confirm / Dismiss cards; written only when the user clicks Confirm (`/api/actions`) |
| `get_data_limits` | What the dataset cannot answer |

**Grounding rules** (system prompt):
- Every number must come from a tool result in the current turn.
- Facts are tagged [Data]; model inputs and judgement are tagged [Assumption].
- The snapshot date selected in the UI is passed automatically.
- Follow-ups re-query the data, so answers stay correct after the data changes.
- Confirmations and dismissals are written into the chat history, so the copilot knows what was actually saved.
- Questions about unique reach, causal uplift, venue capacity, price, demographics or reasons for no-shows get an explicit "the data can't answer this", plus what data would be needed.

### Demo workflow (insight → decision → action → updated analytics)
1. Set the snapshot to **15 Mar** and ask: *"How are we doing against target and where is the bottleneck?"*
   - The copilot calls `get_overview` and `get_insights`.
   - It reports registrations at 49% of the revised goal and a pace of 29.9 per day against 58.5 needed.
2. Follow up: *"Which campaign is least efficient and why?"*
   - It calls `get_campaign_metrics` and finds Creator Partners at ₹237 per registration.
3. *"If we move ₹30k from Paid Social to Referrals, what happens to the 2026 forecast?"*
   - It calls `get_plan_forecast` with overrides and quantifies the change in visitors.
4. *"Do it and create a task for the owner."*
   - It shows two proposal cards. Click **Confirm**: the plan changes and the task appears on the Tasks board.
   - The forecast tiles update and the change log records it.
5. Ask: *"How many unique people did our ads reach?"*
   - It explains that reach and sessions are anonymous counts that can't be deduplicated into people, and offers what *can* be measured.
6. Change the data (for example, edit a spend row or add a verified check-in under Data & Assumptions), then ask again. The answer reflects the change.

---

## 8. Setup

### Run locally (no accounts needed)
```bash
npm install
cp .env.example .env.local        # leave DATABASE_URL empty → embedded PGlite in ./.pglite
npm run seed                      # optional: first request seeds automatically
npm run dev                       # http://localhost:3000
```
- Add `GEMINI_API_KEY` to `.env.local` to enable the copilot (free key: https://aistudio.google.com/apikey).
- PGlite is single-process. Run only one server against `./.pglite`, and delete that folder to start fresh.

### Deploy (free tiers): Supabase + Vercel + Google AI Studio
1. **Supabase**: either add it from Vercel → Storage → Supabase (the integration sets `POSTGRES_URL` automatically; this is how the live demo is set up), or create a project yourself → **Connect** → copy the **Session pooler** connection string into `DATABASE_URL`.
2. **Seed once** from your machine: `DATABASE_URL="postgresql://…" npm run seed` (about 30–60 s; prints 3625 / 2800 / 2050).
3. **Gemini**: create an API key in Google AI Studio.
4. **Vercel**: import the GitHub repo → set the environment variables `DATABASE_URL`, `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`) → Deploy.
5. Open the URL. To restore the original data later: **Data & Assumptions → Import / reset**.

### Tests
```bash
npm test   # metrics vs known totals · every copilot tool incl. SQL-guard attacks · agent loop with a stubbed model
```

---

## 9. Testing performed

| Test | Result |
|---|---|
| Totals vs manual pandas analysis (identified, regs, confirmed, visitors, spend, per-campaign table) | Exact match |
| Snapshot integrity: a 13 Apr check-in is invisible on 12 Apr; targets switch on 15 Mar | Pass |
| Edit Paid Social spend by +₹50k | Blended ₹/visitor 134 → 158, Paid Social 274 → 421 |
| Add verified check-in / unverified check-in | +1 visitor / not counted |
| Plan edit (Paid Social budget 35k → 5k) | Forecast base 2,809 → 2,628; restored on revert |
| Copilot proposal → Confirm | Task created, logged, visible on board |
| SQL guard: `DELETE`, stacked `; DROP`, `WITH … UPDATE` | All rejected |
| Agent loop (stubbed model): parallel tool calls → proposal → final answer | Pass |
| Query speed (materialized clean views) | 35–70 ms per dashboard query |

---

## 10. Tools used

| Tool / library | Plan | Use |
|---|---|---|
| Next.js 14, React 18, Tailwind CSS, Recharts | Open source | App, UI, charts |
| PostgreSQL via Supabase | Free tier | Persistent database |
| PGlite (@electric-sql/pglite) | Open source | Local embedded Postgres |
| node-postgres (`pg`), SheetJS (`xlsx`) | Open source | DB driver, workbook import |
| Google Gemini via `@google/genai` | AI Studio free tier | Copilot (function calling) |
| Vercel | Hobby (free) | Hosting |
| Claude (Anthropic) | — | Pair-programming and analysis assistant; all numbers were re-verified against the dataset in code |

No templates were reused. Everything was written for this assignment, and all metrics were verified against an independent pandas analysis of the same workbook.

---

## 11. Known limitations

- **Attribution is relational, not causal.** A visitor is credited to their first registration's campaign. Uplift from sponsors, creators or reminders cannot be proven from this data.
- **2026 numbers are forecasts.** They extrapolate 2025 channel rates, and the multipliers (1.6× marginal cost, +4-point show lift, retargeting factors, waitlist saves) are assumptions, editable in the app.
- **Missing from the dataset:** venue capacity, ticket price, revenue, demographics, college names and reasons for no-shows. The copilot says so instead of guessing.
- **Before the event**, the in-season visitor projection uses a single assumed show rate (69%), and campaign flags use relative cost per registration because show rates are unknown.
- **The SQL tool's safety** relies on a validator plus a row-limit wrapper. For production, point it at a read-only database role.
- **No authentication.** It's a single-team demo, and the change log records "user" or "copilot (user-confirmed)".
- **PGlite** (local mode) is single-process and not for production. Use Supabase when deployed.

## 12. Sources
- RISA Labs Growth APM assignment and the CampusFest 2025 attendee workbook (synthetic data).
- AISHE 2021-22 district college counts (reported via inkl / Deccan Herald coverage).
- AISHE 2023-24 college density for Karnataka: Deccan Herald, "Karnataka continues to record highest college density in India".
