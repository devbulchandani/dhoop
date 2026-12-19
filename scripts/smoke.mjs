#!/usr/bin/env node
/**
 * Live smoke test for a deployed Dhoop stack (read-mostly; creates one clearly
 * named temporary spot and always deletes it again, even when a check fails).
 *
 * Usage:
 *   DHOOP_URL=https://xxxx.lambda-url.ap-south-1.on.aws node scripts/smoke.mjs
 *   node scripts/smoke.mjs          # reads LiveUrl output from CloudFormation stack `dhoop`
 *
 * Env: DHOOP_URL, DHOOP_STACK_NAME (default dhoop), AWS_REGION (default ap-south-1),
 *      DHOOP_TIMEOUT_MS (per-request timeout, default 20000).
 *
 * Prerequisites: stack deployed and scripts/seed.mjs has run (East balcony and
 * West balcony must exist). Exits 0 and prints "Smoke tests passed (N checks)"
 * on success; exits 1 with the failing check on any failure.
 */
import { execFileSync } from "node:child_process";

const STACK_NAME = process.env.DHOOP_STACK_NAME || "dhoop";
const REGION = process.env.AWS_REGION || "ap-south-1";
const parsedTimeout = Number(process.env.DHOOP_TIMEOUT_MS);
const TIMEOUT_MS = Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 20_000;
const SUN_DATE = "2026-12-20";
const TIMEZONE = "Asia/Kolkata";
const DEMO_COORDS = { latitude: 26.9124, longitude: 75.7873 };
const NO_DIRECT_SUN_PREFIX = "No direct sun reaches this spot on";

let baseUrl = "";
let passed = 0;

// ---------------------------------------------------------------------------
// Base URL / HTTP helpers
// ---------------------------------------------------------------------------

function normalizeBaseUrl(raw) {
  const trimmed = String(raw || "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[^\s]+$/i.test(trimmed)) {
    throw new Error(`Invalid base URL: ${JSON.stringify(raw)}. Set DHOOP_URL to the live https:// Function URL.`);
  }
  return trimmed;
}

function resolveBaseUrl() {
  if (process.env.DHOOP_URL && process.env.DHOOP_URL.trim()) {
    return normalizeBaseUrl(process.env.DHOOP_URL);
  }
  let output;
  try {
    output = execFileSync(
      "aws",
      [
        "cloudformation",
        "describe-stacks",
        "--stack-name",
        STACK_NAME,
        "--region",
        REGION,
        "--query",
        "Stacks[0].Outputs[?OutputKey=='LiveUrl'].OutputValue | [0]",
        "--output",
        "text",
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60_000 },
    ).trim();
  } catch (error) {
    const stderr = error && error.stderr ? String(error.stderr).trim().split("\n").slice(-3).join(" ") : "";
    throw new Error(
      `Could not read LiveUrl from CloudFormation stack "${STACK_NAME}" in ${REGION}. ` +
        `Set DHOOP_URL explicitly or make sure the AWS CLI is authenticated.${stderr ? ` (${stderr})` : ""}`,
    );
  }
  if (!output || output === "None") {
    throw new Error(
      `Stack "${STACK_NAME}" in ${REGION} has no LiveUrl output. Set DHOOP_URL explicitly or deploy the stack first.`,
    );
  }
  return normalizeBaseUrl(output);
}

async function request(method, path, body) {
  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        accept: "application/json, text/html;q=0.9",
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error(
      `${method} ${path} failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON body; callers report status/text */
  }
  return {
    status: response.status,
    text,
    json,
    contentType: response.headers.get("content-type") || "",
    cacheControl: response.headers.get("cache-control") || "",
    xContentTypeOptions: response.headers.get("x-content-type-options") || "",
    xFrameOptions: response.headers.get("x-frame-options") || "",
    referrerPolicy: response.headers.get("referrer-policy") || "",
  };
}

/** Send a raw (possibly malformed) text body; used to prove parse errors are 400s, not 500s. */
async function requestRaw(method, path, rawBody, contentType = "application/json") {
  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { accept: "application/json", "content-type": contentType },
      body: rawBody,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error(
      `${method} ${path} failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON body */
  }
  return {
    status: response.status,
    text,
    json,
    contentType: response.headers.get("content-type") || "",
    cacheControl: response.headers.get("cache-control") || "",
    xContentTypeOptions: response.headers.get("x-content-type-options") || "",
    xFrameOptions: response.headers.get("x-frame-options") || "",
    referrerPolicy: response.headers.get("referrer-policy") || "",
  };
}

// ---------------------------------------------------------------------------
// Assertions
// ---------------------------------------------------------------------------

