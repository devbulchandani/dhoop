# Dhoop — Build Plan & Frozen Contracts

**One line:** Dhoop tells you exactly when the winter sun will actually reach a balcony, terrace corner, or bench — accounting for the building opposite.

**Deadline:** 23:59:59 IST, Sunday 20 December 2026. Work is one-shot, live, and submission-ready.

## Product scope (frozen)

A single responsive web app with: date navigation; saved-spot CRUD; six Indian city presets plus Advanced lat/lon/IANA timezone; a deterministic NOAA-based clear-sky solar + opposite-wall obstruction model; Today status and advice; sky-path SVG; local-day timeline and sun-window list; live editor preview via debounced `POST /api/sun/preview`; side-by-side compare; method/assumptions panel and footer. No accounts, maps, weather, notifications, payments, social, AI/LLM features, uploads, analytics, or extra services.

## Architecture (frozen)

- One AWS SAM stack, **`dhoop`**, region **`ap-south-1`**, account `894461833328` (never hardcode the account).
- One **AWS Lambda** (`dhoop-api`, Node.js 22, arm64, 512 MB, 10 s timeout, public Function URL `AuthType: NONE`). A Hono app bundled self-contained with esbuild serves `/api/*`, `/`, and SPA fallback HTML (Vite single-file build with self-hosted fonts).
- One on-demand **DynamoDB** table `DhoopSpots`, partition key `spotId` (S). Items mirror `Spot` exactly. No other table.
- Least-privilege inline IAM policy: `dynamodb:GetItem, PutItem, UpdateItem, DeleteItem, Query, Scan` on this table only, plus the Function URL permission. Env `TABLE_NAME`, `LOG_LEVEL=info`. Explicit CloudWatch log group `/aws/lambda/dhoop-api`, 14-day retention. Request logs contain method/path/status only, never bodies.
- Stack outputs include live HTTPS URL, stack name, table name, region.
- Restrictive CORS is not needed (same-origin URL); never expose DynamoDB credentials to the browser.
- Local dev: `pnpm dev` runs Vite on `127.0.0.1:5173` proxying `/api` to a local Hono server on `127.0.0.1:8787`; table name defaults to `DhoopSpots`.

## Frozen shared contracts

`src/shared/types.ts` and `src/shared/constants.ts` are captain-owned and final:

- `SpotInput`, `Spot`, `SunSpotInput`, `SunInterval`, `SunCalculation`, `SunSkyPoint`, `SunCurrent`, `ApiError`, `CityPreset`, `DemoSpot`.
- `CITIES` (Jaipur default, Delhi, Mumbai, Bengaluru, Srinagar, Leh), `DEMO_SPOTS` (East balcony 90°, West balcony 270°; both Jaipur, distance 18 m, height 12 m), `LIMITS` (`MAX_SPOTS=50`, `MIN_DATE=2025-01-01`, `MAX_DATE=2028-12-31`), `DEFAULT_CITY`.
- API routes and error shape exactly as in the brief:
  - `GET /api/health` → `{status:"ok",service:"dhoop",version:"1.0.0"}`
  - `GET /api/spots` → `{spots}` sorted created ascending
  - `POST /api/spots` → `201 {spot}`
  - `GET /api/spots/:spotId` → `{spot}` / 404
  - `PUT /api/spots/:spotId` → `{spot}` / 404
  - `DELETE /api/spots/:spotId` → `{deleted:true,spotId}` / 404
  - `GET /api/spots/:spotId/sun?date=YYYY-MM-DD` → `SunCalculation` (date defaults to today in spot zone)
  - `POST /api/sun/preview` → `{calculation}` (body: spot fields minus name, plus optional `date` defaulting to today in the supplied timezone)
  - Error body: `{error:{code,message,fields?}}`; unknown `/api/*` → JSON 404; unknown non-API GET → SPA HTML.
- Solar module signatures (pure TS, no network, imports `luxon`, `@aws-sdk` never):
  - `solarPosition(unixMillis, lat, lon): {altitudeDeg, azimuthDeg}`
  - `obstructionElevationDeg(heightM, distanceM): number`
  - `classifySun(azimuthDeg, altitudeDeg, facingAzimuthDeg, obstructionElevationDeg): "sun"|"shade"|"night"`
  - `isValidIanaZone(zone): boolean`, `isValidDateString(date): boolean`, `todayInZone(timezone, nowMs): string`
  - `computeSunCalculation(input: SunSpotInput, date: string, nowMs: number): SunCalculation` (throws RangeError for invalid date/range/zone; `current` is non-null only if `date === todayInZone(input.timezone, nowMs)`)
  - `formatLocalTime(ms, timezone): string` ("12:20 PM"), `formatDuration(minutes): string` ("2 h 00 min"), `formatDayLabel(date): string` ("Sun, 20 Dec")
