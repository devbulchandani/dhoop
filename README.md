# Dhoop — when winter sun finds your spot

**Live app:** <https://iwnn62f6llwzqfbogfx4kpohqu0hzdyx.lambda-url.ap-south-1.on.aws> · **Source:** <https://github.com/devbulchandani/dhoop>

**One line:** Dhoop tells you exactly when the winter sun will actually reach a balcony, terrace corner, or bench — accounting for the building opposite.

![Dhoop home screen: East balcony selected for 20 December 2026 shortly after midnight IST, showing a dark night-variant status band reading "Sun is down" with 1 h 45 min of direct sun from 10:39 AM to 12:24 PM, a sky-path chart with the opposite-wall line, and a 24-hour timeline](docs/screenshots/desktop-home.png)

*Captured from the live app at about 00:24 IST on 20 Dec 2026, when 20 December was "today" in Jaipur. The band therefore shows the live right-now state — the dark night variant, "Sun is down", and a "Now" marker at the start of the timeline. The windows, totals and chart for the date are unchanged.*

Dhoop is a single responsive web app backed by one public AWS Lambda and one DynamoDB table. Pick a spot and a date; it plots the sun's path, marks the part blocked by the opposite wall, and tells you the local-time windows when direct sun actually lands on the spot. It is a clear-sky geometry estimate — not a weather forecast.

## What it does

- **Saved spots** with a nickname, city preset (Jaipur default; Delhi, Mumbai, Bengaluru, Srinagar, Leh) or Advanced latitude/longitude/IANA timezone, outward facing direction (0–360°), distance to the opposite building (1–200 m) and its height above the spot floor (0–200 m).
- **Date navigation** (previous/next day, native date picker, Today) for any day from 2025-01-01 to 2028-12-31, evaluated in the spot's own time zone.
- **Today** band: status heading, a plain-language advice line, total direct-sun minutes, the longest window, and context chips.
- **Sky-path chart**: altitude-vs-azimuth sun path for the chosen date, the spot's front half-space, the opposite-wall line with its elevation angle, and sun / blocked-daylight / night states. A full text equivalent of the chart is attached for assistive technology.
- **24-hour local-day timeline and sun-window list** with sunrise/sunset and exact local start–end times.
- **Live spot editor** with a debounced server preview: every field edit recalculates the preview before you save. Accessible dialog with focus trap, Escape-to-close, focus return, labelled inputs, inline field errors and a confirmation step for deletion.
- **Side-by-side compare** for any two saved spots on the same date: status, total, longest window, all windows and normalized bars.
- **Method and assumptions** panel in the app, plus a responsive mobile layout with 44 px touch targets.

## Try the live app

Open <https://iwnn62f6llwzqfbogfx4kpohqu0hzdyx.lambda-url.ap-south-1.on.aws> — no account or install. The workspace is shared and public, so anyone with the URL sees and can change the same spots.

1. The date defaults to today in Jaipur; make sure it reads **20/12/2026** (it already does if you visit on 20 Dec 2026). **East balcony** shows direct sun **10:39 AM – 12:24 PM (1 h 45 min)**; the amber arc sits above the **Opposite wall · 34°** line in the sky chart, and the timeline shows one direct-sun window. When you visit on 20 Dec 2026 the band shows a live right-now state driven by the clock — just after midnight that is **"Sun is down"** with the advice "Sun is down. First sun window: 10:39 AM–12:24 PM." — while the windows and totals stay the same. On a later date the same selection shows the neutral "Sun on this date" heading.
2. Select **West balcony**: its window moves to **12:24 PM – 2:08 PM (1 h 45 min)**. The sky chart and timeline update with the selection.
3. Scroll to **Compare two spots**: East vs West, same date, with totals, longest windows, all windows and bars side by side.
4. Edit **East balcony** and raise the opposite wall height from **12 m to 40 m**: the live preview drops from 1 h 45 min to **0 min** (`Opposite wall 65.8° above horizon`). Save → the advice reads "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction." and the total shows **0 min** (the heading stays the live "Sun is down" if 20 Dec is today; on another date it becomes "No direct sun on this date"). Refresh the page: the change persists. Restore 12 m when you are done.
5. **Add spot**: name `North test`, city Jaipur, facing **0°**, distance **10 m**, height **5 m** → the preview shows 0 min; save and the advice reads "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction." Delete it from the editor's confirmation dialog when finished.

