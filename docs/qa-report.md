# Dhoop — Live Browser QA Report

**Verdict: PASS** — final run on the post-review build: **187 / 187 checks passed, 0 failed, 0 advisories**, **9 / 9 phases completed**, **0 console errors, 0 uncaught page errors, 0 failed requests, 0 HTTP ≥ 400 responses**. Exit code 0.

| | |
|---|---|
| **Target** | `https://iwnn62f6llwzqfbogfx4kpohqu0hzdyx.lambda-url.ap-south-1.on.aws` (the deployed `dhoop` stack, `ap-south-1`) |
| **Final run window (UTC)** | 2026-12-19T18:53:09.523Z → 2026-12-19T18:55:05.263Z (≈ 115.7 s) |
| **Final run window (IST)** | **Sunday 20 Dec 2026, 00:23:09 → 00:25:05 IST** — 20 Dec 2026 was *today* in Jaipur at run time |
| **Environment** | Google Chrome **159.0.8154.108** (installed system Chrome, headless) via **playwright-core 1.66.1**; Node **v26.7.0**; macOS; locale `en-US`, browser time zone `Asia/Kolkata`; viewports 1440×900, 390×844, 360×800 at device scale 1 |
| **Command** | `BASE_URL=https://iwnn62f6llwzqfbogfx4kpohqu0hzdyx.lambda-url.ap-south-1.on.aws node scripts/qa.mjs` |
| **Script** | [`scripts/qa.mjs`](../scripts/qa.mjs) — plain Node ESM + `playwright-core` + Node built-ins; no `@playwright/test`, no axe, no new packages |
| **Plan** | [docs/qa-plan.md](./qa-plan.md) |
| **Evidence** | [docs/screenshots/qa/qa-evidence.md](./screenshots/qa/qa-evidence.md) (76,621 B) · [qa-evidence.json](./screenshots/qa/qa-evidence.json) (121,654 B) · `qa-artifacts/qa-results.json` (identical JSON, gitignored) |
| **Screenshots** | [desktop-home.png](./screenshots/desktop-home.png) · [mobile-home.png](./screenshots/mobile-home.png) · [sky-chart.png](./screenshots/sky-chart.png) · [compare.png](./screenshots/compare.png) |

This report describes **only the final run**. QA changed **no product source**: only `scripts/qa.mjs` and QA/docs files among the QA-owned paths. The evidence committed under `docs/screenshots/qa/` is that final run's output.

## 1. Gates on the final build

| Gate | Result | Run / verified by |
|---|---|---|
| `pnpm typecheck` (tsc --noEmit) | exit 0, no errors | captain/team, final tree |
| `pnpm vitest run` | **171 / 171 passed** — **103** solar-model tests (`src/server/solar.test.ts`) + **63** API tests (`src/server/app.test.ts`) + **5** client-format tests (`src/client/lib/format.test.ts`); see [test-results.log](./test-results.log) | captain/team, final tree |
| Live smoke — `node scripts/smoke.mjs` | **303 checks passed** (dynamic count) against the live stack, including temp-spot cleanup — see [smoke-live.log](./smoke-live.log) | captain/team, deployed stack |
| Live browser QA — `scripts/qa.mjs` | **187 / 187 checks**, 0 failed, 0 advisories; 9/9 phases; 0 runtime errors | QA agent, this report (final run) |
| Visual inspection of deliverables | clean — see §5 | QA agent (`read_image` review of the regenerated screenshots) |
| Workspace cleanup | exactly two seeded spots remain; East balcony restored to 12 m; no `North test` | QA agent, evidence `cleanup.finalSpots` |
| Read-only live spot checks (QA follow-up, after the final run) | 65-character `spotId` → **404 JSON** `{"error":{"code":"NOT_FOUND","message":"Spot not found."}}` for both `GET /api/spots/:id` and `/sun?date=2026-12-20`; a clean live page load made **4 requests, 0 favicon requests** (inline data-URI SVG icon), **0 console errors**; heading "Sun is down", advice "Sun is down. First sun window: 10:39 AM–12:24 PM.", `current-marker` visible | QA agent, separate curl + read-only Playwright session after the final QA run |