- Field limits: name trimmed 1–50; cityLabel trimmed optional ≤40; latitude −90..90; longitude −180..180; valid IANA timezone; facing 0..360 (accept 360, normalize to 0); distance 1..200; height 0..200; numbers must be finite JSON numbers; unknown body keys rejected; max 50 spots; delete returns 404 if absent.

## Deterministic demo acceptance

On `2026-12-20` in Jaipur: East balcony (90°) has a non-empty morning window ending by solar noon; West balcony (270°) has a non-empty afternoon window starting at/after solar noon. Total and longest durations come from the server. North-facing (0°) in Jaipur in December gets zero minutes. Raising a 12 m opposite wall at 18 m to 40 m shrinks the East balcony window and total. Demo spots are illustrative; the editor's "North test" flow is real and temporary.

## UX contract & required browser hooks

Warm winter editorial direction from section 4 of the brief (paper `#F4EFE5`, surface `#FBF8F1`, ink `#1F2933`, amber `#D97706`, pale sun `#F6D59A`, cool shade `#A9BEC7`, deep night `#24313A`; self-hosted Fraunces + DM Sans via fontsource; custom sun/compass SVG mark). Desktop ≥1024: max-width ~1320, left spot sidebar ~300–320px, status band and chart/timeline pair above fold at 1440×900, compare below. Mobile 360–430: no horizontal overflow, 44px touch targets, stacks cleanly. Accessible landmarks, visible labels, keyboard dialog (focus trap, Escape, return focus), error linking, reduced-motion support, color never sole status cue, chart has text equivalent. Use all mandatory status/advice copy patterns from section 3.4 of the user brief.

Frontend must render these stable `data-testid` hooks (QA depends on them):

- shell: `app-shell`, `header`, `date-prev`, `date-input`, `date-next`, `today-button`, `loading`, `error-banner`, `retry-button`, `empty-state`, `load-demo`, `toast`, `method-details`
- spots: `spot-list`, `spot-card` (one per spot; plus `data-spot-name` and `data-selected`), `add-spot`, `spot-edit`, `spot-delete` (on cards if offered; editor deletion is the required path)
- today: `status-band`, `status-heading`, `advice-text`, `total-sun`, `longest-window`, `sun-windows`, `sky-chart`, `day-timeline`, `current-marker`
- editor: `spot-editor` (dialog), `editor-title`, `editor-name`, `editor-city`, `editor-advanced-toggle`, `editor-latitude`, `editor-longitude`, `editor-timezone`, `editor-facing`, `editor-facing-slider`, `editor-compass`, `editor-distance`, `editor-distance-slider`, `editor-height`, `editor-height-slider`, `editor-obstruction-angle`, `editor-preview`, `editor-save`, `editor-cancel`, `editor-delete`, `confirm-delete`, `confirm-cancel`, `editor-error-name`, and `editor-error-<field>` for field errors
- compare: `compare-section`, `spot-a-select`, `spot-b-select`, `compare-a`, `compare-b`, each with `compare-status`, `compare-total`, `compare-longest`, `compare-windows`, `compare-bar`

Header: wordmark "dhoop.", tagline "When winter sun finds your spot", badge "Clear-sky estimate". Status headings exactly: "Sun is on this spot now", "Shade right now", "Sun is down". Editor Save disabled while pending and preview pending state visible.

## File ownership (no shared file edits; disjoint write scopes)

| Owner | Files |
|---|---|
| **Captain / lead** | `PLAN.md`, `package.json`, `pnpm-lock.yaml`, `tsconfig*.json`, `vite.config.ts`, `vitest.config.ts`, `.gitignore`, `.env.example`, `index.html`, `src/shared/**`, `src/server/static.d.ts`, `scripts/build.sh`, `scripts/deploy.sh`, `samconfig.toml`, `template.yaml` (review/fixes), `README.md` final review, git commits/pushes, actual AWS deploy + seed + final live verification |
| **Solar agent** | `src/server/solar.ts`, `src/server/solar.test.ts` only |
| **Backend/AWS agent** | `src/server/validation.ts`, `src/server/repository.ts`, `src/server/app.ts`, `src/server/lambda.ts`, `src/server/dev.ts`, `src/server/app.test.ts`, `infra/template.yaml`, `scripts/seed.mjs`, `scripts/smoke.mjs` only. Do not run `sam deploy`, seed, or edit package/lock/config files. Return exact commands/results for captain. |
| **Frontend agent** | `index.html`, `src/client/**` only. (Do not edit theme config, package files, shared files, index.html if that conflicts — index.html is assigned to frontend, captain provides initial shell.) |
| **QA/docs agent** | `scripts/qa.mjs`, `docs/qa-plan.md`, `docs/qa-report.md`, `docs/architecture.svg`, `docs/writeup.md`, `docs/demo-script.md`, `docs/screenshots/**`, `README.md`. Does not edit product source/package/config/infra. |

