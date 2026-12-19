# Dhoop: when the winter sun finds your spot

**Live app:** <https://iwnn62f6llwzqfbogfx4kpohqu0hzdyx.lambda-url.ap-south-1.on.aws> · **Source:** <https://github.com/devbulchandani/dhoop>

In December, "the sun is out" and "the sun is on your balcony" are different facts. The building opposite can take the only warm hour of the day. Dhoop answers one question: **when will direct sun actually reach this spot, on this date?**

One responsive web app: save a spot with a nickname, a city or custom coordinates and time zone, facing direction, and the opposite building's distance and height. A date then yields a sky-path chart, 24-hour timeline, sun windows, advice, a live-preview editor and compare.

On 20 December 2026 in Jaipur, seeded **East balcony** gets **10:39 AM–12:24 PM (1 h 45 min)** of direct sun and the **West balcony** **12:24 PM–2:08 PM (1 h 45 min)**. A north-facing spot gets **0 min** — "No direct sun reaches this spot on Sun, 20 Dec." Same total, different hours.

## Real geometry, computed on request

It follows the **NOAA Solar Calculator** equations (Meeus, *Astronomical Algorithms*) for altitude and azimuth — no refraction or atmospheric correction — in the spot's IANA time zone. The opposite building is a flat facade with one obstruction angle, `atan2(height, distance)`: **33.69°** at 12 m and 18 m; **65.77°** at 40 m and 18 m.

Sunlight is *direct* only when the sun is above the horizon, within ±90° of the facing direction and above the wall angle; other daylight is blocked shade, below the horizon it is night. The local day is sampled every 60 s; state changes are refined by binary search to 250 ms, gaps under 5 s merged, runs under 60 s dropped. The engine is pure and deterministic.

Raising East balcony's wall from **12 m to 40 m** lifts its obstruction line to 65.8° and collapses the total from **1 h 45 min to 0 min** in preview; saving and refreshing keeps it. By 21 June 2027 it gets **8:17 AM–12:28 PM (4 h 11 min)**, noon altitude **86.51°** vs **39.65°**.

## One Lambda, one table

It is one AWS SAM stack, **`dhoop`**, in **`ap-south-1`**. A public **Lambda Function URL** (`AuthType: NONE`) serves the React/Vite SPA and JSON API. One **Lambda**, `dhoop-api` (Node.js 22, arm64, 512 MB, 10 s), runs a Hono app: `/api/*`, SPA HTML, and the solar and obstruction engine. Saved spots live in the on-demand **DynamoDB** table `DhoopSpots`, keyed by `spotId`. Its inline IAM policy allows only those table actions; SAM attaches `AWSLambdaBasicExecutionRole` for logs, and a Lambda resource-based policy allows the public URL. The browser never holds AWS credentials. **CloudWatch Logs** (`/aws/lambda/dhoop-api`, 14 days) keeps method, path and status only.

## Limits worth stating

Dhoop is a **clear-sky geometry estimate**, not a forecast: no clouds, rain, haze or pollution; a point sun; one flat opposite facade — not side walls, overhangs, trees or reflections; one facing direction per spot. Seeded balconies are illustrative; their numbers use the same formulas as any spot. It has no AI features and no accounts: anyone with the URL shares the workspace, so names are nicknames and addresses should stay out.

## How it was checked

The suite has **171 passing tests** (103 solar, 63 API, 5 client format) and the live smoke test **303 checks**. Live browser QA runs **187 checks across 9 phases** in headless Chrome: winter/summer values, compare, add/delete, the 12→40 m edit with persistence and restoration, keyboard, focus, labels, contrast, reduced motion and no overflow at 1440, 390 and 360 px. Its final run, on the post-review build, passed **187/187 with zero console errors, failed requests or advisories**, leaving only the two seeded spots (East at 12 m). At 00:24 IST on 20 December — now *today* — the band honestly read "Sun is down" while the windows stayed 10:39 AM–12:24 PM and 12:24 PM–2:08 PM.

## How it was built

A **DeepSeek Harness** agent team built Dhoop: a lead/captain owning contracts, integration and deployment; Solar, Frontend, Backend/AWS and QA/docs subagents; and an independent Adversarial Reviewer. Playwright/Chrome and AWS SAM/CloudWatch were the QA and deployment tooling. No other AI assistants were used.

**Dhoop does not ask whether the sun is out. It answers whether the sun will reach your spot — and when.**