The captain's proof files under `docs/` corroborate the counts: `test-results.log` reports 3 test files / **171 passed** (103 solar, 63 app, 5 client format); `smoke-live.log` ends with "Smoke tests passed (**303 checks**)"; and `aws-proof.txt` shows the stack's `LastUpdatedTime` as `2026-12-19T18:48:11Z` (00:18:11 IST) — before the final QA run began at `18:53:09Z` — confirming the QA run executed on the final build.

### Run history (for traceability — superseded runs are not used in any result above)

1. **19 Dec 2026 IST:** first green run (187/187, 0 advisories) on the build before the adversarial-review fixes — superseded and not used.
2. After the review fixes and redeploy, an intermediate run began at **00:17:36 IST on 20 Dec** and overlapped the final deployment window (the final build finished ≈ 00:18:15 IST). It reported 186/186 with **one contrast advisory** that was a script measurement false positive: 20 Dec had become "today", so the status band switched to the dark `.is-night` gradient (`background: linear-gradient(128deg, rgb(38,53,64) 0%, rgb(32,45,54) 58%, rgb(27,39,47) 100%)`, `background-color: transparent`), and the script's ancestor walk fell through to the paper behind it. That run is **not** used.
3. The script's contrast walker was fixed to treat gradient stops as candidate backdrops and to apply element opacity (no product change), the date-rollover assumptions were handled, and the **final run started 00:23:09 IST on the completed final build** — this report.

## 2. What the final run executed

`scripts/qa.mjs` drives the live app as a user would: real clicks, typing, keyboard input, waiting on the app's own `/api` responses and rendering. Each phase hard-fails on its own assertions, then the run continues where independent evidence is still useful. Prerequisite phases that fail cause dependent phases to be skipped (none were skipped in the final run).

| Phase | Status | Time | What it proves on the final run |
|---|---|---|---|
| `desktop-initial` | completed | 3,052 ms | 200 document; header wordmark/tagline/badge; exactly one selected card with East balcony selected by default; status band, heading, advice, total, longest window, sun windows, sky chart, timeline all visible on first load; loading hidden; 1440 px no horizontal overflow; above-the-fold geometry; no clipped labels. **Date rollover:** the date input opened on **2026-12-20 = today**; the live heading **"Sun is down"** is one of the three frozen strings and `current-marker` is visible on first load. |
| `desktop-winter-compare` | completed | 35,864 ms | Target 2026-12-20 is already the default today date, so the conditional check confirmed **no fill/recalculation request was needed** (see §4 note on check count). East morning window, West afternoon window; UI totals/longest/windows match the live API; compare defaults, figures, bars, swap A→West and restore; clean screenshots; sky-chart geometry/labels/accessible summary. |
| `date-recalculation` | completed | 29,679 ms | Set **2027-06-21** via the native date input (`/sun` 200): both spots rise from 1 h 45 min to 4 h 11 min; noon altitude rises 39.649° → 86.51°; chart & timeline DOM change; visible date context shows 2027 / 21 Jun; returning to 2026-12-20 (`/sun` 200) restores the East winter values. |
| `mobile-390` | completed | 7,228 ms | 390×844 screenshot (night band); cards, status, advice, stats, sky chart, timeline, windows rendered; no horizontal overflow; no clipped labels; 44 px touch targets; date-next advances 2026-12-20 → 2026-12-21; Today returns to **2026-12-20** (today in IST); date input set to 2026-12-20; East winter rows ≥ 1. |
| `mobile-360` | completed | 3,328 ms | 360×800 sanity: no horizontal overflow, all key sections rendered, rows ≥ 1, no clipped labels. |
| `add-north-test` | completed | 4,225 ms | Add "North test" (Jaipur, facing 0°, distance 10 m, height 5 m) through the dialog; preview pending state (`aria-busy`) then recalculates; preview shows 0 min; `POST /api/spots` 201; dialog closes; toast; card appears and is selected; date stays 2026-12-20; advice is the no-direct-sun string; UI total 0 equals API 0 with no intervals; saved geometry exact. |
| `delete-north-test` | completed | 6,252 ms | Open editor from the selected card; `editor-delete` → confirmation with `confirm-delete` / `confirm-cancel`; cancel keeps the spot; second attempt confirms → `DELETE` 200, toast, card removed; page reload → still absent; API no longer lists it. |
| `edit-east-balcony` | completed | 15,963 ms | Editor opens at saved 12 m; height → 40; preview recalculates; Save → `PUT` 200, toast, main total shrinks; saved geometry height 40 with facing 90° / distance 18 m; window rows go 1 → 0 (empty state); chart & timeline DOM change; reload → the date resets to **2026-12-20 (today, no re-apply needed)** → lowered total persists and height is 40 in the API; restore to 12 m via the editor → total back to 1 h 45 min. |
| `a11y-keyboard` | completed | 6,667 ms | Landmarks, headings, lang/title, alt text, button/link names, SVG naming; contrast evidence (gradient stops + opacity aware); Tab traversal, focus rings, Space/Enter button activation; Enter opens editor; 30-Tab focus trap; Escape closes and returns focus to `add-spot`; all editor controls labelled; reduced-motion current marker. |