Lockfile/dependencies are installed once by the captain. Teammates request additions via message rather than touching manifests. `PLAN.md` is updated only by the captain.

## Workstream sequence

1. Captain scaffolds contracts/config and starts install; verifies AWS identity, region, GitHub auth; installs SAM in background.
2. Spawn Solar, Backend/AWS, Frontend, and QA/docs concurrently with disjoint ownership. First vertical slice: health + HTML.
3. Captain builds + deploys SAM vertical slice early, then integrates solar/API/frontend. Teammate results reviewed and independently re-tested.
4. Captain seeds, runs live smoke, Playwright QA + screenshot inspection, fixes issues.
5. Independent adversarial reviewer (fresh `subagent`) audits math/edge cases/security/UX/hackathon rules; real findings fixed and re-verified (including redeploy when runtime changes).
6. Docs, proof, final git commit, public GitHub push (`gh` authenticated), final Definition-of-Done audit. No subagent left running.

## Environment facts at kickoff

- Workspace: `/Users/devbulchandani/dhoop` (empty checkout dir at start); project root is this directory as `dhoop/`.
- Node v26.7.0, npm 11.19.0, pnpm 9.12.1, git 2.47.1, AWS CLI 2.37.0, `gh` authenticated as `devbulchandani`, Chrome 159 installed, `playwright-core` installed in project.
- AWS caller verified: account `894461833328`, root (user handles `aws login`; no need to pause). No existing stacks/tables in `ap-south-1`.
- SAM CLI: installing with Homebrew; fallback is direct CloudFormation/CLI packaging if unavailable.

## Outcomes log (captain fills in)

- [x] Dependencies installed and contracts frozen (pnpm 9.12.1; runtime + dev dependencies installed; lockfile committed)
- [x] Solar module + tests green (`src/server/solar.ts`; 103 tests at final, NOAA position independently matched by the reviewer)
- [x] Backend API + tests green; infra template validated (Hono routes, DynamoDB repository, SAM template; 63 API/repository tests; `sam validate --lint` valid)
- [x] Frontend complete and integrated (React 18/Vite 6 single-file SPA; self-hosted Fraunces + DM Sans; real SVG chart/timeline; editor live preview; compare; 5 client format/DST tests)
- [x] SAM stack `dhoop` deployed in `ap-south-1`; live URL recorded (`https://iwnn62f6llwzqfbogfx4kpohqu0hzdyx.lambda-url.ap-south-1.on.aws/`; Lambda Function URL + DynamoDB `DhoopSpots` + scoped IAM + CloudWatch log group)
- [x] Vertical slice proved early (health + HTML shell), then replaced repeatedly by the real app; final live smoke green (303 checks on 2026-12-20 IST once the demo date became today; 282 checks earlier)
- [x] Browser QA + screenshots inspected; fixes verified (final run after all fixes recorded in `docs/screenshots/qa/qa-evidence.md`; only East/West at 12 m remain)
- [x] Adversarial review findings resolved: hidden Advanced-field client error now opens Advanced and focuses the error; >64-char spotId routes return 404 and logs cap path length; post-create cap reconciliation removes excess under concurrency; high-latitude day-start daylight reports early sunset; dropped sub-60 s sunny slivers keep current/advice consistent; next transition never equals current state; client DST day bounds use Luxon `.startOf("day")`; inline favicon added; mobile chart-details target raised to 44 px. The sole non-defect note is the documented ~0.455 s gap between max-altitude solar noon and the az=180° facade boundary, within the brief's 2 s refinement tolerance.
- [x] README/writeup/demo script/architecture/proof complete (plus QA plan/report and final live evidence)
- [x] Git commits + public repo pushed; no secrets (final push verified; demo video remains the user's step)

## Team execution notes

- Four workstreams ran concurrently with disjoint ownership and shared task-board tasks: Solar (`task-1`), Frontend (`task-2`), Backend/AWS (`task-3`), QA/docs (`task-4`); the captain owned shared contracts, dependency install, build/deploy, integration and final verification.
- The captain deployed a temporary vertical slice to the real `dhoop` stack first (health + HTML), then updated the same logical resources with the integrated app; no separate or abandoned stacks remain.
- An independent reviewer (fresh subagent, no write access) audited math, edge cases, security, UX and hackathon rules after the first green live QA. Every real finding was fixed in product/tests except the documented definition nit above; the final QA and smoke runs followed those fixes.
- Final counts at handoff: 171 unit/API/client tests (103 solar + 63 API/repository + 5 client format/DST), 303 live smoke checks, and the final browser-QA result recorded in `docs/qa-report.md`.
