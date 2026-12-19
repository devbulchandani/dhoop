# Dhoop — QA Plan

Scope: prove the frozen product, API, solar model and browser experience in [PLAN.md](../PLAN.md) against the brief's sections 7.1 (unit), 7.2 (API + live smoke) and 7.3 (browser). This is the plan; results and recorded values live in [qa-report.md](./qa-report.md) once the live run is done. The live app is a public, auth-free shared workspace, so browser QA is also designed to leave the demo table exactly as it found it (see **Cleanup contract**).

## Test layers & exact planned commands

| Layer | Covering files | Planned command | Gate |
|---|---|---|---|
| Type check | whole repo | `pnpm typecheck` | zero errors |
| 7.1 Unit tests (solar) | `src/server/solar.test.ts` (Vitest) | `pnpm test` (or `pnpm vitest run src/server/solar.test.ts`) | all green |
| 7.1 Unit tests (client format) | `src/client/lib/format.test.ts` (Vitest) | `pnpm test` | all green |
| 7.2 API tests | `src/server/app.test.ts` (Vitest + in-process Hono) | `pnpm test` | all green |
| Build | `scripts/build.sh`, `scripts/build-lambda.mjs` | `pnpm build` | single-file SPA + bundled Lambda produced |
| 7.2 Live smoke | `scripts/smoke.mjs` | `DHOOP_URL=https://<LiveUrl> node scripts/smoke.mjs` | exit 0, all checks pass |
| 7.3 Browser QA + evidence + screenshots | `scripts/qa.mjs` (playwright-core + installed system Chrome, headless) | `BASE_URL=https://<LiveUrl> node scripts/qa.mjs` | exit 0, `result: "pass"` in `qa-artifacts/qa-results.json` |
| Local browser dry run (optional, before live) | Vite + local Hono (`pnpm dev`) | `pnpm dev` then `BASE_URL=http://127.0.0.1:5173 node scripts/qa.mjs` | same script, local data only |
| Live seed (idempotent) | `scripts/seed.mjs` | `DHOOP_URL=https://<LiveUrl> node scripts/seed.mjs` | two demo spots present |
| Deliverable audit | git, `docs/`, screenshots | `git status --short`, `git ls-files docs/screenshots` | required files tracked, no secrets |

`scripts/qa.mjs` needs `BASE_URL` (env or first CLI arg); `CHROME_PATH` overrides the Chrome binary and `QA_HEADFUL=1` runs headed for debugging. It writes `qa-artifacts/qa-results.json` (gitignored), `docs/screenshots/qa/qa-evidence.{json,md}`, and the four required screenshots. A failed assertion, a failed phase, a console error, an uncaught page error, any failed request other than `net::ERR_ABORTED` (reported as advisory), or any HTTP ≥ 400 response (including a favicon 404) makes the run exit non-zero.

## 7.1 — Unit tests: solar model (owner: solar agent, `src/server/solar.test.ts`)

| Brief requirement | Automated coverage |
|---|---|
| Jaipur 2026-12-21: noon altitude ≈ 39.6–39.9°, azimuth ≈ 180°, solar noon ≈ 12:25 IST, daylight ≈ 10.2–10.5 h, sunrise ≈ 07:05–07:25, sunset ≈ 17:25–17:45 IST | `solarPosition` at solar noon + `computeSunCalculation` for Jaipur, bounds asserted in IST; browser re-checks the model end-to-end via live API + UI totals/window times on 2026-12-20 |
| 2026-03-20 noon altitude ≈ 62.5–63.6° | equinox solar-noon altitude test |
| 09:00 IST sun in the SE quadrant | azimuth range test at 09:00 IST |
| Obstruction monotonicity (higher wall / nearer wall never adds sun) | property-style monotonicity tests over `obstructionElevationDeg` and window totals |
| h = 0 wall → all daylight in front; S-facing → all daylight; N-facing → 0 in December; E ends by solar noon; W starts after solar noon | directional/obstruction fixture tests; mirrored end-to-end by browser QA on 2026-12-20 (East morning, West afternoon, North 0 min) |
| Interval integrity: non-overlapping, positive duration, total = Σ intervals, longest = max, intervals < 60 s dropped, within daylight | interval property tests |
| Timezone: New York DST June vs December (UTC offsets differ); invalid IANA rejected | `isValidIanaZone`, `todayInZone`, `computeSunCalculation` zone tests |
| Determinism (same input + `nowMs` → identical output) | repeated-call equality test |