### Runtime error log

Across the desktop page (all reloads), the 390 and 360 mobile pages: **console errors 0 · uncaught page errors 0 · failed requests 0 · HTTP ≥ 400 responses 0**. The live bundle carries an inline data-URI favicon, so no `/favicon.ico` request is made (the separate clean-load check above recorded 0 favicon requests); the local-dev-only 404 seen during early scripting is not applicable to the deployed app. No advisories were recorded in the final run. `net::ERR_ABORTED` failures from superseded fetches would be reported as advisories rather than hard failures; none occurred.

## 3. Recorded live values

The raw API values below are taken from the live server during the final run; the UI strings are what the page rendered. **Rounding note:** API `durationMinutes` / `totalSunMinutes` are rounded to **two decimal places** (hundredths of a minute — e.g. 104.5 and 104.49). Only the display path (`formatDuration`, mirrored on the server and in the UI) rounds to one decimal minute first and then to whole minutes, so both **104.5** and **104.49** render as **"1 h 45 min"**, and **251.02** renders as **"4 h 11 min"**. QA checks UI minutes against that exact display rule and records raw API totals alongside.

### 3.1 Sun windows and totals

| Date | Spot | UI total (and API raw) | Longest window (UI) | Sun-window row(s) | API intervals | Wall elevation | Noon altitude (API sky path) |
|---|---|---|---|---|---|---|---|
| 2026-12-20 (**today**) | **East balcony** (90°) | **"1 h 45 min of direct sun"** — API **104.5 min** | "Longest window 10:39 AM – 12:24 PM · 1 h 45 min" | **1** row: `10:39 AM – 12:24 PM · 1 h 45 min` | 10:39 AM–12:24 PM (ends at solar noon) | **33.69°** (chip "Wall 34°") | **39.649°** at 12:20 IST (az 178.711°) |
| 2026-12-20 (**today**) | **West balcony** (270°) | **"1 h 45 min of direct sun"** — API **104.49 min** | "Longest window 12:24 PM – 2:08 PM · 1 h 45 min" | **1** row: `12:24 PM – 2:08 PM · 1 h 45 min` | 12:24 PM–2:08 PM (starts at solar noon) | 33.69° | 39.649° |
| 2027-06-21 | **East balcony** | **"4 h 11 min of direct sun"** — API **251.02 min** | "Longest window 8:17 AM – 12:28 PM · 4 h 11 min" | **1** row: `8:17 AM – 12:28 PM · 4 h 11 min` | 8:17 AM–12:28 PM | 33.69° | **86.51°** at 12:30 IST (az 185.361°) |
| 2027-06-21 | **West balcony** | **"4 h 11 min of direct sun"** — API **251.02 min** | "Longest window 12:28 PM – 4:39 PM · 4 h 11 min" | **1** row: `12:28 PM – 4:39 PM · 4 h 11 min` | 12:28 PM–4:39 PM | 33.69° | **86.51°** |

Supporting API facts for 2026-12-20 in Jaipur: sunrise **07:15:02 IST**, sunset **17:33:36 IST**, solar noon **12:24:19 IST**, daylight **618.56 min**. The chart card shows "Sunrise 7:15 AM / Sunset 5:33 PM" and "1 window"; the compare/timeline numbers agree with the table. On both dates and for both spots, the UI totals, longest-window minutes and window rows matched the live `/api/spots/:id/sun?date=…` responses. For the winter date, East's interval ends at solar noon and West's starts at solar noon (within the 1 s tolerance described below; plus UI text checks: AM times for East, PM for West, East ≠ West text).