If you only change data you did not create, please put it back — the demo relies on two seeded spots.

## Quick start (local development)

Prerequisites: Node.js ≥ 20 (tested on Node 26.7), pnpm (tested with 9.12), and a modern browser. Nothing AWS-related is needed for local UI work.

```bash
git clone https://github.com/devbulchandani/dhoop.git
cd dhoop
pnpm install
pnpm dev
```

- `pnpm dev` starts the local Hono API on `http://127.0.0.1:8787` and Vite on `http://127.0.0.1:5173`; Vite proxies `/api` to the API. Open <http://127.0.0.1:5173>.
- The local API uses an **in-memory repository by default**, so it works with no AWS setup and resets when the API restarts. Run `DEV_SEED=1 pnpm dev` to pre-create the two demo spots, or use **Add spot** in the UI.
- To exercise the real DynamoDB table locally, set `USE_DYNAMODB=true` (uses `TABLE_NAME`, default `DhoopSpots`, with your AWS session). See [.env.example](.env.example).

### Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Local API (in-memory) + Vite dev server with `/api` proxy |
| `pnpm typecheck` | `tsc --noEmit` across the project |
| `pnpm test` | Vitest: solar-model unit tests and API/app tests |
| `pnpm build` | `scripts/build.sh` → single-file SPA `dist/index.html`, bundled Lambda `build/lambda/index.cjs`, template copy/validation |
| `pnpm deploy` | `scripts/deploy.sh` → build → `sam build` → `sam deploy` stack `dhoop` (region `AWS_REGION`, default `ap-south-1`) → prints the live URL and writes `.dhoop-live-url` |
| `pnpm seed` | `scripts/seed.mjs` — idempotent seeding of the two demo spots (reads `DHOOP_URL`, or the stack's `LiveUrl` output) |
| `pnpm smoke` | `scripts/smoke.mjs` — live end-to-end API smoke test (same URL resolution) |
| `BASE_URL=https://<LiveUrl> pnpm qa` | `scripts/qa.mjs` — live browser QA with Playwright-core + system Chrome; writes screenshots and evidence |

### Deploy from scratch

Prerequisites: an authenticated AWS CLI session, AWS SAM CLI, Node ≥ 20, pnpm, and access to an AWS account. The stack name is `dhoop` and the default region is `ap-south-1`.

```bash
pnpm install
pnpm deploy                                    # builds, sam build, sam deploy, prints Live URL
export DHOOP_URL="$(cat .dhoop-live-url)"
pnpm seed                                      # idempotent: creates East balcony / West balcony if missing
pnpm smoke                                     # live API smoke test
pnpm qa                                        # BASE_URL may be set instead: BASE_URL="$DHOOP_URL" pnpm qa
```

`scripts/deploy.sh` uses `DHOOP_STACK_NAME` (default `dhoop`) and `AWS_REGION` (default `ap-south-1`); the live URL comes from the stack's `LiveUrl` output. No credentials are stored in the repository or printed by these scripts.

## Architecture

![Dhoop architecture: browser SPA → Lambda Function URL → one Node.js 22 Lambda → DynamoDB DhoopSpots and CloudWatch Logs, with table-only IAM and a public shared workspace](docs/architecture.svg)

Full-size, accessible diagram: [docs/architecture.svg](docs/architecture.svg).

One AWS SAM stack, **`dhoop`**, in **`ap-south-1`**. There is no server to patch, no container, no API gateway and no second function.

| AWS service / resource | What it does in Dhoop |
|---|---|
| **Lambda Function URL** (`AuthType: NONE`) | The single public HTTPS entry point. It serves the SPA HTML and the JSON API from the same origin; there is no separate web server or CDN layer. |
| **AWS Lambda `dhoop-api`** | One function: **Node.js 22, arm64, 512 MB, 10 s timeout**, running a Hono app bundled by esbuild. It serves the single-file React/Vite SPA for `/` and SPA fallback paths, handles `/api/*` (unknown API paths return a JSON 404), and runs the clear-sky NOAA solar + opposite-wall obstruction engine for every status, card, chart, timeline, compare view and editor preview. |
| **Amazon DynamoDB `DhoopSpots`** | One on-demand table in `ap-south-1`, partition key **`spotId` (S)**. Items mirror the `Spot` shape. It persists saved spots; the list is returned sorted by `createdAt`. |
| **IAM** | The Lambda's inline execution-role policy grants only `dynamodb:GetItem`, `PutItem`, `UpdateItem`, `DeleteItem`, `Query` and `Scan` **on this table**. SAM also attaches the AWS-managed `AWSLambdaBasicExecutionRole` so the function can write logs, and the public Function URL is allowed by a Lambda **resource-based policy** (`AuthType: NONE`) — not by the inline IAM policy. The browser never receives DynamoDB credentials. |
| **Amazon CloudWatch Logs** | Explicit log group **`/aws/lambda/dhoop-api`** with 14-day retention. Request logs contain method, path and status only — never request or response bodies. |

Runtime configuration on the function is `TABLE_NAME` and `LOG_LEVEL=info`. Stack outputs include the live HTTPS URL, stack name, table name and region.

**Request flow:** the browser (React + Vite single-file SPA, self-hosted Fraunces and DM Sans via Fontsource) makes same-origin `fetch` calls to the Function URL → the Hono handler validates input and, for CRUD, reads/writes `DhoopSpots` through the AWS SDK → for solar requests the pure engine computes intervals and advice → JSON or SPA HTML returns over HTTPS. Saved-spot geometry is the only persistent state; no sun result is stored.

## How it works

### Solar position

The engine follows the **NOAA Solar Calculator** equations (as compiled in Meeus, *Astronomical Algorithms*): it evaluates the sun's **altitude** and **azimuth** for a UTC instant and location, with no refraction, no finite solar-disc correction and no atmospheric correction. All calendar-day work happens in the spot's **IANA time zone** (Luxon) — never the server's or browser's zone. Solar noon is the day's maximum geometric altitude, located by refinement. DST and local clock changes follow from the zone, so a New York spot in June and December is evaluated on its own local day.

### The opposite wall

For a spot facing azimuth *φ*, with the opposite building top *h* metres above the spot floor and *d* metres away, the model treats the opposite side as a flat facade and computes one obstruction elevation angle:

```
obstructionElevation = atan2(h, d)        (0 when h = 0)
```

- 12 m at 18 m → **33.69°** (the card chip rounds it to "Wall 34°").
- 40 m at 18 m → **65.77°** (the preview shows "Opposite wall 65.8° above horizon").

At any instant the sun is **direct (`sun`)** only if it is above the horizon (altitude > 0°), inside the half-space in front of the facing direction (|azimuth − φ| < 90°), **and** its altitude is above the obstruction elevation. Otherwise daylight is `shade`; below the horizon it is `night`. A daylight hour can therefore be blocked by the wall even though the sun is up — which is the whole point of Dhoop.

### From a day to windows

- The spot's local calendar day is sampled every **60 seconds**.
- State changes (sunrise, sunset, sun appearing or disappearing behind the wall) are refined by binary search to within **250 ms**.
- Sunny runs separated by gaps under 5 s are merged; runs shorter than **60 s** are dropped.
- The sky-path chart samples every **10 minutes**. API duration fields (`durationMinutes`, `totalSunMinutes`) are rounded to **two decimal places** — hundredths of a minute, e.g. 104.5 and 104.49. Only the **display path** (`formatDuration`, mirrored in the server and the UI) rounds to one decimal minute first and then to whole minutes, which is why both 104.5 and 104.49 render as "1 h 45 min".
- Status/advice for **today** uses the current instant (`current`, with the same primary string as the advice); for other dates the `current` field is `null` and the advice describes the best window or that no direct sun reaches the spot that day.
- Everything in the engine is pure and deterministic: same geometry + date + clock → same result. The API accepts an optional `date`; omitted dates default to today in the spot's zone.

The front end never invents a number: totals, windows, bars, chart and card values are all read from server responses. Editor previews call `POST /api/sun/preview` (debounced) and are explicitly labelled "Preview only — your draft isn't saved".

### Assumptions and limitations

- **Clear-sky geometry only.** No clouds, weather, rain, humidity, pollution, haze, temperature or seasonal shading from vegetation. It is not a forecast; real sunshine can differ.
- **One flat opposite facade.** The model reduces the obstruction to a distance and a height above the spot floor. It does not model side walls, overhangs, balconies, neighbouring buildings, trees, glass/reflections or terrain.
- **Point sun, geometric.** No refraction, solar-disc size or atmospheric effects, so sunrise, sunset and window edges are geometric estimates.
- **One facing direction per spot.** A spot faces a single azimuth; a wraparound balcony is modelled as two spots.
- **Saved geometry is static.** Presets fill coordinates/time zone at edit time; a saved spot does not follow city-boundary changes or move on its own.
- **Bounds.** Dates 2025-01-01 to 2028-12-31; at most 50 saved spots.
- **Illustrative demo data.** The two seeded balconies are examples, not surveyed buildings (see below).
- **Shared workspace.** There are no accounts or per-user data; edits are visible to every visitor and can be overwritten by anyone with the URL.

## Real formulas vs seeded demo data

Only two things are seeded: the **illustrative demo spots**, inserted by `scripts/seed.mjs` (idempotent by name; it never overwrites an existing spot's edits):

| Seed | City | Coordinates / time zone | Facing | Opposite building |
|---|---|---|---|---|
| East balcony | Jaipur | 26.9124° N, 75.7873° E · Asia/Kolkata | 90° (East) | 18 m away, 12 m above the spot floor |
| West balcony | Jaipur | 26.9124° N, 75.7873° E · Asia/Kolkata | 270° (West) | 18 m away, 12 m above the spot floor |

**No sun result, window time or recommendation is seeded or hard-coded.** Every total, window, chart point and advice line is computed on request by the server's NOAA + obstruction engine from the saved geometry and the selected date — including for the demo spots. The automated QA compares UI totals against live API responses (`totalSunMinutes`, `longestWindow`, interval lists). The engine is real; the two balconies are illustrative. There is no live weather, maps, geocoding or external data source involved.

## Data model and API reference

Types live in [`src/shared/types.ts`](src/shared/types.ts); limits live in [`src/shared/constants.ts`](src/shared/constants.ts).

### `Spot`

```ts
{
  spotId: string;            // server-assigned id (DynamoDB partition key)
  name: string;              // nickname, trimmed 1–50 chars
  cityLabel?: string;        // optional display label, trimmed ≤ 40 chars
  latitude: number;          // −90..90
  longitude: number;         // −180..180
  timezone: string;          // valid IANA zone, e.g. "Asia/Kolkata"
  facingAzimuthDeg: number;  // outward facing, clockwise from true north; 0..360 accepted, 360 → 0
  obstructionDistanceM: number; // 1..200
  obstructionHeightM: number;   // 0..200 (top of the opposite wall above the spot floor)
  createdAt: string;         // ISO-8601 (server)
  updatedAt: string;         // ISO-8601 (server)
}
```

`SunCalculation` (responses) contains `date`, `timezone`, `computedAt`, `sunrise`/`sunset`/`solarNoon` (ISO instants or `null`), `daylightMinutes`, `obstructionElevationDeg`, `intervals[]` (`start`, `end`, `durationMinutes`), `totalSunMinutes`, `longestWindow`, `advice`, `skyPath[]` (`at`, `altitudeDeg`, `azimuthDeg`, `state: "sun" | "shade" | "night"`) and `current` (non-null only when `date` is today in the spot's zone; `at`, `state: "sun" | "shade" | "down"`, `altitudeDeg`, `azimuthDeg`, `nextTransitionAt`, `nextTransitionTo`, `message`).

### HTTP API

All routes are same-origin under `/api`. Errors use `{ "error": { "code", "message", "fields"? } }`; an unknown `/api/*` path returns a JSON 404, while an unknown non-API `GET` returns the SPA HTML.

| Method and path | Success response |
|---|---|
| `GET /api/health` | `200 { "status": "ok", "service": "dhoop", "version": "1.0.0" }` |
| `GET /api/spots` | `200 { "spots": Spot[] }`, sorted by `createdAt` ascending |
| `POST /api/spots` | `201 { "spot": Spot }` from a `SpotInput` body |
| `GET /api/spots/:spotId` | `200 { "spot": Spot }` or `404` |
| `PUT /api/spots/:spotId` | `200 { "spot": Spot }` or `404` |
| `DELETE /api/spots/:spotId` | `200 { "deleted": true, "spotId": "…" }` or `404` |
| `GET /api/spots/:spotId/sun?date=YYYY-MM-DD` | `200 SunCalculation`; `date` defaults to today in the spot's zone |
| `POST /api/sun/preview` | `200 { "calculation": SunCalculation }`; body is spot geometry (`SunSpotInput` minus `name`, optional `cityLabel`) plus optional `date` |

```bash
LIVE=https://iwnn62f6llwzqfbogfx4kpohqu0hzdyx.lambda-url.ap-south-1.on.aws
curl -s "$LIVE/api/health"
curl -s "$LIVE/api/spots"
# then, with a spotId from the list:
curl -s "$LIVE/api/spots/<spotId>/sun?date=2026-12-20"
```

**Validation (enforced server-side):** unknown body keys are rejected; numbers must be finite JSON numbers; `name` trimmed 1–50; `cityLabel` trimmed, optional, ≤ 40; latitude −90..90; longitude −180..180; valid IANA time zone; facing 0..360 (360 normalizes to 0); distance 1..200; height 0..200; at most 50 spots (reconciled after create under concurrency); deleting an absent spot is a 404; dates must be `YYYY-MM-DD` within 2025-01-01..2028-12-31. `spotId` is server-assigned; ids longer than 64 characters are treated as not found (404 JSON) on spot and sun routes, and request/error log paths are capped at 200 characters.

## Testing and verification

| Gate | Result | Proof |
|---|---|---|
| Typecheck — `pnpm typecheck` | exit 0, no errors | run on the final tree by the team |
| Unit, API + client-format tests — `pnpm test` (Vitest) | **171 / 171 passed** — 103 solar-model tests + 63 API tests + 5 client-format tests | [`src/server/solar.test.ts`](src/server/solar.test.ts), [`src/server/app.test.ts`](src/server/app.test.ts), [`src/client/lib/format.test.ts`](src/client/lib/format.test.ts) · [test-results.log](docs/test-results.log) |
| Live smoke — `DHOOP_URL=… pnpm smoke` | **303 checks passed** against the live stack (final captain run), including temp-spot cleanup | [`scripts/smoke.mjs`](scripts/smoke.mjs) · [smoke-live.log](docs/smoke-live.log) |
| Live browser QA — `BASE_URL=… node scripts/qa.mjs` | **187 / 187 checks passed, 0 failed, 0 advisories**; 9 / 9 phases; 0 console errors, 0 page errors, 0 failed requests, 0 HTTP ≥ 400 | [docs/qa-report.md](docs/qa-report.md) · [evidence](docs/screenshots/qa/qa-evidence.md) · [JSON](docs/screenshots/qa/qa-evidence.json) |
| Visual inspection | all four deliverable screenshots reviewed for layout, clipping and hierarchy | [Screenshots](#screenshots) |
| Cleanup | live workspace left with exactly the two seeded demo spots; East balcony restored to 12 m; no `North test` | `cleanup.finalSpots` in the QA evidence |
| Read-only live spot checks (QA follow-up on the final build) | a 65-character `spotId` returns **404 JSON** `{"error":{"code":"NOT_FOUND","message":"Spot not found."}}` for both the spot and sun routes; a clean page load makes **0 favicon requests** (inline data-URI icon) with 0 console errors | performed by QA after the final run |

The final browser run — on the post-review build — was **2026-12-19T18:53:09Z → 18:55:05Z** (≈ 116 s; **00:23–00:25 IST on 20 Dec 2026**) with headless **Chrome 159.0.8154.108**, **playwright-core 1.66.1** and Node 26.7.0, against the live Function URL. Because 2026-12-20 was **today** in Asia/Kolkata at run time, the page opened on 2026-12-20 with the live heading **"Sun is down"** and the `current-marker` visible; East's advice read "Sun is down. First sun window: 10:39 AM–12:24 PM." (West: "…12:24 PM–2:08 PM."). The conditional date check therefore confirmed 2026-12-20 is already the default today date (no fill/recalculation request needed) rather than expecting a `/sun` request for that fill; the date-change path is still exercised by 2027-06-21 and the return to 2026-12-20. The run covered desktop 1440×900, mobile 390×844 and 360×800; East morning vs West afternoon windows with API/UI equality (API raw **104.5** / **104.49** min, both displayed "1 h 45 min"); the 2027-06-21 summer recalculation (**4 h 11 min**, noon altitude **86.51°**) and return; compare defaults, figures, bars (measured **0.995** both, fill widths 100% / 99.99%) and a swap-and-restore; adding, previewing, cancelling deletion, deleting and refreshing `North test`; editing East balcony 12 → 40 m (preview, save, refresh persistence, UI restore to 12 m); contrast ratios for 13 key elements (all ≥ WCAG AA, worst case across gradient stops and element opacity); keyboard Tab/Enter/Space, a 30-Tab focus trap, Escape returning focus, all editor controls labelled; reduced motion; and horizontal overflow/clipped-label checks. **0 console errors, 0 page errors, 0 failed requests, 0 HTTP ≥ 400 responses, 0 advisories.** Test-plan mapping: [docs/qa-plan.md](docs/qa-plan.md). Additional AWS deployment evidence: [docs/aws-proof.txt](docs/aws-proof.txt).

### Post-review hardening included in the final build

An independent adversarial review followed the first green browser run. The team fixed and re-tested the findings below, rebuilt and redeployed; QA's final browser run above executed on that final build, with 20 Dec 2026 as "today" in Jaipur.

- **Validation in a collapsed Advanced section:** a client-side error on an Advanced field (verified live with latitude `999`) now auto-opens Advanced, shows the visible field error, focuses the field and sends no `PUT`.
- **Long `spotId`s and log paths:** ids over 64 characters return a 404 JSON error on GET/PUT/DELETE/sun (QA confirmed GET spot + sun live: `{"error":{"code":"NOT_FOUND","message":"Spot not found."}}`); request/error log paths are capped at 200 characters.
- **50-spot cap under concurrency:** after a create, `repository.enforceSpotCap` reconciles the cap (in-memory and DynamoDB); a concurrent 45 + 10 POST test yields exactly 5 × 201 + 5 × 409 and 50 rows, with extra scan/delete only when over the limit.
- **High-latitude daylight and sliver advice:** days that start in daylight report the early sunset (Tromsø, 2026-07-22: sunset 00:37 before sunrise 01:04) and retain the early sunny span; a dropped sub-60 s sunny sliver while viewing today yields consistent sunny advice rather than "No direct sun"; `nextTransitionTo` never equals the current state across the ≤ 250 ms refinement window.
- **DST day bounds:** the client timeline uses local start-of-day for zones whose midnight is skipped (Santiago, 2026-09-06 = 23 h; Lord Howe = 23.5 h), covered by the 5 client-format tests.
- **Favicon and mobile targets:** the favicon is an inline data-URI SVG, so a clean page load makes no `/favicon.ico` request (QA: 0 favicon requests, 0 console errors); the mobile chart `<summary>` is at least 44 px tall.
- **Unchanged by the review:** the solar-noon definition is still maximum altitude (the 0.455 s East boundary note in the QA report stays true), and the southern-hemisphere frozen advice copy is untouched.

## Screenshots

| Sky chart (East balcony, 20 Dec 2026) | Compare two spots (East vs West) |
|---|---|
| ![Sky-path chart card with legend, N/E/S/W compass, opposite wall at 34°, amber direct-sun arc and caption](docs/screenshots/sky-chart.png) | ![Side-by-side compare section showing East balcony and West balcony for 20 Dec 2026, both with the "Sun is down" night status, 1 h 45 min totals, full bars and window lists](docs/screenshots/compare.png) |

| Mobile home (390×844) | Desktop home (1440×900) |
|---|---|
| ![Dhoop mobile layout at 390 px showing header, date controls, the East and West balcony spot cards, a dark "Sun is down" status band and the start of the sky chart](docs/screenshots/mobile-home.png) | ![Dhoop desktop home at 1440×900 with sidebar, dark "Sun is down" status band, sky chart, timeline/sun windows and the start of the compare section above the fold](docs/screenshots/desktop-home.png) |

All four are captured from the live app in a clean state on **20 Dec 2026 at about 00:24–00:25 IST** (East balcony selected, no dialogs or toasts, focus released). Because 20 Dec 2026 was then **today** in Jaipur and the clock had just passed midnight, the status band renders its honest night variant — dark navy surface, "RIGHT NOW / Sun is down", advice "Sun is down. First sun window: 10:39 AM–12:24 PM." (East) or "…12:24 PM–2:08 PM." (West), a moon icon and a "Now" marker at the start of the timeline; the compare cards say "Sun is down" beside the same totals. The windows, totals and sky chart are unchanged by the time of day. Raw evidence from the final run is committed in [docs/screenshots/qa/qa-evidence.md](docs/screenshots/qa/qa-evidence.md) and [qa-evidence.json](docs/screenshots/qa/qa-evidence.json).

## Privacy and the shared workspace

Dhoop has **no accounts, no sign-in and no per-user data**. It is a public shared workspace: anyone with the URL can view, add, edit and delete spots, and every saved edit is visible to everyone. The UI says so in the sidebar. Treat it like a shared whiteboard:

- Use **nicknames** for spot names and don't enter street addresses, flat numbers, personal contact details or anything you would not want publicly visible. `cityLabel` is an optional short label (≤ 40 characters) and coordinates are optional custom geometry.
- **No analytics, advertising or third-party trackers** are included. The browser talks only to the same-origin Function URL and holds no AWS credentials.
- Server request logs record **method, path and status only**, never request or response bodies; the CloudWatch log group retains them for 14 days.
- There is no private/secret mode. If you need a private Dhoop, deploy your own stack from this repository.

## AI tools used

**DeepSeek Harness was the only AI coding agent/tool used on Dhoop.** A lead/captain agent in DeepSeek Harness orchestrated and integrated the build, owned the contracts, deployed the AWS stack and ran the final live verification. It worked with a subagent team inside DeepSeek Harness:

- **Solar** — NOAA position, obstruction model, solar unit tests.
- **Frontend** — React SPA, design system, editor, accessibility.
- **Backend/AWS** — Hono API, repository, SAM infrastructure, seed/smoke scripts.
- **QA/docs** — Playwright QA script, evidence, architecture diagram, QA plan/report and supporting docs.
- **Adversarial Reviewer** — an independent subagent carrying out an adversarial audit of edge cases, security, UX and hackathon-rule compliance.

No other AI assistant was used, and the product itself contains **no AI/LLM features** — Dhoop's answers come from deterministic solar geometry.

**Supporting non-AI tooling** (not AI tools): Playwright with installed Google Chrome drove the automated live browser QA and screenshot capture; AWS SAM and the AWS CLI handled infrastructure build/deploy; CloudWatch stored and exposed operational logs; Vitest ran the unit and API tests; Git and GitHub host the source.

## Submission checklist

- [x] Live app publicly reachable at the Lambda Function URL (HTTP 200; `/api/health` → `{"status":"ok","service":"dhoop","version":"1.0.0"}`)
- [x] Public GitHub repository: <https://github.com/devbulchandani/dhoop>
- [x] README: product summary, hero screenshot, live URL, quick start + local dev + test + deploy + seed, architecture and AWS services, data model and API reference, method, assumptions/limitations, real formulas vs seeded demo data, privacy, test/live-smoke results, AI tools, this checklist
- [x] Architecture diagram: [docs/architecture.svg](docs/architecture.svg)
- [x] Typecheck exit 0; unit, API + client-format tests **171/171** passed (103 solar + 63 API + 5 client format)
- [x] Live smoke: **303 checks** passed (final captain run)
- [x] Live browser QA (final run, post-review build, 00:23–00:25 IST 20 Dec 2026): **187/187 checks**, 9/9 phases, 0 advisories, 0 console/page/request errors; screenshots inspected; read-only follow-up checks for long `spotId` 404 and inline favicon passed
- [x] QA report, QA plan, write-up and demo script: [docs/qa-report.md](docs/qa-report.md), [docs/qa-plan.md](docs/qa-plan.md), [docs/writeup.md](docs/writeup.md), [docs/demo-script.md](docs/demo-script.md)
- [x] Shared workspace left clean: only `East balcony` (12 m wall) and `West balcony`; no temporary spots
- [x] No secrets committed: `.env`, `.env.*` (except `.env.example`), `.aws/`, keys, `qa-artifacts/`, `build/`, `dist/` and `node_modules/` are gitignored; no credentials appear in docs or evidence
- [ ] **Demo video** — record the 110–150 s walkthrough from [docs/demo-script.md](docs/demo-script.md); keep it under 3:00 and check the live app opens signed out. No video is committed to this repository yet.

## License

No license file is included in this repository. The source is published for the hackathon submission and review; contact the author before reusing it.