function snippet(value, max = 300) {
  let text;
  try {
    text = typeof value === "string" ? value : JSON.stringify(value);
  } catch {
    text = String(value);
  }
  if (text === undefined) text = String(value);
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function check(condition, label, detail = "") {
  if (!condition) {
    throw new Error(detail ? `${label} — ${detail}` : label);
  }
  passed += 1;
  console.log(`  ✓ ${label}`);
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isIsoInstant(value) {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function isJsonResponse(res) {
  return /^application\/json\b/i.test(res.contentType);
}

function expectStatus(res, status, what) {
  check(res.status === status, `${what} -> ${status}`, `got ${res.status}: ${snippet(res.text)}`);
}

function expectJson(res, what) {
  check(isJsonResponse(res), `${what} responds with application/json`, `content-type: ${res.contentType || "(none)"}`);
}

function expectErrorBody(res, status, code, what, field) {
  expectStatus(res, status, what);
  expectJson(res, what);
  const error = res.json && res.json.error;
  check(isPlainObject(error), `${what} error body has an error object`, snippet(res.text));
  check(error.code === code, `${what} error.code is ${code}`, `got ${snippet(error)}`);
  check(
    typeof error.message === "string" && error.message.trim().length > 0,
    `${what} error.message is a non-empty string`,
    `message: ${snippet(error.message)}`,
  );
  check(
    Object.keys(error).every((key) => ["code", "message", "fields"].includes(key)),
    `${what} error object only contains code/message/fields`,
    `keys: ${Object.keys(error).join(",")}`,
  );
  if (field) {
    check(
      isPlainObject(error.fields) &&
        typeof error.fields[field] === "string" &&
        error.fields[field].trim().length > 0,
      `${what} reports fields.${field}`,
      `fields: ${snippet(error.fields)}`,
    );
  }
}

function expectCacheNoStore(res, what) {
  check(/no-store/i.test(res.cacheControl), `${what} sets Cache-Control: no-store`, `cache-control: ${res.cacheControl || "(none)"}`);
}

// ---------------------------------------------------------------------------
// Shape validators (frozen shared contracts)
// ---------------------------------------------------------------------------

const SPOT_KEYS = [
  "spotId",
  "name",
  "cityLabel",
  "latitude",
  "longitude",
  "timezone",
  "facingAzimuthDeg",
  "obstructionDistanceM",
  "obstructionHeightM",
  "createdAt",
  "updatedAt",
];

function validateSpot(spot, label) {
  check(isPlainObject(spot), `${label} is an object`, snippet(spot));
  check(typeof spot.spotId === "string" && spot.spotId.length > 0, `${label} has a non-empty string spotId`);
  check(
    typeof spot.name === "string" && spot.name.trim().length > 0 && spot.name.length <= 50,
    `${label} name is a non-empty string of at most 50 characters`,
  );
  if (spot.cityLabel !== undefined) {
    check(
      typeof spot.cityLabel === "string" && spot.cityLabel.length <= 40,
      `${label} cityLabel (when present) is a string of at most 40 characters`,
      `cityLabel: ${snippet(spot.cityLabel)}`,
    );
  }
  check(
    isFiniteNumber(spot.latitude) && spot.latitude >= -90 && spot.latitude <= 90,
    `${label} latitude is in [-90, 90]`,
    `latitude: ${snippet(spot.latitude)}`,
  );
  check(
    isFiniteNumber(spot.longitude) && spot.longitude >= -180 && spot.longitude <= 180,
    `${label} longitude is in [-180, 180]`,
    `longitude: ${snippet(spot.longitude)}`,
  );
  check(
    typeof spot.timezone === "string" && spot.timezone.length > 0 && spot.timezone.length <= 100,
    `${label} timezone is a non-empty string of at most 100 characters`,
  );
  check(
    isFiniteNumber(spot.facingAzimuthDeg) && spot.facingAzimuthDeg >= 0 && spot.facingAzimuthDeg < 360,
    `${label} facingAzimuthDeg is normalized to [0, 360)`,
    `facingAzimuthDeg: ${snippet(spot.facingAzimuthDeg)}`,
  );
  check(
    isFiniteNumber(spot.obstructionDistanceM) && spot.obstructionDistanceM >= 1 && spot.obstructionDistanceM <= 200,
    `${label} obstructionDistanceM is in [1, 200]`,
    `obstructionDistanceM: ${snippet(spot.obstructionDistanceM)}`,
  );
  check(
    isFiniteNumber(spot.obstructionHeightM) && spot.obstructionHeightM >= 0 && spot.obstructionHeightM <= 200,
    `${label} obstructionHeightM is in [0, 200]`,
    `obstructionHeightM: ${snippet(spot.obstructionHeightM)}`,
  );
  check(
    isIsoInstant(spot.createdAt) && isIsoInstant(spot.updatedAt),
    `${label} createdAt/updatedAt are ISO timestamps`,
    `${snippet(spot.createdAt)} / ${snippet(spot.updatedAt)}`,
  );
  check(
    Object.keys(spot).every((key) => SPOT_KEYS.includes(key)),
    `${label} has no keys outside the Spot contract`,
    `keys: ${Object.keys(spot).join(",")}`,
  );
}

const CALC_KEYS = [
  "date",
  "timezone",
  "computedAt",
  "sunrise",
  "sunset",
  "solarNoon",
  "daylightMinutes",
  "obstructionElevationDeg",
  "intervals",
  "totalSunMinutes",
  "longestWindow",
  "advice",
  "skyPath",
  "current",
];

function todayInKolkata() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/**
 * Validate a SunCalculation against the frozen calendar contract.
 * `expected.date` is the date the request should have produced.
 */
function validateCalculation(calc, label, expected) {
  check(isPlainObject(calc), `${label} is a JSON object`, snippet(calc));
  check(
    CALC_KEYS.every((key) => Object.prototype.hasOwnProperty.call(calc, key)),
    `${label} has all SunCalculation keys`,
    `keys: ${Object.keys(calc).join(",")}`,
  );
  check(calc.date === expected.date, `${label} date is ${expected.date}`, `got ${snippet(calc.date)}`);
  check(calc.timezone === expected.timezone, `${label} timezone is ${expected.timezone}`, `got ${snippet(calc.timezone)}`);
  check(isIsoInstant(calc.computedAt), `${label} computedAt is an ISO timestamp`);
  check(
    isFiniteNumber(calc.daylightMinutes) && calc.daylightMinutes >= 0,
    `${label} daylightMinutes is a non-negative number`,
    `daylightMinutes: ${snippet(calc.daylightMinutes)}`,
  );
  check(
    isFiniteNumber(calc.obstructionElevationDeg),
    `${label} obstructionElevationDeg is a finite number`,
    `obstructionElevationDeg: ${snippet(calc.obstructionElevationDeg)}`,
  );
  check(Array.isArray(calc.intervals), `${label} intervals is an array`);
  check(
    isFiniteNumber(calc.totalSunMinutes) && calc.totalSunMinutes >= 0,
    `${label} totalSunMinutes is a non-negative number`,
    `totalSunMinutes: ${snippet(calc.totalSunMinutes)}`,
  );
  check(
    typeof calc.advice === "string" && calc.advice.trim().length > 0,
    `${label} advice is a non-empty string`,
    `advice: ${snippet(calc.advice)}`,
  );
  check(Array.isArray(calc.skyPath), `${label} skyPath is an array`);
  check(
    calc.skyPath.every(
      (point) =>
        isPlainObject(point) &&
        isIsoInstant(point.at) &&
        isFiniteNumber(point.altitudeDeg) &&
        isFiniteNumber(point.azimuthDeg) &&
        ["sun", "shade", "night"].includes(point.state),
    ),
    `${label} skyPath points are well-formed`,
  );

  // Intervals: chronological, start < end, positive finite duration, matching total, longest = max.
  calc.intervals.forEach((interval, index) => {
    const entry = `${label} interval ${index + 1}`;
    check(
      isPlainObject(interval) &&
        isIsoInstant(interval.start) &&
        isIsoInstant(interval.end) &&
        Date.parse(interval.start) < Date.parse(interval.end) &&
        isFiniteNumber(interval.durationMinutes) &&
        interval.durationMinutes > 0,
      `${entry} has valid start < end and a positive durationMinutes`,
      snippet(interval),
    );
    if (index > 0) {
      check(
        Date.parse(calc.intervals[index - 1].end) <= Date.parse(interval.start),
        `${entry} starts at or after the previous interval ends`,
        `${snippet(calc.intervals[index - 1])} vs ${snippet(interval)}`,
      );
    }
  });
  const durationSum = calc.intervals.reduce((sum, interval) => sum + interval.durationMinutes, 0);
  const tolerance = Math.max(1.5, calc.intervals.length * 0.6 + 1);
  check(
    Math.abs(durationSum - calc.totalSunMinutes) <= tolerance,
    `${label} totalSunMinutes matches the sum of interval durations`,
    `sum=${durationSum}, total=${calc.totalSunMinutes}, tolerance=${tolerance}`,
  );
  if (calc.intervals.length === 0) {
    check(calc.longestWindow === null, `${label} longestWindow is null when there are no intervals`, snippet(calc.longestWindow));
  } else {
    const longest = calc.intervals.reduce((best, interval) =>
      interval.durationMinutes > best.durationMinutes ? interval : best,
    );
    check(
      isPlainObject(calc.longestWindow) &&
        calc.longestWindow.start === longest.start &&
        calc.longestWindow.end === longest.end &&
        calc.longestWindow.durationMinutes === longest.durationMinutes,
      `${label} longestWindow is the longest interval`,
      `longestWindow=${snippet(calc.longestWindow)}, expected=${snippet(longest)}`,
    );
  }

  // `current` is non-null iff the calculation date is today in the spot's timezone.
  const today = todayInKolkata();
  const isToday = calc.date === today;
  if (isToday) {
    check(
      isPlainObject(calc.current),
      `${label} includes a current snapshot because ${calc.date} is today in ${TIMEZONE}`,
      `current=${snippet(calc.current)} (today=${today})`,
    );
  } else {
    check(
      calc.current === null,
      `${label} current is null because ${calc.date} is not today (${today}) in ${TIMEZONE}`,
      `current=${snippet(calc.current)}`,
    );
  }
  if (isPlainObject(calc.current)) {
    const current = calc.current;
    const currentKeys = [
      "at",
      "state",
      "altitudeDeg",
      "azimuthDeg",
      "nextTransitionAt",
      "nextTransitionTo",
      "message",
    ];
    check(
      currentKeys.every((key) => Object.prototype.hasOwnProperty.call(current, key)),
      `${label} current has all SunCurrent keys`,
      `keys: ${Object.keys(current).join(",")}`,
    );
    check(isIsoInstant(current.at), `${label} current.at is an ISO instant`);
    check(
      ["sun", "shade", "down"].includes(current.state),
      `${label} current.state is sun, shade or down`,
      `state: ${snippet(current.state)}`,
    );
    check(
      isFiniteNumber(current.altitudeDeg) && isFiniteNumber(current.azimuthDeg),
      `${label} current altitudeDeg/azimuthDeg are finite numbers`,
    );
    check(
      current.nextTransitionAt === null || isIsoInstant(current.nextTransitionAt),
      `${label} current.nextTransitionAt is null or an ISO instant`,
      `nextTransitionAt: ${snippet(current.nextTransitionAt)}`,
    );
    check(
      current.nextTransitionTo === null || ["sun", "shade", "down"].includes(current.nextTransitionTo),
      `${label} current.nextTransitionTo is null, sun, shade or down`,
      `nextTransitionTo: ${snippet(current.nextTransitionTo)}`,
    );
    check(
      typeof current.message === "string" && current.message.trim().length > 0,
      `${label} current.message is a non-empty string`,
      `message: ${snippet(current.message)}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Smoke checks
// ---------------------------------------------------------------------------

function validSpotBody(suffix, overrides = {}) {
  return {
    name: `Smoke invalid ${suffix}`,
    cityLabel: "Jaipur",
    ...DEMO_COORDS,
    timezone: TIMEZONE,
    facingAzimuthDeg: 90,
    obstructionDistanceM: 18,
    obstructionHeightM: 12,
    ...overrides,
  };
}

async function runChecks(createdIds) {
  // 1. Health -----------------------------------------------------------------
  console.log("\nHealth");
  const health = await request("GET", "/api/health");
  expectStatus(health, 200, "GET /api/health");
  expectJson(health, "GET /api/health");
  check(
    isPlainObject(health.json) &&
      Object.keys(health.json).length === 3 &&
      health.json.status === "ok" &&
      health.json.service === "dhoop" &&
      health.json.version === "1.0.0",
    'health body is exactly {status:"ok",service:"dhoop",version:"1.0.0"}',
    snippet(health.text),
  );
  expectCacheNoStore(health, "GET /api/health");

  // 2. SPA HTML ---------------------------------------------------------------
  console.log("\nSPA HTML");
  const home = await request("GET", "/");
  expectStatus(home, 200, "GET /");
  check(/^text\/html\b/i.test(home.contentType), "GET / content-type is text/html", `content-type: ${home.contentType || "(none)"}`);
  check(/<title>[^<]*dhoop/i.test(home.text), "SPA HTML <title> contains Dhoop", snippet(home.text, 200));
  check(/<div id="root"/.test(home.text) || /<div id='root'/.test(home.text), 'SPA HTML contains <div id="root">');
  check(/no-cache/i.test(home.cacheControl), "SPA HTML sets Cache-Control: no-cache", `cache-control: ${home.cacheControl || "(none)"}`);
  check(/nosniff/i.test(home.xContentTypeOptions), "SPA HTML sets X-Content-Type-Options: nosniff");
  check(/^DENY$/i.test(home.xFrameOptions), "SPA HTML sets X-Frame-Options: DENY", `x-frame-options: ${home.xFrameOptions || "(none)"}`);
  check(/^no-referrer$/i.test(home.referrerPolicy), "SPA HTML sets Referrer-Policy: no-referrer", `referrer-policy: ${home.referrerPolicy || "(none)"}`);

  const deepLink = await request("GET", "/spots/demo");
  expectStatus(deepLink, 200, "GET /spots/demo (SPA fallback)");
  check(/^text\/html\b/i.test(deepLink.contentType), "unknown non-API path is served as text/html", `content-type: ${deepLink.contentType || "(none)"}`);
  check(/<title>[^<]*dhoop/i.test(deepLink.text) && /<div id="root"/.test(deepLink.text), "unknown non-API path returns the SPA shell");

  // 3. Seeded spots -----------------------------------------------------------
  console.log("\nSaved spots");
  const list = await request("GET", "/api/spots");
  expectStatus(list, 200, "GET /api/spots");
  expectJson(list, "GET /api/spots");
  expectCacheNoStore(list, "GET /api/spots");
  check(isPlainObject(list.json) && Array.isArray(list.json.spots), "GET /api/spots returns {spots: [...]}", snippet(list.text));
  check(Object.keys(list.json).length === 1, "GET /api/spots body has only the spots key", `keys: ${Object.keys(list.json).join(",")}`);
  const spots = list.json.spots;
  check(spots.length <= 50, "spots list has at most 50 entries", `length: ${spots.length}`);
  check(
    spots.every((spot, index) => index === 0 || Date.parse(spots[index - 1].createdAt) <= Date.parse(spot.createdAt)),
    "spots are sorted by createdAt ascending",
    snippet(spots.map((spot) => spot.createdAt)),
  );
  const east = spots.find((spot) => spot && spot.name === "East balcony");
  const west = spots.find((spot) => spot && spot.name === "West balcony");
  check(Boolean(east), 'seeded "East balcony" exists (run scripts/seed.mjs first)');
  check(Boolean(west), 'seeded "West balcony" exists (run scripts/seed.mjs first)');
  check(
    east.facingAzimuthDeg === 90 && east.timezone === TIMEZONE && east.cityLabel === "Jaipur",
    "East balcony is the seeded Jaipur 90° spot",
    snippet(east),
  );
  check(
    west.facingAzimuthDeg === 270 && west.timezone === TIMEZONE && west.cityLabel === "Jaipur",
    "West balcony is the seeded Jaipur 270° spot",
    snippet(west),
  );
  validateSpot(east, "East balcony");
  validateSpot(west, "West balcony");

  // 4. Deterministic demo sun for 2026-12-20 -----------------------------------
  console.log("\nSolar for the demo date (2026-12-20)");
  const eastSun = await request(
    "GET",
    `/api/spots/${encodeURIComponent(east.spotId)}/sun?date=${SUN_DATE}`,
  );
  expectStatus(eastSun, 200, `GET East balcony sun for ${SUN_DATE}`);
  expectJson(eastSun, "GET East balcony sun");
  expectCacheNoStore(eastSun, "GET East balcony sun");
  check(
    isPlainObject(eastSun.json) && !Object.prototype.hasOwnProperty.call(eastSun.json, "calculation"),
    "GET sun returns the SunCalculation directly (not wrapped in {calculation})",
    snippet(eastSun.text),
  );
  const eastCalc = eastSun.json;
  validateCalculation(eastCalc, "East balcony calculation", { date: SUN_DATE, timezone: TIMEZONE });
  check(eastCalc.intervals.length > 0, "East balcony has at least one sun interval", snippet(eastCalc.intervals));
  check(eastCalc.totalSunMinutes > 0, "East balcony totalSunMinutes > 0", `totalSunMinutes: ${eastCalc.totalSunMinutes}`);
  check(
    isIsoInstant(eastCalc.sunrise) && isIsoInstant(eastCalc.sunset),
    "East balcony sunrise and sunset are non-null ISO instants",
    `sunrise=${snippet(eastCalc.sunrise)}, sunset=${snippet(eastCalc.sunset)}`,
  );
  check(isIsoInstant(eastCalc.solarNoon), "East balcony solarNoon is a non-null ISO instant", snippet(eastCalc.solarNoon));
  check(eastCalc.skyPath.length > 0, "East balcony skyPath is non-empty");
  const eastNoon = Date.parse(eastCalc.solarNoon);
  // The solar module refines interval boundaries and solar noon independently; on the demo
  // date the morning window ends ~0.46 s after refined solar noon (within the <2 s refinement tolerance).
  const EAST_NOON_TOLERANCE_MS = 2_000;
  check(
    eastCalc.intervals.every((interval) => Date.parse(interval.end) <= eastNoon + EAST_NOON_TOLERANCE_MS),
    "East balcony intervals all end by solar noon (within 2 s refinement tolerance)",
    `solarNoon=${eastCalc.solarNoon}, intervals=${snippet(eastCalc.intervals)}`,
  );

  const westSun = await request(
    "GET",
    `/api/spots/${encodeURIComponent(west.spotId)}/sun?date=${SUN_DATE}`,
  );
  expectStatus(westSun, 200, `GET West balcony sun for ${SUN_DATE}`);
  expectJson(westSun, "GET West balcony sun");
  check(
    isPlainObject(westSun.json) && !Object.prototype.hasOwnProperty.call(westSun.json, "calculation"),
    "West balcony GET sun returns the SunCalculation directly",
    snippet(westSun.text),
  );
  const westCalc = westSun.json;
  validateCalculation(westCalc, "West balcony calculation", { date: SUN_DATE, timezone: TIMEZONE });
  check(westCalc.intervals.length > 0, "West balcony has at least one sun interval", snippet(westCalc.intervals));
  check(westCalc.totalSunMinutes > 0, "West balcony totalSunMinutes > 0", `totalSunMinutes: ${westCalc.totalSunMinutes}`);
  check(isIsoInstant(westCalc.solarNoon), "West balcony solarNoon is a non-null ISO instant");
  const westNoon = Date.parse(westCalc.solarNoon);
  check(
    westCalc.intervals.every((interval) => Date.parse(interval.start) >= westNoon),
    "West balcony intervals all start at or after solar noon",
    `solarNoon=${westCalc.solarNoon}, intervals=${snippet(westCalc.intervals)}`,
  );

  // 5. Preview (does not save) -------------------------------------------------
  console.log("\nPreview");
  const countBeforePreview = spots.length;
  const preview = await request("POST", "/api/sun/preview", {
    cityLabel: "Jaipur",
    ...DEMO_COORDS,
    timezone: TIMEZONE,
    facingAzimuthDeg: 90,
    obstructionDistanceM: 18,
    obstructionHeightM: 12,
    date: SUN_DATE,
  });
  expectStatus(preview, 200, "POST /api/sun/preview (with cityLabel and date)");
  expectJson(preview, "POST /api/sun/preview");
  expectCacheNoStore(preview, "POST /api/sun/preview");
  check(
    isPlainObject(preview.json) && isPlainObject(preview.json.calculation),
    "preview returns {calculation}",
    snippet(preview.text),
  );
  check(Object.keys(preview.json).length === 1, "preview body has only the calculation key", `keys: ${Object.keys(preview.json).join(",")}`);
  const previewCalc = preview.json.calculation;
  check(previewCalc.date === SUN_DATE, `preview calculation date is ${SUN_DATE}`, `got ${snippet(previewCalc.date)}`);
  check(
    previewCalc.totalSunMinutes === eastCalc.totalSunMinutes &&
      JSON.stringify(previewCalc.intervals) === JSON.stringify(eastCalc.intervals),
    "preview of the East balcony inputs matches the saved East spot calculation",
    `preview total=${previewCalc.totalSunMinutes}, saved total=${eastCalc.totalSunMinutes}`,
  );

  const beforeDefault = todayInKolkata();
  const previewToday = await request("POST", "/api/sun/preview", {
    ...DEMO_COORDS,
    timezone: TIMEZONE,
    facingAzimuthDeg: 90,
    obstructionDistanceM: 18,
    obstructionHeightM: 12,
  });
  expectStatus(previewToday, 200, "POST /api/sun/preview (without date or cityLabel)");
  check(
    isPlainObject(previewToday.json) && isPlainObject(previewToday.json.calculation),
    "preview without date returns {calculation}",
    snippet(previewToday.text),
  );
  const afterDefault = todayInKolkata();
  const previewTodayCalc = previewToday.json.calculation;
  check(
    previewTodayCalc.date === beforeDefault || previewTodayCalc.date === afterDefault,
    "preview without date defaults to today in the supplied timezone",
    `expected ${beforeDefault} (or ${afterDefault}), got ${snippet(previewTodayCalc.date)}`,
  );
  check(
    isPlainObject(previewTodayCalc.current),
    "preview for today includes a non-null current snapshot",
    `current=${snippet(previewTodayCalc.current)}`,
  );

  const previewInvalid = await request("POST", "/api/sun/preview", {
    ...DEMO_COORDS,
    timezone: TIMEZONE,
    facingAzimuthDeg: "east",
    obstructionDistanceM: 18,
    obstructionHeightM: 12,
    date: SUN_DATE,
  });
  expectErrorBody(previewInvalid, 400, "VALIDATION_ERROR", "POST /api/sun/preview with string facing", "facingAzimuthDeg");

  const previewExtra = await request("POST", "/api/sun/preview", {
    name: "Preview should reject name",
    ...DEMO_COORDS,
    timezone: TIMEZONE,
    facingAzimuthDeg: 90,
    obstructionDistanceM: 18,
    obstructionHeightM: 12,
    date: SUN_DATE,
  });
  expectErrorBody(previewExtra, 400, "VALIDATION_ERROR", "POST /api/sun/preview with unknown key name", "name");

  const previewBadDate = await request("POST", "/api/sun/preview", {
    ...DEMO_COORDS,
    timezone: TIMEZONE,
    facingAzimuthDeg: 90,
    obstructionDistanceM: 18,
    obstructionHeightM: 12,
    date: "2026-02-30",
  });
  expectErrorBody(previewBadDate, 400, "VALIDATION_ERROR", "POST /api/sun/preview with impossible date", "date");

  const listAfterPreview = await request("GET", "/api/spots");
  expectStatus(listAfterPreview, 200, "GET /api/spots after previews");
  check(
    isPlainObject(listAfterPreview.json) &&
      Array.isArray(listAfterPreview.json.spots) &&
      listAfterPreview.json.spots.length === countBeforePreview,
    "preview requests do not save spots",
    `before=${countBeforePreview}, after=${snippet(listAfterPreview.json && listAfterPreview.json.spots && listAfterPreview.json.spots.length)}`,
  );

  // 6. Temporary huge-wall spot: create, zero-sun check, cleanup --------------
  console.log("\nTemporary spot: huge opposite wall");
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const tempName = `Smoke temp huge wall ${suffix}`;
  const tempInput = {
    name: tempName,
    cityLabel: "Jaipur",
    ...DEMO_COORDS,
    timezone: TIMEZONE,
    facingAzimuthDeg: 180,
    obstructionDistanceM: 10,
    obstructionHeightM: 200,
  };
  const created = await request("POST", "/api/spots", tempInput);
  expectStatus(created, 201, "POST /api/spots (temp huge wall)");
  expectJson(created, "POST /api/spots");
  expectCacheNoStore(created, "POST /api/spots");
  const tempSpot = created.json && created.json.spot;
  check(
    isPlainObject(tempSpot) && typeof tempSpot.spotId === "string" && tempSpot.spotId.length > 0,
    "POST /api/spots returns 201 {spot} with a spotId",
    snippet(created.text),
  );
  if (isPlainObject(tempSpot) && typeof tempSpot.spotId === "string") {
    createdIds.push(tempSpot.spotId);
  }
  validateSpot(tempSpot, "Temp huge-wall spot");
  check(tempSpot.name === tempName, "created spot echoes the requested name", `name: ${snippet(tempSpot.name)}`);
  check(tempSpot.facingAzimuthDeg === 180, "created spot keeps facingAzimuthDeg 180", `facing: ${snippet(tempSpot.facingAzimuthDeg)}`);
  check(tempSpot.obstructionDistanceM === 10 && tempSpot.obstructionHeightM === 200, "created spot keeps distance 10 and height 200");
  check(tempSpot.createdAt === tempSpot.updatedAt, "created spot has createdAt === updatedAt", `${snippet(tempSpot.createdAt)} / ${snippet(tempSpot.updatedAt)}`);

  const fetchedTemp = await request("GET", `/api/spots/${encodeURIComponent(tempSpot.spotId)}`);
  expectStatus(fetchedTemp, 200, "GET temp spot by id");
  check(
    isPlainObject(fetchedTemp.json) && isPlainObject(fetchedTemp.json.spot) && fetchedTemp.json.spot.spotId === tempSpot.spotId,
    "GET /api/spots/:spotId returns {spot} for the temp spot",
    snippet(fetchedTemp.text),
  );

  const hugeSun = await request(
    "GET",
    `/api/spots/${encodeURIComponent(tempSpot.spotId)}/sun?date=${SUN_DATE}`,
  );
  expectStatus(hugeSun, 200, "GET temp huge-wall spot sun");
  expectJson(hugeSun, "GET temp huge-wall spot sun");
  const hugeCalc = hugeSun.json;
  validateCalculation(hugeCalc, "Huge-wall calculation", { date: SUN_DATE, timezone: TIMEZONE });
  check(Array.isArray(hugeCalc.intervals) && hugeCalc.intervals.length === 0, "huge wall: intervals is empty", snippet(hugeCalc.intervals));
  check(hugeCalc.totalSunMinutes === 0, "huge wall: totalSunMinutes is 0", `got ${hugeCalc.totalSunMinutes}`);
  check(hugeCalc.longestWindow === null, "huge wall: longestWindow is null", snippet(hugeCalc.longestWindow));
  check(
    typeof hugeCalc.advice === "string" && hugeCalc.advice.startsWith(NO_DIRECT_SUN_PREFIX),
    `huge wall: advice starts with "${NO_DIRECT_SUN_PREFIX}"`,
    `advice: ${snippet(hugeCalc.advice)}`,
  );

  // 7. Invalid inputs ----------------------------------------------------------
  console.log("\nValidation errors");
  const badFacing = await request("POST", "/api/spots", validSpotBody(suffix, { facingAzimuthDeg: "east" }));
  expectErrorBody(badFacing, 400, "VALIDATION_ERROR", "POST spot with facingAzimuthDeg \"east\"", "facingAzimuthDeg");
  expectCacheNoStore(badFacing, "validation error response");

  const badDistance = await request("POST", "/api/spots", validSpotBody(suffix, { obstructionDistanceM: 0 }));
  expectErrorBody(badDistance, 400, "VALIDATION_ERROR", "POST spot with obstructionDistanceM 0", "obstructionDistanceM");

  const badTimezone = await request("POST", "/api/spots", validSpotBody(suffix, { timezone: "Mars/Olympus_Mons" }));
  expectErrorBody(badTimezone, 400, "VALIDATION_ERROR", "POST spot with invalid timezone", "timezone");

  const unknownKey = { ...validSpotBody(suffix), spotId: "smoke-should-be-rejected" };
  const rejectedUnknown = await request("POST", "/api/spots", unknownKey);
  expectErrorBody(rejectedUnknown, 400, "VALIDATION_ERROR", "POST spot with unknown key spotId", "spotId");

  const noBody = await request("POST", "/api/spots", undefined);
  // No body at all (HTTP body omitted).
  expectErrorBody(noBody, 400, "VALIDATION_ERROR", "POST spot with no body");

  const malformed = await requestRaw("POST", "/api/spots", '{"name": "Smoke malformed", "latitude": ');
  expectErrorBody(malformed, 400, "VALIDATION_ERROR", "POST spot with malformed JSON body");

  const badDateImpossible = await request(
    "GET",
    `/api/spots/${encodeURIComponent(east.spotId)}/sun?date=2026-02-30`,
  );
  expectErrorBody(badDateImpossible, 400, "VALIDATION_ERROR", "GET sun?date=2026-02-30 (impossible date)", "date");

  const badDateRange = await request(
    "GET",
    `/api/spots/${encodeURIComponent(east.spotId)}/sun?date=2024-12-31`,
  );
  expectErrorBody(badDateRange, 400, "VALIDATION_ERROR", "GET sun?date=2024-12-31 (before supported range)", "date");

  const repeatedDate = await request(
    "GET",
    `/api/spots/${encodeURIComponent(east.spotId)}/sun?date=${SUN_DATE}&date=2026-12-21`,
  );
  expectErrorBody(repeatedDate, 400, "VALIDATION_ERROR", "GET sun with repeated date parameters", "date");

  const listAfterInvalid = await request("GET", "/api/spots");
  expectStatus(listAfterInvalid, 200, "GET /api/spots after invalid POSTs");
  check(
    Array.isArray(listAfterInvalid.json.spots) && !listAfterInvalid.json.spots.some((spot) => spot.name.startsWith("Smoke invalid")),
    "invalid POSTs did not save any spot",
  );

  // 8. 404s ---------------------------------------------------------------------
  console.log("\nNot found");
  const unknownApi = await request("GET", "/api/nope");
  expectErrorBody(unknownApi, 404, "NOT_FOUND", "GET /api/nope (unknown API route)");
  const unknownApiPost = await request("POST", "/api/nope", {});
  expectErrorBody(unknownApiPost, 404, "NOT_FOUND", "POST /api/nope (unknown API route)");
  const unknownApiPostGet = await request("GET", "/api/spots/does-not-exist-" + suffix);
  expectErrorBody(unknownApiPostGet, 404, "NOT_FOUND", "GET /api/spots/<missing id>");
  const deleteMissing = await request("DELETE", `/api/spots/does-not-exist-${suffix}`);
  expectErrorBody(deleteMissing, 404, "NOT_FOUND", "DELETE /api/spots/<missing id> is consistently 404");

  // 9. Delete the temp spot and verify absence ---------------------------------
  console.log("\nDelete the temporary spot");
  const tempId = tempSpot.spotId;
  const deleted = await request("DELETE", `/api/spots/${encodeURIComponent(tempId)}`);
  expectStatus(deleted, 200, "DELETE temp spot");
  expectJson(deleted, "DELETE temp spot");
  check(
    isPlainObject(deleted.json) && deleted.json.deleted === true && deleted.json.spotId === tempId && Object.keys(deleted.json).length === 2,
    'DELETE returns exactly {deleted:true,spotId}',
    snippet(deleted.text),
  );
  const getDeleted = await request("GET", `/api/spots/${encodeURIComponent(tempId)}`);
  expectErrorBody(getDeleted, 404, "NOT_FOUND", "GET deleted temp spot -> 404 NOT_FOUND");
  const deleteAgain = await request("DELETE", `/api/spots/${encodeURIComponent(tempId)}`);
  expectErrorBody(deleteAgain, 404, "NOT_FOUND", "DELETE already-deleted temp spot -> 404 NOT_FOUND");
  const listAfterDelete = await request("GET", "/api/spots");
  expectStatus(listAfterDelete, 200, "GET /api/spots after deleting temp spot");
  check(
    Array.isArray(listAfterDelete.json.spots) && !listAfterDelete.json.spots.some((spot) => spot.spotId === tempId),
    "deleted temp spot no longer appears in GET /api/spots",
  );
  check(
    Array.isArray(listAfterDelete.json.spots) && listAfterDelete.json.spots.some((spot) => spot.spotId === east.spotId) && listAfterDelete.json.spots.some((spot) => spot.spotId === west.spotId),
    "seeded demo spots remain after the smoke run",
  );
}

async function cleanup(createdIds) {
  let cleanupFailed = false;
  for (const id of createdIds) {
    try {
      const result = await request("DELETE", `/api/spots/${encodeURIComponent(id)}`);
      if (result.status === 200) {
        console.log(`  ✓ cleanup: deleted temp spot ${id}`);
      } else if (result.status === 404) {
        console.log(`  · cleanup: temp spot ${id} was already deleted`);
      } else {
        cleanupFailed = true;
        console.error(`  ! cleanup: DELETE temp spot ${id} returned HTTP ${result.status}`);
      }
    } catch (error) {
      cleanupFailed = true;
      console.error(`  ! cleanup: failed to delete temp spot ${id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return cleanupFailed;
}

async function main() {
  baseUrl = resolveBaseUrl();
  console.log(`Smoke testing Dhoop at ${baseUrl}`);
  const createdIds = [];
  let failure = null;
  try {
    await runChecks(createdIds);
  } catch (error) {
    failure = error;
  }
  if (createdIds.length > 0) {
    console.log("\nCleanup");
    const cleanupFailed = await cleanup(createdIds);
    if (cleanupFailed && !failure) {
      failure = new Error("Smoke checks passed but the temporary spot could not be cleaned up.");
    }
  }
  if (failure) {
    console.error(`\n✗ Smoke test failed: ${failure instanceof Error ? failure.message : String(failure)}`);
    console.error(`  (${passed} checks passed before the failure)`);
    process.exit(1);
  }
  console.log(`\nSmoke tests passed (${passed} checks)`);
}

main().catch((error) => {
  console.error(`\n✗ Smoke test failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