**Boundary nuance (transparency):** the East window ends at `2026-12-20T06:54:19.687Z` and the West window starts at the same instant — the sun's meridian crossing. The API's separately refined solar-noon maximum is `2026-12-20T06:54:19.232Z`, **0.455 s earlier** (independent binary refinements of the azimuth crossing and of the maximum altitude). QA's "East ends by solar noon / West starts at or after solar noon" assertion therefore allows a **1 s** tolerance; both windows meet the noon boundary to within half a second, and the UI shows the same "12:24 PM" boundary on each side. The "at 12:20 / 12:30 IST" noon-altitude points are the nearest sampled sky-path points and are labelled by their true sample times, not exact transit values. The solar-noon definition is unchanged by the final build.

**Status copy in this run — today vs date-only wording.** The final run began at **00:23 IST on Sunday 20 Dec 2026**, so 2026-12-20 was **today** in Asia/Kolkata. On first load the date input already showed **2026-12-20** and the status band rendered its live "right now" variant: **dark navy night gradient**, moon icon, eyebrow **"RIGHT NOW"**, heading **"Sun is down"** (one of the three frozen headings) and current-time advice:

- East balcony: **"Sun is down. First sun window: 10:39 AM–12:24 PM."**
- West balcony: **"Sun is down. First sun window: 12:24 PM–2:08 PM."**

A **"Now"** marker sits at the start of the 24-hour timeline. Those current-state strings are computed from the live clock; the windows, totals, sky chart and compare figures for the date are unchanged. For the summer date **2027-06-21** (not today) the band showed the neutral heading **"Sun on this date"** with "Best window on Mon, 21 Jun: 8:17 AM–12:28 PM (4 h 11 min)." (East) / "…12:28 PM–4:39 PM (4 h 11 min)." (West). On a later calendar date, selecting 2026-12-20 similarly shows the neutral heading "Sun on this date" with "Best window on Sun, 20 Dec: 10:39 AM–12:24 PM (1 h 45 min)." The values in the table are identical to those recorded on 19 Dec IST (when 20 Dec was not today).

### 3.2 Selection, compare and recalculation

- **Selecting West balcony:** West's card gets `data-selected="true"`, East's becomes false; UI total/longest/windows match the West API values; advice changes to "Sun is down. First sun window: 12:24 PM–2:08 PM."; sky-chart and timeline DOM signatures change; clicking East again restores East's earlier total and window text.
- **Compare (unmodified defaults):** `spot-a-select` = **East balcony**, `spot-b-select` = **West balcony** (by option text and `spotId`). Both cards expose visible status, total, longest, windows and bar. Both cards' status phrase is **"Sun is down"** (moon icon; same date, same clock). Totals: A **"1 h 45 min of direct sun"** (matches East API 104.5 → displayed 105), B **"1 h 45 min of direct sun"** (matches West API 104.49 → displayed 105). Bars are the fill elements inside their tracks: A inline width **100%**, measured 425 px of a 427 px track (**0.995**); B inline width **99.99%**, measured **0.995**; both are normalized to the larger total (104.5) and render equal. Windows: A `10:39 AM – 12:24 PM · 1 h 45 min`, B `12:24 PM – 2:08 PM · 1 h 45 min`.
- **Compare swap (optional check):** setting A to West recalculates A's figures to match B's card (after: select "West balcony", total "1 h 45 min of direct sun", status "Sun is down", windows "12:24 PM – 2:08 PM · 1 h 45 min"); the displayed figures change from East's window list; selecting East restores A. (East and West tie in displayed duration but not in timing.)
- **Summer recalculation:** displayed totals rise 1 h 45 min → **4 h 11 min** for both spots; API 104.5 → 251.02 (East) and 104.49 → 251.02 (West); noon altitude 39.649° → **86.51°**; chart and timeline DOM change; the band switches to "Sun on this date" with the "Best window on Mon, 21 Jun…" advice; the visible date context shows 2027 / 21 Jun. Returning to 2026-12-20 restores the original East values (total and window text).

### 3.3 Add / edit / delete flows