Exit criteria: every 7.1 assertion above exists as a named Vitest case and `pnpm test` is green. QA reviews the test names/report and records the command output in the QA report.

**Final tally on the deployed build:** **171** unit/API/client tests passing (103 solar + 63 API + 5 client format), live smoke **303 checks** passing, and live browser QA **187/187 checks with 0 advisories** (final run 20 Dec 2026, 00:23–00:25 IST, when 20 Dec was "today" in Jaipur). See [qa-report.md](./qa-report.md).

### Review follow-up edge cases (fixed and re-tested before the final build)

| Edge case from the independent adversarial review | Automated / live coverage |
|---|---|
| High-latitude day starting in daylight reports the early sunset before sunrise and keeps the early sunny span (Tromsø 2026-07-22: sunset 00:37, sunrise 01:04) | solar unit tests |
| A dropped < 60 s sunny sliver while viewing today gives consistent sunny advice (not "No direct sun"); `nextTransitionTo` never equals the current state across the ≤ 250 ms refinement window | solar unit tests |
| Day bounds for DST zones whose midnight is skipped (Santiago 2026-09-06 = 23 h; Lord Howe = 23.5 h) | client format tests |
| Collapsed Advanced field error auto-opens Advanced, shows the error, focuses the field, sends no `PUT` (live-checked with latitude `999`) | frontend live verification + team checks |
| `spotId` > 64 chars → 404 JSON on GET/PUT/DELETE/sun; request/error log paths capped at 200 chars | API tests; QA read-only live check (GET spot + sun → 404 `NOT_FOUND`) |
| 50-spot cap reconciled after create under concurrency: 45 + 10 concurrent POSTs → exactly 5 × 201 + 5 × 409 and 50 rows | API/repository tests |
| Inline data-URI favicon (no `/favicon.ico` request); mobile chart `<summary>` ≥ 44 px | QA live check (0 favicon requests, 0 console errors) + mobile checks |

## 7.2 — API tests & live smoke (owner: backend/AWS agent)

| Brief requirement | Automated coverage | QA evidence |
|---|---|---|
| `GET /api/health` → 200 `{status:"ok",service:"dhoop",version:"1.0.0"}` | `src/server/app.test.ts`; `scripts/smoke.mjs` | smoke output; QA records document status 200 |
| Demo spots seeded: `East balcony`, `West balcony` | `scripts/seed.mjs` idempotent; `scripts/smoke.mjs` | QA preflight `GET /api/spots` lists both; cards visible; spot ids captured |
| East balcony 2026-12-20 has a non-empty, positive sun total | API test on fixtures; `scripts/smoke.mjs` live | QA reads UI total/longest/windows, compares to API (`totalSunMinutes`, `longestWindow`, `intervals`), confirms morning window ends by solar noon |
| Temporary huge-wall spot has zero/reduced sun, then is deleted and confirmed absent | `scripts/smoke.mjs` (create temp spot, compute, delete, `GET` 404 / list absent) | QA independently creates `North test` via UI (facing 0°, Jaipur) and checks 0 min, then deletes via confirm dialog and refreshes |
| Invalid facing string and distance 0 → 400 with `{error:{code,message,fields?}}` | `src/server/app.test.ts` validation cases; included in smoke if implemented there | QA records the app's error-banner/field-error hooks only if the live smoke surfaces them; API shape is gated by tests + smoke |
| Root `/` HTML contains the app title | `src/server/app.test.ts`; `scripts/smoke.mjs` | QA checks document title/lang + header wordmark/tagline/badge |

Also covered by unit/API tests and not re-implemented in the browser script: CRUD validation limits, unknown keys, 50-spot cap, delete 404, `POST /api/sun/preview`, date defaults, max spots. QA reads those results from the owners and references them in the report rather than duplicating them.

## 7.3 — Browser flows (`scripts/qa.mjs`, live URL, system Chrome headless)