| Flow | Observed on the live app (final run) |
|---|---|
| **Add "North test"** | Dialog opens from `add-spot` (title "Add a spot"). Opening preview before edits: **"3 h 29 min of direct sun"** (default south-facing draft). Name `North test`; city select Jaipur (default); compass (`editor-compass`) visible; `editor-facing` = **0**, `editor-distance` = **10**, `editor-height` = **5**; all echoed by the API. During preview refresh, `editor-preview` reported `aria-busy="true"` and the visible "Updating…" pill. Final preview: **"0 min of direct sun"**, "No direct sun on this date.", "Opposite wall **26.6°** above horizon", "0 windows" (preview-only notice). Save → **POST /api/spots 201**, dialog closes, toast **Added “North test”.**, card appears and is selected, date remains **2026-12-20**. Main band (20 Dec is today, after midnight): heading **"Sun is down"**; advice **"No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction."**; total **"0 min of direct sun"**; longest "No sun window"; sun-windows shows the empty-state text "No direct sun windows on this date…" (**0 rows** — the empty-state paragraph is not counted as a row). API: total **0 min**, **0 intervals**, geometry Jaipur (26.9124, 75.7873, Asia/Kolkata), facing 0°, distance 10 m, height 5 m. |
| **Delete "North test"** | Editor delete → confirmation (`confirm-delete` / `confirm-cancel` visible, focus in the alertdialog). **Cancel:** confirmation disappears, North test still in the list and the editor stays open. Second delete → confirm: **DELETE /api/spots/:id 200**, dialog closes, toast **Deleted “North test”.**, card removed. Reload → still gone. API list: no North test. |
| **Edit East balcony 12 → 40 m** | Editor opens with height **12**; preview before: **"1 h 45 min of direct sun"**, window `10:39 AM – 12:24 PM · 1 h 45 min`. After typing **40**: pending state observed (`aria-busy`), preview recalcs to **"0 min of direct sun"**, "No direct sun on this date.", **"Opposite wall 65.8° above horizon"**, "No sun window". Save → **PUT 200**, dialog closes, toast **Saved “East balcony”.**, main total **0 min** and the no-direct-sun advice ("No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction."); the band heading stays the live **"Sun is down"** because 20 Dec is today. Saved geometry height **40**, facing **90°**, distance **18 m**; sun-window rows go **1 → 0** (empty state) and chart + timeline DOM change. After **reload**, the date resets to today = **2026-12-20**, so no date re-apply was needed; with East selected the page shows **0 min** again, and the API confirms height 40 with total 0 / no intervals. Restoring height **12** via the editor brings the total back to **1 h 45 min** with 1 row, and the API returns to the 104.5-min / 1-interval baseline. |

### 3.4 Accessibility, keyboard and responsive results

**Headings/landmarks/names (final run):** header, main, **nav** and footer landmarks present; **15** visible headings including an `h1` ("dhoop."); **9** visible button/link controls, **0** unnamed; language attribute and document title present; **0** images without `alt`; **0** visible SVGs without `aria-label`/`aria-labelledby`/`<title>`/`aria-hidden`; **0** unnamed controls overall. QA's two earlier advisories (missing `<nav>` landmark; unnamed decorative compare-glyph SVGs) were fixed in product before the final build and are absent from the final evidence.

**Editor form:** all **12** controls labelled — `editor-name`, `editor-city`, `editor-cityLabel`, `editor-latitude`, `editor-longitude`, `editor-timezone`, `editor-facing`, `editor-distance`, `editor-height` via associated labels, and the three sliders (`editor-facing-slider`, `editor-distance-slider`, `editor-height-slider`) via `aria-label`; all **8** editor buttons have accessible names.

**Keyboard-only run:**
- Tab traversal visited **9 stops** in one pass from the top: the skip link (inside `app-shell`), **date-prev → date-input → date-next → today-button → add-spot** — all five target controls reached. `date-input` and `add-spot` show a visible focus indicator (outline/box-shadow) when focused.
- **Space** on `date-next` advanced **2026-12-20 → 2026-12-21**; **Enter** on `date-prev` moved it back to **2026-12-20**.
- From the keyboard alone, **Tab** reached `add-spot` and **Enter** opened the editor dialog. **30 Tab presses stayed inside** the dialog (0 escapes, 17 distinct focus targets visited). **Escape** closed the dialog and focus **returned to `add-spot`**.
- `today-button` set the date to today in Asia/Kolkata (**2026-12-20**), and `current-marker` was visible on that date.
- **Reduced motion:** with `prefers-reduced-motion: reduce` emulated, `matchMedia` reported true; `current-marker` had `animation-name: none`, animation duration and transition duration **1e-06 s**; no visible element kept a CSS animation longer than 50 ms.

**Contrast (computed colors against effective backgrounds; all pass WCAG AA for their text size):**

| Element | Ratio (worst case) | AA threshold |
|---|---|---|
| Status heading (large text, 40 px / 600; on the worst night-gradient stop) | **11.00 : 1** | 3.0 : 1 |
| Advice text (14.5 px / 400; element opacity 0.9 blended over the gradient → effective fg rgb(223,220,213)) | **9.24 : 1** | 4.5 : 1 |
| Total-sun value (12 px / 600; light text on the translucent chip over the worst dark stop) | **7.36 : 1** | 4.5 : 1 |
| Add-spot button (ink on pale sun) | 10.47 : 1 | 4.5 : 1 |
| Today button | 12.31 : 1 | 4.5 : 1 |
| Date input | 13.91 : 1 | 4.5 : 1 |
| Muted header tagline | **5.52 : 1** | 4.5 : 1 |
| Chips/badges (6 sampled: "Today", "Clear-sky estimate", "East · 90°", "Wall 34°", "West · 270°", "1 h 45 min of direct sun") | **5.78 – 12.31 : 1** | 4.5 : 1 |

**How these were measured:** the walker collects the element's color, its opacity and every ancestor background layer. Where a surface is painted with a CSS gradient (notably `.status-band.is-night`: `linear-gradient(128deg, rgb(38,53,64) 0%, rgb(32,45,54) 58%, rgb(27,39,47) 100%)`), each gradient stop becomes a candidate backdrop; translucent layers and element opacity are composited over every candidate, and the **worst-case contrast across candidates** is reported. For the night band the worst stop is `rgb(38,53,64)`; the "total-sun" chip's translucent amber tint composites to `rgb(71,79,78)` over that stop. This is a lightweight check, not a full axe-core audit.

**Responsive / overflow (document `scrollWidth` vs `innerWidth`):** 1440 → 1440; 390 → 390; 360 → 360; no horizontal document overflow at any width, and no clipped or off-screen labels at any width (the detector ignores screen-reader-only text, intentional horizontal carousels and below-the-fold content, and document overflow is asserted separately). At 1440×900 on first load: status heading 128–170 px, status band 79–254 px, sky chart 358–625 px, timeline 391–475 px — all fully inside the first 900 px (visible fraction 1.0). Mobile touch targets at 390: `date-prev` **44×44**, `date-next` **44×44**, `today-button` **68×44**, `date-input` **184×44**, `add-spot` **118.7×44**, spot card **252×117** — all ≥ 44 px. The spots row on ≤ 390 px is a deliberate horizontal rail: East balcony is fully visible and West balcony's card peeks at the right edge until swiped (the document itself does not overflow, and the West card is present and selectable — see §7).

## 4. Script-side changes made during QA (no product changes)

The first local dry run and the first live runs surfaced only test-harness assumptions; all were fixed in `scripts/qa.mjs` before the final run:

1. **Duration display rounding** — the UI renders `formatDuration` as round-to-0.1-min then whole minutes; the API returns 2-decimal minutes (104.49 → displayed 105 → "1 h 45 min"). QA now mirrors the display rule exactly and records raw API minutes beside displayed minutes.
2. **Summer noon altitude** — the check read the raw calculation for the summer date while the winter value came from the summarized object; it now uses the summarized `skyPath` noon point for both (39.649° winter, 86.51° summer).
3. **Clipped-label heuristic false positives** — screen-reader-only 1 px labels, cards inside the intentional horizontal spots rail and labels below the fold were being flagged; the detector now ignores those while keeping document-overflow checks and hidden/clip-ancestor truncation checks.
4. **Tab traversal** — the pass continues until all header/list controls have been reached; on the final run, starting from the top, that took 9 stops (see §3.4).
5. **Clean screenshots** — `prepareShot` releases focus before capturing, removing focus rings / selection highlights; all four deliverables were regenerated clean in the final run.
6. **Empty sun-window state** — `countRows` reports 0 rows for the "No direct sun windows on this date" empty state, so the 12 → 40 m check shows rows 1 → 0 rather than treating the empty paragraph as a row.
7. **Contrast on CSS gradients (final refinement)** — after the date rollover made 20 Dec "today", the status band switched to the dark `.is-night` gradient with transparent `background-color`; the original ancestor-only walk fell through to the paper behind it and reported false 1:1–1.03:1 ratios in an intermediate run (186/186 with one advisory). `collectContrast` now treats computed gradient stops as candidate backdrops, composites translucent layers and element opacity, and reports the worst case. Final run: heading **11.00:1**, advice **9.24:1**, total chip **7.36:1**, all passing; **0 advisories**. No product change was made for this.
8. **Date rollover / stable check count** — `todayIST()` now resolves to 2026-12-20; `setDate` recognizes the input already shows the target and skips the fill/response wait; a new `initialTodayStatus` record stores the live heading + marker for evidence; and the conditional winter-recalculation check is replaced by **"date: 2026-12-20 is already the default today date (no recalculation request needed)"**, keeping the run at **187 checks**. The date-change path is still exercised by 2027-06-21 and the return to 2026-12-20 (both `/sun` 200).