Phases run in this order; a phase is skipped only when a prerequisite phase hard-failed. Each check logs ✓/✗ and is persisted with expected/actual detail.

| # | Brief requirement (7.3) | Phase → concrete assertions |
|---|---|---|
| 1 | First load shows seeded East/West; East selected; status, advice, stats, chart, timeline, windows visible; no overflow | `desktop-initial`: 200 document; `app-shell`/`header`; wordmark, tagline, badge; both cards visible; East `data-selected="true"`, West not, exactly one selected; status band/heading/advice/total-sun/longest-window/sun-windows/sky-chart/day-timeline visible; loading hidden; 1440px `scrollWidth ≤ innerWidth + 1`; above-the-fold rect checks (status heading fully in first 900 px, band ≥ 90 % visible, chart ≥ 85 % visible, timeline starts in fold); no clipped labels |
| 2 | Date change to 2026-12-20 recalculates; East morning window vs West afternoon; selecting each updates status/chart/timeline | `desktop-winter-compare`: fills native `date-input`, waits for `/api/spots/:id/sun?date=…` + UI settle; UI total/longest equal API as displayed (formatDuration rounding); ≥ 1 window row; East intervals end by solar noon and West intervals start at/after solar noon (1 s tolerance for the independently refined noon crossing); UI window text contains server local times, PM for West, and differs East vs West; chart/timeline DOM signatures change when clicking West; clicking East restores its values; **screenshots:** `desktop-home.png` (1440×900), `sky-chart.png` (chart card; asserts SVG path/polyline length > 0, N/E/S/W labels, obstruction label, accessible summary mentions sunrise/sunset/obstruction), `compare.png` |
| 3 | Change to 2027-06-21 and confirm recalculation (summer totals, noon altitude); return to winter | `date-recalculation`: total differs and rises for East & West; UI total equals API; advice recorded; chart/timeline signatures update; noon altitude from API `skyPath` at solar noon is higher than winter (recorded, not guessed); returning to 2026-12-20 restores the original East values; `body` date context / input value recorded |
| 4 | Compare East vs West side-by-side numbers/bars | `desktop-winter-compare`: `spot-a-select` = East, `spot-b-select` = West (text + spotId); `compare-a`/`compare-b` each expose visible `compare-status`, `compare-total`, `compare-longest`, `compare-windows`, `compare-bar`; totals equal each spot's API total; bars non-zero; fractions resolve from fill-vs-track (or `aria-valuenow/max`); max fraction ≥ 0.97; ordering follows totals (equal totals ⇒ equal bars); optional swap A→West recalculates A to match B's figures, then A restored to East |
| 5 | Add “North test” (Jaipur, 0°, dist 10, height 5) → 2026-12-20 says no direct sun after save | `add-north-test`: opens editor from `add-spot`; fills name/city/facing/distance/height; asserts compass visible; live preview recalculates and shows no-direct-sun/0 min; Save enabled after settle; `POST /api/spots` = 201; dialog closes; toast; card appears and is selected; date stays 2026-12-20; advice starts `No direct sun reaches this spot on`; total = 0 min; API spot geometry exact; API total 0 and intervals empty; UI total = API |
| 6 | Delete North test via confirm dialog, refresh gone | `delete-north-test`: open editor for selected spot; `editor-delete` → `confirm-delete`/`confirm-cancel` visible; cancel once → card still exists; confirm → `DELETE` = 200, toast, card removed; reload → still absent; API list has no `North test` |
| 7 | Edit East height 12 → 40: total shrinks & chart/window shrinks; save; refresh persists | `edit-east-balcony`: editor opens at saved 12 m; height 40 → preview recalculates (minutes lower when parseable); Save enabled; `PUT` = 200; toast; main total < baseline and equals API; saved height 40 with facing 90°/distance 18 m unchanged; window rows shrink or clear; chart & timeline DOM change; reload → re-apply 2026-12-20, select East → lowered total persists, height 40 in API; then restore height to baseline via editor UI and confirm total returns to baseline |
| 8 | Keyboard: Tab/Enter/Space, Escape closes modal and returns focus, visible focus ring, inputs labeled | `a11y-keyboard`: Tab traversal records stops and reaches `date-input` + `add-spot`; visible focus indicator (outline/box-shadow on element or parent outline) on both; Space activates `date-next`, Enter activates `date-prev` (day diff verified); Tab to `add-spot` + Enter opens editor; 30 Tab presses stay inside dialog (trap); Escape closes and focus returns to `add-spot`; every editor `input/select/textarea` has label/aria-label/aria-labelledby/legend; editor buttons have accessible names; page buttons/links named; h1 + headings; `html[lang]`, title; header/main/footer landmarks; images have alt; visible SVGs named or aria-hidden |
| 9 | No overflow / clipped labels at 1440×900 and 390×844 | `desktop-initial`, `mobile-390`, `mobile-360`: `scrollWidth ≤ innerWidth + 1`; clipped-text heuristic flags text-bearing leaves outside viewport, text truncated by hidden overflow, and SVG labels outside the viewport/clipped by hidden ancestors; 360×800 included as a stricter sanity check (screenshot in `qa-artifacts/`, ignored) |
| 10 | Mobile essentials: cards + chart visible, date controls usable | `mobile-390`: 390×844 screenshot; cards & all Today sections rendered; `date-prev`/`date-next`/`today-button`/`add-spot` ≥ 44×44 px; `date-next` advances one day; `today-button` returns to today in Asia/Kolkata; date can be set back to 2026-12-20; East winter rows ≥ 1 |
| 11 | No uncaught console errors / failed requests | all pages: `console` type error, `pageerror`, `requestfailed`, HTTP ≥ 400 responses recorded with page label and asserted at the end. Only `net::ERR_ABORTED` failures (superseded fetch / navigation abort) are reported as advisories; any 4xx, incl. missing favicon, fails. No failures are silently ignored |
| 12 | Contrast / axe if quick | `a11y-keyboard`: no axe dependency added. Lightweight WCAG computation for `status-heading`, `advice-text`, `total-sun`, `add-spot`, `today-button`, `date-input`, muted tagline, and up to 6 rounded chips: computed fg/bg with **CSS gradient stops treated as candidate backdrops** (e.g. the status band's sun/shade/night gradients), translucent layers and element opacity composited, font size/weight, large-text flag, ratio vs 4.5/3.0 threshold — the **worst case across candidates** is reported. Recorded as evidence and reviewed manually; below-AA items are advisories that QA reports to the captain (non-gradient `url()` image layers are flagged for manual review) |
| 13 | Reduced motion / current marker (PLAN UX contract) | `a11y-keyboard`: `emulateMedia({reducedMotion:'reduce'})`; `today-button` → today; `current-marker` visible; marker `animation-name` none or duration ≤ 50 ms and transition ≤ 50 ms; any other visible element still running an animation > 50 ms is reported as an advisory |
| 14 | Screenshots are deliverables | exactly `docs/screenshots/desktop-home.png` (1440×900), `mobile-home.png` (390×844, fullPage false, scroll top), `sky-chart.png` (chart card, not the full page), `compare.png` (`compare-section` element). PNG dimensions + byte sizes verified in-script and recorded in evidence |

**Date-rollover note (final run):** when QA runs on 2026-12-20 IST, the target date 2026-12-20 is already today's default in Jaipur. `desktop-initial` then asserts that today's heading is one of the frozen status strings and that `current-marker` is visible; `desktop-winter-compare` records that the date input already shows 2026-12-20 and needs no fill/recalculation request (a conditional check is replaced by an equivalent default-date check, keeping the total at 187). The final run at 00:23–00:25 IST observed the night-variant heading **"Sun is down"** with East advice "Sun is down. First sun window: 10:39 AM–12:24 PM." and West "Sun is down. First sun window: 12:24 PM–2:08 PM."; all window times and totals were unchanged. On a non-today date the band shows the neutral "Sun on this date" and "Best window on …" copy.

## Manual / visual inspection checklist (QA agent, after the live run)

- [ ] `desktop-home.png` at 1440×900: status band, advice, totals, sky chart and timeline are all visible in the first screen; hierarchy, warm paper/ink/amber palette, serif/sans pairing, spacing, no overlap or clipped labels; no dialog/toast/skeleton visible; screenshot is not blank or mid-animation.
- [ ] `sky-chart.png`: sun-path arc and horizon are legible, N/E/S/W compass labels are visible, opposite-wall/obstruction line + label present, sun windows highlighted, chart is not clipped, accessible summary text (visible or SR-only) describes sunrise/sunset/obstruction.
- [ ] `compare.png`: both compare cards, names, status, totals, longest windows, window lists and bars present; bar fills reflect the numbers (ties render equal); no clipped names or labels.
- [ ] `mobile-home.png` at 390×844: clean stacking, header/date controls usable, no horizontal scroll, chart readable at phone width, 44 px touch targets, no clipped labels; review `qa-artifacts/mobile-360.png` at 360×800 too.
- [ ] Recorded numbers: winter East morning vs West afternoon; North test 0 min with the exact advice string; 12 m → 40 m East shrink; persistence after refresh; compare totals/bars; summer increases — all match the server snapshots in evidence.
- [ ] `qa-evidence.md` contrast table: AA results for normal/large text — the walker resolves CSS gradient stops as candidate backdrops and applies element opacity, reporting the worst case; any below-AA advisory judged and reported to the captain.
- [ ] Console/network section is empty of hard errors (or failures explained and fixed + re-run).
- [ ] Cleanup confirmation: `evidence.cleanup.finalSpots` shows exactly the two seeded demo spots, East at 12 m / 90° / 18 m and West at 270°, with no `North test`; `restoredEast` recorded as baseline (no diff) or successful restore.
- [ ] Re-run after any product fix, and re-inspect the screenshots from the final green run (not an earlier run).
- [ ] Screenshots reflect the run's honest time-of-day state: the final run was at 00:24–00:25 IST on 20 Dec 2026, when 20 Dec was "today", so `desktop-home.png`, `mobile-home.png` and `compare.png` show the dark night band / "Sun is down" status (and a "Now" marker on the timeline) while window times and totals are unchanged; README/QA report alt text and notes say so. The `sky-chart.png` card is unchanged.

## Cleanup contract on the shared live workspace

`scripts/qa.mjs` mutates real data only through the product flows (add, edit, delete), with API calls reserved for hygiene inside the same run:

1. **Preflight (before browser launch):** `GET /api/spots`; delete stale spots named exactly `North test` left by a crashed prior run; if East/West geometry has drifted from the frozen `DEMO_SPOTS` values, PUT those fields back (id, name, cityLabel kept). Missing demo spots are *not* recreated — the run fails its seed checks and the report says so.
2. **Edit safety:** the exact pre-edit East spot object is captured before opening the editor; `eastTouched` is set before clicking Save. Cleanup compares current East fields to that object and PUTs the original back if they differ.
3. **Always in `finally`:** delete any `North test` spots; restore East if needed; `GET /api/spots` again and record final state. Cleanup failure is itself a failed check and non-zero exit.
4. **Restore through the UI** is part of the normal green path (East 40 m → 12 m via editor, verified against baseline total); the API restore is the crash/failure safety net.

If the script is killed with `SIGKILL` mid-edit, the table may hold a 40 m East or a `North test` until the next run's preflight self-heals it; mention this when sharing the URL for a demo.

## Out of scope / owned elsewhere

- Solar math and API correctness are authored and unit-tested by the solar and backend agents; QA independently confirms the live integration values, not the derivation.
- No new packages are added by QA (no axe, no `@playwright/test`); `scripts/qa.mjs` uses only `playwright-core`, Node built-ins and the frozen testids.
- The public sharing model (no accounts, shared edits) is a product decision, not a defect; it is documented in the write-up and README.

## Evidence index

- `qa-artifacts/qa-results.json` — full machine-readable run (gitignored), also copied to `docs/screenshots/qa/qa-evidence.json`.
- `docs/screenshots/qa/qa-evidence.md` — human-readable checks, value summary, failed items, advisories, API snapshots, a11y, runtime log, cleanup.
- `docs/screenshots/{desktop-home,mobile-home,sky-chart,compare}.png` — required deliverables.
- `docs/qa-report.md` — concise narrative of what was run, environment, results table, recorded values, issues found/fixed, cleanup confirmation, and manual inspection notes (written after the final green live run).