No product defect was found by the final live run; the earlier a11y advisories were fixed in product and the contrast advisory was a script measurement issue.

## 5. Screenshot inspection (manual)

All four required files were opened and reviewed after the final run. They are clean: no dialogs, toasts, loading skeletons or focus rings. **Because the run was at 00:24–00:25 IST on 20 Dec 2026 and 20 Dec was then "today" in Jaipur, the screenshots show the honest night-time state: a dark navy status band, eyebrow "RIGHT NOW", heading "Sun is down", current-time advice, a moon icon and a "Now" marker at the start of the timeline — while the windows (10:39 AM–12:24 PM / 12:24 PM–2:08 PM), totals (1 h 45 min) and sky chart are unchanged.** The docs and alt text say so.

| File | Dimensions / bytes | What it shows and what QA looked for |
|---|---|---|
| [docs/screenshots/desktop-home.png](./screenshots/desktop-home.png) | **1440×900 · 245,668 B** | Top of the live app at 1440×900: header with wordmark "dhoop.", tagline, date control (20/12/2026), Today, "Clear-sky estimate" badge; sidebar "Your spots" 2/50 with East balcony selected (East · 90°, Wall 34°, 1 h 45 min direct sun) and West balcony; the **dark `is-night` status band**: "RIGHT NOW", "Sun is down", "Sun is down. First sun window: 10:39 AM–12:24 PM.", light-on-dark chips "1 h 45 min of direct sun", "Longest window 10:39 AM – 12:24 PM · 1 h 45 min", date chip; sky-path card; Sun windows card with 7:15 AM sunrise / 5:33 PM sunset, 24-hour timeline with a **"Now"** marker at the left edge and the amber window, legend and window row; the Compare heading and selectors just enter at the bottom. Legible, aligned, unclipped, on-palette; status band, chart and timeline fully above the fold. |
| [docs/screenshots/mobile-home.png](./screenshots/mobile-home.png) | **390×844 · 129,137 B** | Mobile layout at 390 px: header + badge, date controls and Today (all 44 px tall), "Your spots" rail with the East balcony card fully visible and West balcony's card peeking at the right (horizontal rail), the **dark "RIGHT NOW / Sun is down" band** with advice and light chips, and the start of the sky-path card. No horizontal page scroll; text wraps cleanly; the chart card continues below the fold. |
| [docs/screenshots/sky-chart.png](./screenshots/sky-chart.png) | **528×442 · 33,465 B** | The full chart card (Sky path — "Where the sun travels", Facing East · 90° chip, legend, plot, caption, "Chart details in text"): altitude 0–90° axis, azimuth grid, **N / E / S / W / N** labels, "In front of this spot" band, **"Opposite wall · 34°"** line, dashed blocked sun path, amber direct-sun arc (10:39–12:24) and the "Clear-sky geometry (not a weather forecast)" caption. SVG has 20 shapes, 4 paths/polylines with non-zero length (287.1 units total) and non-zero bounding boxes; the accessible title/description referenced via `aria-labelledby` yields **740 characters** of summary text mentioning sunrise, sunset and obstruction. The card is identical to the earlier run (same 33,465-byte capture; the chart does not depend on the clock). |
| [docs/screenshots/compare.png](./screenshots/compare.png) | **944×587 · 72,134 B** | The `compare-section` element in default state: "Compare two spots", Spot A = East balcony, Spot B = West balcony, both cards with the **moon icon and "Sun is down"** status phrase, **1 h 45 min** of direct sun, "100% of the larger total" labels and full amber bars, longest window 10:39 AM – 12:24 PM vs 12:24 PM – 2:08 PM, opposite-wall facts (33.7° above horizon, 18 m away · 12 m high), sunrise–sunset and "All sun windows · 1" rows. Nothing clipped; the two bars render equal for equal displayed totals. |

A 360×800 sanity capture was also taken during the run at `qa-artifacts/mobile-360.png` (gitignored, 123,582 B): same clean layout with the dark night band, no overflow, header and cards wrap without clipping.

## 6. Cleanup audit of the shared live workspace

The app has no accounts; QA therefore treats the live table as shared state and restores it in a `finally` block even if a phase fails.

- **Preflight (start of final run):** `GET /api/spots` returned **2** spots — `East balcony`, `West balcony`; no stale `North test`; no demo-geometry drift needed resetting; no preflight error.
- **During the run:** North test was created, previewed, cancelled-once then deleted through the UI (toast `Deleted “North test”.`; post-delete reload check passed). East balcony was raised to 40 m, persisted across a refresh, then restored to **12 m** through the editor; the restored total matched the 104.5-min API baseline and 1-row window before the `finally` cleanup ran.
- **Cleanup (`finally`):** `deletedNorth: []` (already removed by the UI), `restoredEast.alreadyBaseline: true` (no diff to restore), `errors: []`. **Final `GET /api/spots`:**

| spotId | Name | Facing | Distance | Height |
|---|---|---|---|---|
| `d1e3b64d-8f33-4bd1-819b-0b6dd4323778` | East balcony | 90° | 18 m | **12 m** |
| `ae5d4e7d-b9ea-4c27-ba2e-64f3e09ab247` | West balcony | 270° | 18 m | **12 m** |

The captain runs the idempotent seed and live smoke (303 checks) after QA's run. No temporary spot or raised wall was left behind.

## 7. Residual notes and things not covered

- **Demo video not recorded.** [docs/demo-script.md](./demo-script.md) is a 2:28 shot-by-shot script (updated for the date rollover); no video exists in the repository yet. This is the remaining user-side submission step.
- **Browsers/devices:** executed in installed desktop Chrome at three viewport widths; no Safari/Firefox/Edge or real-device pass. Responsive checks use viewport emulation, not touch hardware.
- **Contrast:** lightweight computed-style measurement of 13 key text elements, gradient-stop and opacity aware, rather than axe-core; a full axe audit on every state was not run (no new packages added).
- **Visual regression:** the four screenshots were inspected for this run; there is no pixel-diff baseline in CI.
- **Time-of-day semantics and screenshots:** on 20 Dec 2026 (IST) the selected date was today, so the band showed the live night state ("Sun is down", dark gradient, "Now" marker) and the committed screenshots reflect that honestly. The windows/totals/chart for the date are unchanged by the clock. On a later date, the same selection shows the neutral "Sun on this date" heading; on 20 Dec during daytime it would show "Shade right now" or "Sun is on this spot now" with current-time advice. This is intended behavior, not missing status copy.
- **Mobile spots rail:** at 390 px and below the two spot cards sit in a horizontal swipe rail (West balcony peeks at the right edge). The page itself does not overflow, touch targets are ≥ 44 px, and both cards are reachable; noted as a deliberate design choice, not a defect.
- **Public workspace:** no auth is by design; QA's mutation of live data is confined to the scripted `North test` + temporary East edit and is restored. Anyone else editing the workspace while the script runs could cause a failure; the final run was executed with the product frozen and no other writers.
- **AWS-side proof** (stack outputs, health, logs) is maintained separately by the captain in `docs/aws-proof.txt`; this report covers the browser/API contract only.

## 8. Evidence index

- [docs/screenshots/qa/qa-evidence.md](./screenshots/qa/qa-evidence.md) — human-readable final-run evidence (76,621 B): phase table, summary, all checks, per-element values, API snapshots, accessibility, runtime log, preconditions and cleanup.
- [docs/screenshots/qa/qa-evidence.json](./screenshots/qa/qa-evidence.json) — the same evidence as machine-readable JSON (121,654 B, committed proof).
- `qa-artifacts/qa-results.json` — identical machine JSON written by the final run (gitignored); `qa-artifacts/mobile-360.png` and any `failure-*.png` are gitignored scratch.
- [scripts/qa.mjs](../scripts/qa.mjs) · [docs/qa-plan.md](./qa-plan.md) · [docs/writeup.md](./writeup.md) · [docs/demo-script.md](./demo-script.md) · [docs/architecture.svg](./architecture.svg)
- README: [../README.md](../README.md)
