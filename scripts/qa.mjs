#!/usr/bin/env node
/**
 * Dhoop — live browser QA (Playwright-core + installed system Chrome, headless).
 *
 * Usage:
 *   BASE_URL=https://<stack>.lambda-url.ap-south-1.on.aws node scripts/qa.mjs
 *   node scripts/qa.mjs https://<stack>.lambda-url.ap-south-1.on.aws
 *
 * Env:
 *   BASE_URL      live base URL (or pass it as the first CLI argument)
 *   CHROME_PATH   override the Chrome executable (defaults to /Applications/Google Chrome.app/...)
 *   QA_HEADFUL=1  run headed for debugging
 *
 * What it does
 *   - Exercises the live app exactly as a user would, against the data-testid hooks frozen in PLAN.md.
 *   - Records every computed window/total, API snapshot, a11y observation and console/network failure.
 *   - Writes clean screenshots to docs/screenshots/{desktop-home,mobile-home,sky-chart,compare}.png.
 *   - Writes evidence to qa-artifacts/qa-results.json, docs/screenshots/qa/qa-evidence.{json,md}.
 *   - Exits non-zero if any assertion fails (including runtime console errors / failed requests).
 *
 * Safety / hygiene for the shared public workspace (the app has no auth):
 *   - Before starting: removes stale spots named exactly "North test" left by a previous QA run, and
 *     resets East/West balcony geometry to the frozen DEMO_SPOTS values if it has drifted from them.
 *   - In a finally block (even on failure/crash): deletes any "North test" spot and restores East
 *     balcony to the exact spot object captured just before this run edited it.
 *   - The intended end state is exactly the two seeded demo spots.
 *
 * This script only mutates spots through the public API for that hygiene; all feature flows themselves
 * go through the UI. It never imports product code.
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHOTS_DIR = path.join(ROOT, "docs", "screenshots");
const QA_SHOTS_DIR = path.join(SHOTS_DIR, "qa");
const ARTIFACTS_DIR = path.join(ROOT, "qa-artifacts");
const RESULTS_JSON = path.join(ARTIFACTS_DIR, "qa-results.json");
const EVIDENCE_JSON = path.join(QA_SHOTS_DIR, "qa-evidence.json");
const EVIDENCE_MD = path.join(QA_SHOTS_DIR, "qa-evidence.md");

const rawBase = (process.env.BASE_URL || process.argv[2] || "").trim();
if (!rawBase) {
  console.error("Usage: BASE_URL=https://<live-url> node scripts/qa.mjs   (or: node scripts/qa.mjs https://<live-url>)");
  process.exit(2);
}
let BASE_URL;
try {
  const u = new URL(rawBase);
  if (!/^https?:$/.test(u.protocol)) throw new Error("URL must be http(s)");
  BASE_URL = rawBase.replace(/\/+$/, "");
} catch (err) {
  console.error(`Invalid BASE_URL ${JSON.stringify(rawBase)}: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(2);
}

// ---------------------------------------------------------------------------
// Frozen contract constants (mirrors PLAN.md / src/shared/constants.ts; plain JS cannot import TS)
// ---------------------------------------------------------------------------
const TARGET_DATE = "2026-12-20";
const SUMMER_DATE = "2027-06-21";
const NORTH_NAME = "North test";
const EAST_NAME = "East balcony";
const WEST_NAME = "West balcony";
const NO_DIRECT_SUN_PREFIX = "No direct sun reaches this spot on";
const TAGLINE = "When winter sun finds your spot";
const BADGE = "Clear-sky estimate";
const STATUS_HEADINGS = ["Sun is on this spot now", "Shade right now", "Sun is down"];
const PENDING_RE = /(calculating|updating|previewing|loading|please wait|wait…|wait\.\.\.|fetching|pending)/i;

const DEMO = {
  east: {
    name: EAST_NAME,
    cityLabel: "Jaipur",
    latitude: 26.9124,
    longitude: 75.7873,
    timezone: "Asia/Kolkata",
    facingAzimuthDeg: 90,
    obstructionDistanceM: 18,
    obstructionHeightM: 12,
  },
  west: {
    name: WEST_NAME,
    cityLabel: "Jaipur",
    latitude: 26.9124,
    longitude: 75.7873,
    timezone: "Asia/Kolkata",
    facingAzimuthDeg: 270,
    obstructionDistanceM: 18,
    obstructionHeightM: 12,
  },
};

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
].filter(Boolean);

const STARTED_AT = new Date().toISOString();
const todayIST = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

function pwVersion() {
  try {
    const require = createRequire(import.meta.url);
    return require("playwright-core/package.json").version || null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Evidence + check harness
// ---------------------------------------------------------------------------
const evidence = {
  meta: {
    tool: "scripts/qa.mjs",
    baseUrl: BASE_URL,
    startedAt: STARTED_AT,
    finishedAt: null,
    node: process.version,
    playwrightCore: pwVersion(),
    browser: null,
    viewports: { desktop: "1440x900", mobile: "390x844", smallMobile: "360x800" },
    targetDate: TARGET_DATE,
    summerDate: SUMMER_DATE,
    northTestName: NORTH_NAME,
  },
  result: null,
  phases: [],
  checks: [],
  advisories: [],
  failures: [],
  failureCount: 0,
  checkCount: 0,
  values: {},
  api: {},
  errors: { consoleErrors: [], pageErrors: [], requestFailures: [], httpErrors: [] },
  screenshots: [],
  artifacts: { resultsJson: path.relative(ROOT, RESULTS_JSON), evidenceJson: path.relative(ROOT, EVIDENCE_JSON), evidenceMd: path.relative(ROOT, EVIDENCE_MD) },
  preconditions: null,
  cleanup: null,
  phaseErrors: [],
  a11y: {},
  viewportMetrics: {},
  summary: null,
};

const checks = [];
const advisories = [];
const phaseStatus = new Map();
let browser = null;
let desktopContext = null;
let desktopPage = null;
let mobileContext390 = null;
let mobilePage390 = null;
let mobileContext360 = null;
let mobilePage360 = null;

const state = {
  eastBeforeEdit: null,
  eastTouched: false,
  lastShotAt: null,
};

function log(msg = "") {
  console.log(msg);
}
function norm(s) {
  return String(s ?? "")
    .replace(/[\u00A0\u202F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
function truncate(s, n = 300) {
  s = String(s ?? "");
  return s.length > n ? `${s.slice(0, n)}…` : s;
}
function brief(v, n = 180) {
  let s;
  if (typeof v === "string") s = v;
  else {
    try {
      s = JSON.stringify(v);
    } catch {
      s = String(v);
    }
  }
  return truncate(s ?? "", n);
}
function check(name, ok, detail) {
  const rec = { name, ok: !!ok, detail: detail === undefined ? null : typeof detail === "string" ? truncate(detail, 700) : detail };
  checks.push(rec);
  if (ok) log(`  ✓ ${name}${typeof detail === "string" && detail ? ` — ${truncate(detail, 140)}` : ""}`);
  else log(`  ✗ FAIL ${name}${detail !== undefined ? ` — ${brief(detail, 320)}` : ""}`);
  return !!ok;
}
function advisory(name, detail) {
  const rec = { name, detail: detail === undefined ? null : typeof detail === "string" ? truncate(detail, 900) : detail };
  advisories.push(rec);
  log(`  ! note ${name}${detail !== undefined ? ` — ${brief(detail, 240)}` : ""}`);
}
function assertOrThrow(ok, message) {
  if (!ok) throw new Error(message);
}

async function phase(name, dependsOn, fn) {
  const blocked = (dependsOn || []).filter((d) => phaseStatus.get(d) !== "completed");
  if (blocked.length) {
    phaseStatus.set(name, "skipped");
    evidence.phases.push({ name, status: "skipped", blockedBy: blocked });
    log(`\n— SKIP ${name} (blocked by ${blocked.join(", ")})`);
    return false;
  }
  log(`\n▶ ${name}`);
  const t0 = Date.now();
  try {
    await fn();
    phaseStatus.set(name, "completed");
    evidence.phases.push({ name, status: "completed", durationMs: Date.now() - t0 });
    log(`✔ ${name} completed (${Date.now() - t0} ms)`);
    return true;
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    phaseStatus.set(name, "failed");
    evidence.phases.push({ name, status: "failed", durationMs: Date.now() - t0, error: truncate(message, 1200) });
    evidence.phaseErrors.push({ phase: name, error: truncate(message, 1200) });
    log(`✘ ${name} FAILED: ${message}`);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function cssAttr(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}
function deepCopy(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}
function pngSize(file) {
  const fd = fs.openSync(file, "r");
  try {
    const buf = Buffer.alloc(24);
    fs.readSync(fd, buf, 0, 24, 0);
    if (buf.length < 24 || buf.toString("ascii", 1, 4) !== "PNG") return null;
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), bytes: fs.statSync(file).size };
  } finally {
    fs.closeSync(fd);
  }
}
function localTime(iso, timezone = "Asia/Kolkata") {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return norm(new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", minute: "2-digit", hour12: true }).format(d));
}
/** "2 h 00 min" → 120, "45 min" → 45, "1h 05m" → 65, "0 min" → 0; returns null when no duration is present. */
function parseDurationMinutes(text) {
  if (!text) return null;
  const t = norm(text);
  let m = t.match(/(\d+)\s*(?:h|hr|hrs|hours?)\s*(?:(\d+)\s*(?:m|min|mins|minutes?))?/i);
  if (m) return parseInt(m[1], 10) * 60 + (m[2] ? parseInt(m[2], 10) : 0);
  m = t.match(/(\d+)\s*(?:m|min|mins|minutes?)\b/i);
  if (m) return parseInt(m[1], 10);
  return null;
}
function dateUTC(dateStr) {
  const [y, m, d] = String(dateStr).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}
/**
 * Whole-minute value the product displays for an API duration.
 * Mirrors formatDuration in src/server/solar.ts and src/client/lib/format.ts exactly:
 * clamp negatives to 0, round to one decimal minute, then round to whole minutes.
 * (e.g. 104.5 → 105 → "1 h 45 min"; 104.49 → 104.5 → 105 → "1 h 45 min".)
 */
function displayMinutes(minutes) {
  if (minutes === null || minutes === undefined || !Number.isFinite(Number(minutes))) return null;
  const safe = Number(minutes) > 0 ? Number(minutes) : 0;
  return Math.round(Math.round(safe * 10) / 10);
}
function dayDiff(a, b) {
  return Math.round((dateUTC(b) - dateUTC(a)) / 86400000);
}
function spotInputOf(spot) {
  const out = {
    name: spot.name,
    latitude: spot.latitude,
    longitude: spot.longitude,
    timezone: spot.timezone,
    facingAzimuthDeg: spot.facingAzimuthDeg,
    obstructionDistanceM: spot.obstructionDistanceM,
    obstructionHeightM: spot.obstructionHeightM,
  };
  if (typeof spot.cityLabel === "string" && spot.cityLabel.length) out.cityLabel = spot.cityLabel;
  return out;
}

// ---------------------------------------------------------------------------
// API access: Node-side (hygiene/cleanup) and in-page (evidence recorded in the browser)
// ---------------------------------------------------------------------------
async function nodeApi(method, apiPath, body, timeoutMs = 25000) {
  let res;
  try {
    res = await fetch(BASE_URL + apiPath, {
      method,
      headers: { accept: "application/json", ...(body !== undefined ? { "content-type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new Error(`${method} ${apiPath} failed: ${err && err.message ? err.message : String(err)}`);
  }
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON */
  }
  return { status: res.status, json, text: truncate(text, 2000) };
}
async function pageApi(page, apiPath) {
  return page.evaluate(async (p) => {
    try {
      const r = await fetch(p, { headers: { accept: "application/json" }, cache: "no-store" });
      const t = await r.text();
      let j = null;
      try {
        j = JSON.parse(t);
      } catch {
        /* non-JSON */
      }
      return { status: r.status, body: j };
    } catch (err) {
      return { status: 0, error: String((err && err.message) || err) };
    }
  }, apiPath);
}
async function fetchSunSnapshot(page, spotId, date) {
  const r = await pageApi(page, `/api/spots/${encodeURIComponent(spotId)}/sun?date=${encodeURIComponent(date)}`);
  if (r.status !== 200 || !r.body) throw new Error(`GET /api/spots/${spotId}/sun?date=${date} failed: HTTP ${r.status || "network error"}`);
  evidence.api.rawFetches = (evidence.api.rawFetches || 0) + 1;
  return r.body;
}
function summarizeCalc(c) {
  if (!c) return null;
  return {
    date: c.date,
    timezone: c.timezone,
    computedAt: c.computedAt,
    sunrise: c.sunrise,
    sunset: c.sunset,
    solarNoon: c.solarNoon,
    daylightMinutes: c.daylightMinutes,
    obstructionElevationDeg: c.obstructionElevationDeg,
    totalSunMinutes: c.totalSunMinutes,
    longestWindow: c.longestWindow,
    intervals: c.intervals,
    advice: c.advice,
    current: c.current ?? null,
    skyPathCount: Array.isArray(c.skyPath) ? c.skyPath.length : null,
    skyPathMaxAltitudeDeg: Array.isArray(c.skyPath) && c.skyPath.length ? Math.max(...c.skyPath.map((p) => Number(p.altitudeDeg) || 0)) : null,
    skyPathAltitudeAtSolarNoonDeg: (() => {
      if (!Array.isArray(c.skyPath) || !c.skyPath.length || !c.solarNoon) return null;
      const noon = new Date(c.solarNoon).getTime();
      let best = null;
      let bestDelta = Infinity;
      for (const p of c.skyPath) {
        const d = Math.abs(new Date(p.at).getTime() - noon);
        if (d < bestDelta) {
          bestDelta = d;
          best = p;
        }
      }
      return best ? { at: best.at, altitudeDeg: best.altitudeDeg, azimuthDeg: best.azimuthDeg, state: best.state } : null;
    })(),
  };
}

// ---------------------------------------------------------------------------
// Console / pageerror / request failure tracking (one tracker per page; attached before first navigation)
// ---------------------------------------------------------------------------
const trackers = [];
const trackerOf = new WeakMap();
function isApiUrl(url) {
  try {
    return new URL(url).pathname.startsWith("/api/");
  } catch {
    return false;
  }
}
function attachTrackers(page, label) {
  const t = { label, pending: new Set(), apiCalls: [], consoleErrors: 0, pageErrors: 0 };
  trackers.push(t);
  trackerOf.set(page, t);
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    t.consoleErrors += 1;
    let loc = {};
    try {
      loc = msg.location() || {};
    } catch {
      /* ignore */
    }
    evidence.errors.consoleErrors.push({ page: label, text: truncate(msg.text(), 700), url: loc.url || null, line: loc.lineNumber ?? null, at: new Date().toISOString() });
  });
  page.on("pageerror", (err) => {
    t.pageErrors += 1;
    evidence.errors.pageErrors.push({ page: label, message: truncate((err && err.message) || String(err), 900), stack: truncate((err && err.stack) || "", 1600), at: new Date().toISOString() });
  });
  page.on("request", (req) => {
    if (isApiUrl(req.url())) t.pending.add(req);
  });
  page.on("requestfinished", (req) => t.pending.delete(req));
  page.on("requestfailed", (req) => {
    t.pending.delete(req);
    const failure = (req.failure() && req.failure().errorText) || "unknown";
    evidence.errors.requestFailures.push({
      page: label,
      method: req.method(),
      url: req.url(),
      resourceType: req.resourceType(),
      failure,
      aborted: failure === "net::ERR_ABORTED",
      at: new Date().toISOString(),
    });
  });
  page.on("response", (res) => {
    const req = res.request();
    const url = res.url();
    let u = null;
    try {
      u = new URL(url);
    } catch {
      /* ignore */
    }
    if (u && u.pathname.startsWith("/api/")) {
      t.apiCalls.push({ method: req.method(), path: u.pathname + u.search, status: res.status(), resourceType: req.resourceType(), at: new Date().toISOString() });
    }
    if (res.status() >= 400) {
      evidence.errors.httpErrors.push({
        page: label,
        method: req.method(),
        url: u ? (u.origin === new URL(BASE_URL).origin ? u.pathname + u.search : url) : url,
        status: res.status(),
        resourceType: req.resourceType(),
        at: new Date().toISOString(),
      });
    }
  });
  page.on("close", () => t.pending.clear());
  return t;
}

// ---------------------------------------------------------------------------
// Playwright helpers (auto-waiting + explicit polling; no fixed sleeps for state)
// ---------------------------------------------------------------------------
async function isVisibleQuick(locator) {
  try {
    return await locator.first().isVisible();
  } catch {
    return false;
  }
}
async function waitUntil(fn, { timeout = 8000, interval = 100 } = {}) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try {
      if (await fn()) return true;
    } catch {
      /* keep polling */
    }
    await sleep(interval);
  }
  try {
    return !!(await fn());
  } catch {
    return false;
  }
}
/** Wait until no /api request is in flight AND the loading indicator is hidden for `quietMs` continuously. */
async function settle(page, { quietMs = 280, timeout = 14000 } = {}) {
  const tr = trackerOf.get(page);
  const t0 = Date.now();
  let quietStart = null;
  while (Date.now() - t0 < timeout) {
    const loading = await isVisibleQuick(page.locator('[data-testid="loading"]'));
    const busy = loading || (tr && tr.pending.size > 0);
    if (busy) quietStart = null;
    else {
      if (quietStart === null) quietStart = Date.now();
      if (Date.now() - quietStart >= quietMs) break;
    }
    await sleep(70);
  }
  if (Date.now() - t0 >= timeout) advisory("settle-timeout", `Page still busy after ${timeout} ms (in-flight API: ${tr ? tr.pending.size : "?"}, loading visible: ${await isVisibleQuick(page.locator('[data-testid="loading"]'))}).`);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))))).catch(() => {});
  await sleep(80);
}
function sunResponsePromise(page, date, timeout = 12000) {
  return page
    .waitForResponse(
      (res) => {
        if (res.request().method() !== "GET") return false;
        let u;
        try {
          u = new URL(res.url());
        } catch {
          return false;
        }
        return u.pathname.startsWith("/api/spots/") && u.pathname.endsWith("/sun") && u.searchParams.get("date") === date;
      },
      { timeout },
    )
    .catch(() => null);
}
function responsePromise(page, method, pathPredicate, timeout = 12000) {
  return page
    .waitForResponse(
      (res) => {
        if (res.request().method() !== method) return false;
        let u;
        try {
          u = new URL(res.url());
        } catch {
          return false;
        }
        return pathPredicate(u.pathname);
      },
      { timeout },
    )
    .catch(() => null);
}
async function forceInputValue(locator, value) {
  await locator.evaluate((el, v) => {
    const isTextarea = el.tagName === "TEXTAREA";
    const proto = isTextarea ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value") && Object.getOwnPropertyDescriptor(proto, "value").set;
    if (setter) setter.call(el, v);
    else el.value = v;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, String(value));
}
async function fillField(locator, value, label = "field") {
  await locator.waitFor({ state: "visible" });
  await locator.scrollIntoViewIfNeeded().catch(() => {});
  const meta = await locator.evaluate((el) => ({ tag: el.tagName.toLowerCase(), type: el.getAttribute("type") || "", readOnly: !!el.readOnly, disabled: !!el.disabled }));
  if (!["input", "textarea", "select"].includes(meta.tag)) throw new Error(`${label} is <${meta.tag}>, not a fillable form control`);
  if (meta.readOnly || meta.disabled) throw new Error(`${label} is ${meta.disabled ? "disabled" : "read-only"}`);
  const target = String(value);
  await locator.fill(target);
  let v = await locator.inputValue();
  if (v !== target) {
    await forceInputValue(locator, target);
    v = await locator.inputValue();
  }
  if (v !== target) throw new Error(`${label} did not accept ${JSON.stringify(target)} (shows ${JSON.stringify(v)})`);
  return v;
}
async function waitForSpots(page, timeout = 30000) {
  try {
    await page.locator('[data-testid="spot-card"]').first().waitFor({ state: "visible", timeout });
  } catch {
    const errText = norm(await page.locator('[data-testid="error-banner"]').first().innerText().catch(() => ""));
    const loading = await isVisibleQuick(page.locator('[data-testid="loading"]'));
    const bodyText = norm(await page.locator("body").innerText().catch(() => "")).slice(0, 300);
    throw new Error(`No spot cards visible after ${timeout} ms (error-banner: ${errText || "none"}; loading visible: ${loading}; body: ${bodyText || "empty"}; url: ${page.url()})`);
  }
  await settle(page);
}
async function visibleText(locator, timeout = 9000) {
  await locator.first().waitFor({ state: "visible", timeout });
  return norm(await locator.first().innerText().catch(() => ""));
}
async function waitForStableText(locator, { timeout = 9000, stableMs = 360 } = {}) {
  const t0 = Date.now();
  let last = null;
  let since = null;
  while (Date.now() - t0 < timeout) {
    let cur = "";
    try {
      cur = norm(await locator.first().innerText({ timeout: 500 }));
    } catch {
      cur = "";
    }
    if (cur && !PENDING_RE.test(cur)) {
      if (cur === last) {
        if (since === null) since = Date.now();
        if (Date.now() - since >= stableMs) return cur;
      } else {
        last = cur;
        since = Date.now();
      }
    } else {
      last = null;
      since = null;
    }
    await sleep(100);
  }
  return last || "";
}
function spotCard(page, name) {
  return page.locator(`[data-testid="spot-card"][data-spot-name="${cssAttr(name)}"]`).first();
}
async function isCardSelected(card) {
  return (await card.getAttribute("data-selected").catch(() => null)) === "true";
}
async function selectSpot(page, name) {
  const card = spotCard(page, name);
  await card.waitFor({ state: "visible", timeout: 9000 });
  if (await isCardSelected(card)) {
    await settle(page);
    return { alreadySelected: true, status: null };
  }
  const dateInput = page.locator('[data-testid="date-input"]');
  const date = (await dateInput.inputValue().catch(() => "")) || null;
  const respP = date ? sunResponsePromise(page, date) : null;
  await card.scrollIntoViewIfNeeded().catch(() => {});
  // Prefer the card's own select button (if the card wraps one), so clicking never lands on its Edit icon.
  let selected = false;
  const inner = card.locator('button:not([data-testid="spot-edit"]):not([data-testid="spot-delete"]), [role="button"]').first();
  if (await inner.count()) {
    await inner.click().catch(() => {});
    selected = await waitUntil(async () => isCardSelected(card), { timeout: 3000 });
  }
  if (!selected) {
    await card.click().catch(() => {});
    selected = await waitUntil(async () => isCardSelected(card), { timeout: 3500 });
  }
  if (!selected) throw new Error(`Clicking the "${name}" card did not set data-selected="true" on it.`);
  const resp = respP ? await respP : null;
  await settle(page);
  return { alreadySelected: false, status: resp ? resp.status() : null };
}
async function waitEditorOpen(page, timeout = 6000) {
  const dialog = page.locator('[data-testid="spot-editor"]').first();
  try {
    await dialog.waitFor({ state: "visible", timeout });
  } catch {
    throw new Error(`[data-testid="spot-editor"] did not become visible within ${timeout} ms`);
  }
  await settle(page);
  return dialog;
}
/** Scope to the dialog when fields are nested inside it, else fall back to the page (unique testid). */
async function editorEl(page, id) {
  const scoped = page.locator(`[data-testid="spot-editor"] [data-testid="${cssAttr(id)}"]`);
  if ((await scoped.count()) > 0) return scoped.first();
  return page.locator(`[data-testid="${cssAttr(id)}"]`).first();
}
async function openEditorFor(page, name) {
  const card = spotCard(page, name);
  await card.waitFor({ state: "visible", timeout: 9000 });
  if (!(await isCardSelected(card))) await selectSpot(page, name);
  // 1) spot-edit on the card itself
  const cardEdit = card.locator('[data-testid="spot-edit"]').first();
  if (await isVisibleQuick(cardEdit)) {
    await cardEdit.scrollIntoViewIfNeeded().catch(() => {});
    await cardEdit.click();
    await waitEditorOpen(page);
    return "card [data-testid=spot-edit]";
  }
  // 2) a visible spot-edit elsewhere (not belonging to another spot's card)
  const all = page.locator('[data-testid="spot-edit"]');
  const n = await all.count();
  for (let i = 0; i < n; i++) {
    const c = all.nth(i);
    if (!(await c.isVisible().catch(() => false))) continue;
    const owner = await c.evaluate((el) => {
      const cardEl = el.closest('[data-testid="spot-card"]');
      return cardEl ? cardEl.getAttribute("data-spot-name") : "";
    }).catch(() => "");
    if (owner && owner !== name) continue;
    await c.click();
    await waitEditorOpen(page);
    return "visible [data-testid=spot-edit] for selected spot";
  }
  // 3) any visible button whose accessible name starts with "Edit"
  const named = page.getByRole("button", { name: /^edit\b/i });
  const m = await named.count();
  for (let i = 0; i < m; i++) {
    const c = named.nth(i);
    if (!(await c.isVisible().catch(() => false))) continue;
    await c.click();
    await waitEditorOpen(page);
    return "button accessible name /^Edit/";
  }
  throw new Error(`No edit control found for selected spot "${name}" (expected [data-testid="spot-edit"] on the card, or a visible Edit button after selecting the card).`);
}
async function dismissOverlays(page) {
  for (let i = 0; i < 3; i++) {
    const confirm = page.locator('[data-testid="confirm-delete"]').first();
    const confirmCancel = page.locator('[data-testid="confirm-cancel"]').first();
    if ((await isVisibleQuick(confirm)) && (await isVisibleQuick(confirmCancel))) {
      await confirmCancel.click().catch(() => {});
      await sleep(250);
      continue;
    }
    if (await isVisibleQuick(page.locator('[data-testid="spot-editor"]'))) {
      await page.keyboard.press("Escape").catch(() => {});
      await sleep(300);
      continue;
    }
    break;
  }
}
/** Set the native date input and wait for the recalculated /sun response (plus UI settle). */
async function setDate(page, date) {
  const input = page.locator('[data-testid="date-input"]').first();
  await input.waitFor({ state: "visible", timeout: 9000 });
  const before = await input.inputValue();
  if (before === date) {
    await settle(page);
    return { changed: false, status: null, value: date, from: before };
  }
  let respP = sunResponsePromise(page, date);
  await input.fill(date);
  let value = await input.inputValue();
  if (value !== date) {
    await forceInputValue(input, date);
    value = await input.inputValue();
  }
  let resp = await respP;
  if (!resp) {
    // Give frameworks that commit on Enter/change a second chance before continuing.
    respP = sunResponsePromise(page, date, 5000);
    await input.press("Enter").catch(() => {});
    await input.evaluate((el) => el.dispatchEvent(new Event("change", { bubbles: true }))).catch(() => {});
    resp = await respP;
    if (!resp) advisory(`date-no-response:${date}`, "No GET /api/spots/:id/sun response was observed within 17 s of filling the date input; continuing with DOM assertions.");
  }
  await settle(page);
  return { changed: true, status: resp ? resp.status() : null, value, from: before };
}
async function readToast(page) {
  const toast = page.locator('[data-testid="toast"]').first();
  const visible = await waitUntil(async () => isVisibleQuick(toast), { timeout: 5000 });
  const text = visible ? norm(await toast.innerText().catch(() => "")) : "";
  return { visible, text };
}
async function prepareShot(page) {
  await page.evaluate(() => (document.fonts && document.fonts.ready ? document.fonts.ready.then(() => null) : null)).catch(() => {});
  // Clean deliverable screenshots: release focus first so no focus ring / text selection highlight is captured.
  await page.evaluate(() => {
    const a = document.activeElement;
    if (a && a !== document.body && typeof a.blur === "function") a.blur();
  }).catch(() => {});
  const toast = page.locator('[data-testid="toast"]').first();
  if (await isVisibleQuick(toast)) await waitUntil(async () => !(await isVisibleQuick(toast)), { timeout: 7000 });
  await waitUntil(async () => !(await isVisibleQuick(page.locator('[data-testid="loading"]'))), { timeout: 5000 });
  await sleep(280);
}
function recordShot(file, extra = {}) {
  let dims = null;
  try {
    dims = pngSize(file);
  } catch {
    /* ignore */
  }
  const rec = { file: path.relative(ROOT, file), ...(dims || {}), ...extra };
  evidence.screenshots = evidence.screenshots.filter((s) => s.file !== rec.file).concat(rec);
  log(`  [shot] ${rec.file}${dims ? ` (${dims.width}×${dims.height}, ${dims.bytes} bytes)` : ""}`);
  return rec;
}
async function shoot(page, relFile, { locator = null, fullPage = false } = {}) {
  const file = path.join(ROOT, relFile);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (locator) {
    await locator.scrollIntoViewIfNeeded().catch(() => {});
    await locator.screenshot({ path: file, animations: "disabled", caret: "hide" });
  } else {
    await page.screenshot({ path: file, fullPage, animations: "disabled", caret: "hide" });
  }
  return recordShot(file);
}
async function failureShot(page, phaseName) {
  try {
    const rel = path.join("qa-artifacts", `failure-${phaseName.replace(/[^a-z0-9-]+/gi, "-")}.png`);
    await page.screenshot({ path: path.join(ROOT, rel), fullPage: false, caret: "hide", timeout: 5000 });
    log(`  [failure shot] ${rel}`);
  } catch {
    /* best effort */
  }
}

// ---------------------------------------------------------------------------
// In-page analyses (DOM geometry, a11y, contrast, clipping, compare bars)
// ---------------------------------------------------------------------------
async function countRows(page, testid) {
  return page.evaluate((id) => {
    const root = document.querySelector(`[data-testid="${id}"]`);
    if (!root) return { count: 0, mode: "missing", sample: [] };
    const shown = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && parseFloat(cs.opacity || "1") > 0.05;
    };
    const clean = (s) => (s || "").replace(/[\u00A0\u202F]/g, " ").replace(/\s+/g, " ").trim();
    let rows = [...root.querySelectorAll('li, [role="listitem"], tr, [data-testid="sun-window"], [data-testid="window-row"]')].filter(shown);
    if (rows.length) return { count: rows.length, mode: "semantic-rows", sample: rows.slice(0, 4).map((e) => clean(e.innerText).slice(0, 90)) };
    // A real list container that is currently empty (e.g. "no direct sun windows") must count as zero rows —
    // do not mistake its empty-state paragraph for a row. Only fall back to direct children when the markup
    // has no list semantics at all.
    const listContainer = root.matches("ol, ul, table, [role=list], [role=listbox]") ? root : root.querySelector("ol, ul, table, [role=list], [role=listbox]");
    if (listContainer) return { count: 0, mode: "semantic-list-empty", sample: [], fallbackText: clean(root.innerText).slice(0, 160) };
    rows = [...root.children].filter((e) => shown(e) && clean(e.innerText).length > 0);
    // An empty-state paragraph ("No direct sun windows on this date…") is not a window row even when the component
    // omits the <ol> entirely in that state.
    if (rows.length === 1 && /no direct sun windows|no sun windows|no windows on this date/i.test(clean(rows[0].innerText))) {
      return { count: 0, mode: "empty-state", sample: [], emptyText: clean(rows[0].innerText).slice(0, 160) };
    }
    if (rows.length) return { count: rows.length, mode: "direct-children", sample: rows.slice(0, 4).map((e) => clean(e.innerText).slice(0, 90)) };
    return { count: 0, mode: "none", sample: [], text: clean(root.innerText).slice(0, 200) };
  }, testid);
}

/** Stable, cheap DOM signature for checking that chart/timeline react to selection/date/height changes. */
async function domSignature(page, testid) {
  return page.evaluate((id) => {
    const root = document.querySelector(`[data-testid="${id}"]`);
    if (!root) return null;
    const html = root.innerHTML;
    let hash = 5381;
    for (let i = 0; i < html.length; i++) hash = ((hash << 5) + hash + html.charCodeAt(i)) >>> 0;
    const shapes = [...root.querySelectorAll("path, polyline, line, circle, rect, polygon, ellipse")];
    let pathLength = 0;
    for (const s of shapes) {
      if (s.tagName.toLowerCase() === "path" || s.tagName.toLowerCase() === "polyline") {
        try {
          pathLength += s.getTotalLength();
        } catch {
          /* ignore */
        }
      }
    }
    const bars = [...root.querySelectorAll('[data-testid="compare-bar"], [role="progressbar"], [data-testid="window-bar"], [data-active="true"]')].map((el) => {
      const r = el.getBoundingClientRect();
      return { testid: el.getAttribute("data-testid"), w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
    });
    return {
      testid: id,
      htmlLength: html.length,
      htmlHash: hash.toString(16),
      shapeCount: shapes.length,
      pathLength: Math.round(pathLength * 10) / 10,
      bars,
      textLength: (root.innerText || "").length,
    };
  }, testid);
}

async function analyzeSkyChart(page) {
  const chart = page.locator('[data-testid="sky-chart"]').first();
  await chart.waitFor({ state: "visible", timeout: 9000 });
  await chart.scrollIntoViewIfNeeded().catch(() => {});
  const info = await chart.evaluate((root) => {
    const clean = (s) => (s || "").replace(/[\u00A0\u202F]/g, " ").replace(/\s+/g, " ").trim();
    const txt = (el) => clean(el.innerText || el.textContent || "");
    const svgs = [...root.querySelectorAll("svg")];
    if (root.tagName.toLowerCase() === "svg") svgs.unshift(root);
    const geom = [];
    for (const svg of svgs) {
      const shapes = [...svg.querySelectorAll("path, polyline, line, circle, ellipse, rect, polygon")];
      let totalPathLength = 0;
      let pathsWithLength = 0;
      let nonzeroBBox = 0;
      for (const sh of shapes) {
        const tag = sh.tagName.toLowerCase();
        let len = 0;
        if (tag === "path" || tag === "polyline") {
          try {
            len = sh.getTotalLength();
          } catch {
            /* ignore */
          }
        }
        if (len > 0) {
          totalPathLength += len;
          pathsWithLength += 1;
        }
        let bb = null;
        try {
          bb = sh.getBBox();
        } catch {
          /* ignore */
        }
        if (bb && (bb.width > 0 || bb.height > 0)) nonzeroBBox += 1;
      }
      const sr = svg.getBoundingClientRect();
      geom.push({
        width: Math.round(sr.width),
        height: Math.round(sr.height),
        shapeCount: shapes.length,
        pathsWithLength,
        totalPathLength: Math.round(totalPathLength * 10) / 10,
        nonzeroBBoxShapes: nonzeroBBox,
      });
    }
    const svgText = svgs.map((s) => [...s.querySelectorAll("text, tspan")].map((t) => txt(t)).join(" ")).join(" ");
    const htmlText = txt(root);
    const chunks = [];
    const safeId = (v) => (window.CSS && CSS.escape ? CSS.escape(v) : v);
    const push = (source, text) => {
      const t = txt({ innerText: text, textContent: text });
      if (t) chunks.push({ source, text: t });
    };
    const inspect = (el, source) => {
      if (!el) return;
      const al = el.getAttribute("aria-label");
      if (al) push(`${source}:aria-label`, al);
      const ad = el.getAttribute("aria-describedby");
      if (ad) {
        for (const id of ad.split(/\s+/).filter(Boolean)) {
          const de = document.getElementById(id);
          if (de) push(`${source}:aria-describedby#${id}`, txt(de));
        }
      }
      const alb = el.getAttribute("aria-labelledby");
      if (alb) {
        for (const id of alb.split(/\s+/).filter(Boolean)) {
          const le = document.getElementById(id);
          if (le) push(`${source}:aria-labelledby#${id}`, txt(le));
        }
      }
    };
    inspect(root, "chart-root");
    inspect(root.parentElement, "chart-parent");
    for (const el of root.querySelectorAll("[aria-label], [aria-describedby], [aria-labelledby], [role=img], figcaption, .sr-only, .visually-hidden, title, desc")) {
      inspect(el, "chart-descendant");
      if (el.matches("figcaption, .sr-only, .visually-hidden")) push("chart-alt-text", txt(el).startsWith(el.getAttribute("aria-label") || "\u0000") ? "" : txt(el));
    }
    for (const p of root.querySelectorAll("p")) push("chart-paragraph", txt(p));
    return {
      rootTag: root.tagName.toLowerCase(),
      svgCount: svgs.length,
      geometry: geom,
      svgText: svgText.slice(0, 800),
      htmlText: htmlText.slice(0, 1600),
      summaryChunks: chunks,
      summaryText: clean(chunks.map((c) => c.text).join(" ")).slice(0, 1600),
    };
  });
  return { chart, info };
}

/** Return the element handle of the chart's card: the root itself if it is a card-like wrapper, else the nearest sensible ancestor. */
async function skyChartShotHandle(page) {
  const chart = page.locator('[data-testid="sky-chart"]').first();
  return chart.evaluateHandle((root) => {
    function pick() {
      let n = root;
      let chosen = root;
      for (let i = 0; i < 6 && n && n.parentElement; i++) {
        n = n.parentElement;
        if (n === document.body || n === document.documentElement) break;
        const isCard = n.matches("section, article, figure") || !!n.querySelector("h2, h3, h4");
        if (isCard) {
          const r = n.getBoundingClientRect();
          if (r.height <= 760 && r.width <= 1240) chosen = n;
          break;
        }
      }
      return chosen;
    }
    return pick();
  });
}

/**
 * Lightweight clipped-text detector. It deliberately ignores:
 *   - screen-reader-only boxes (1–2 px clipped/absolute text, e.g. .sr-only labels),
 *   - elements inside legitimate horizontal scrollers/carousels (overflow-x auto/scroll),
 *   - content simply below the fold (it is reachable by vertical scrolling; document overflow is checked separately).
 * It flags text-bearing leaves pushed horizontally out of the viewport without a scroller, text cut off by
 * overflow hidden/clip (e.g. ellipsis/nowrap truncation), and SVG labels pushed out of the viewport or cut by a
 * hidden-overflow ancestor.
 */
async function findClippedText(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
    const styleShown = (el) => {
      const cs = getComputedStyle(el);
      return cs.visibility !== "hidden" && cs.display !== "none" && parseFloat(cs.opacity || "1") > 0.05;
    };
    const shown = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && styleShown(el);
    };
    // sr-only pattern: a 1–2 px box that is clipped or absolutely positioned. Not a visually clipped label.
    const srOnly = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const clipped = cs.clipPath && cs.clipPath !== "none" ? true : !!(cs.clip && cs.clip !== "auto");
      return (r.width <= 2 || r.height <= 2) && (clipped || cs.position === "absolute");
    };
    const scrollAncestor = (el) => {
      let n = el.parentElement;
      while (n && n !== document.documentElement) {
        const cs = getComputedStyle(n);
        if (/(auto|scroll)/.test(cs.overflowX) || /(auto|scroll)/.test(cs.overflow)) return true;
        n = n.parentElement;
      }
      return false;
    };
    const skipTags = new Set(["script", "style", "noscript", "option", "select", "textarea", "input", "title", "desc", "head", "meta", "link"]);
    const out = [];
    const add = (el, kind, extra) => {
      out.push({ kind, tag: el.tagName.toLowerCase(), testid: el.getAttribute("data-testid") || el.closest("[data-testid]")?.getAttribute("data-testid") || null, text: clean(el.innerText || el.textContent || "").slice(0, 70), ...extra });
    };
    for (const el of [...document.querySelectorAll("body *")]) {
      if (skipTags.has(el.tagName.toLowerCase()) || !shown(el) || srOnly(el)) continue;
      if (el.closest('[aria-hidden="true"]') || el.closest("svg")) continue;
      const cs = getComputedStyle(el);
      const hasElementChild = [...el.children].some((c) => clean(c.innerText || c.textContent || "").length > 0);
      if (hasElementChild) continue;
      const text = clean([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" "));
      if (!text) continue;
      const r = el.getBoundingClientRect();
      if ((r.left < -1.5 || r.right > vw + 1.5) && !scrollAncestor(el)) add(el, "outside-viewport-horizontally", { left: Math.round(r.left), right: Math.round(r.right), vw });
      // Only hidden/clip overflow actually cuts text off; overflow auto/scroll is scrollable content.
      const ox = cs.overflowX;
      if ((ox === "hidden" || ox === "clip") && el.scrollWidth > el.clientWidth + 1.5 && el.clientWidth > 0) add(el, "text-truncated-by-overflow", { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, overflowX: ox, textOverflow: cs.textOverflow });
    }
    // SVG labels: out of the viewport horizontally (not in a scroller) or cut off by a hidden-overflow ancestor.
    for (const t of document.querySelectorAll("svg text, svg tspan")) {
      if (!shown(t) || srOnly(t)) continue;
      const r = t.getBoundingClientRect();
      const txt = clean(t.textContent || "");
      if (!txt) continue;
      if ((r.left < -1.5 || r.right > vw + 1.5) && !scrollAncestor(t)) add(t, "svg-label-outside-viewport-horizontally", { left: Math.round(r.left), right: Math.round(r.right), vw });
      let n = t.parentElement;
      while (n && n !== document.body) {
        const ncs = getComputedStyle(n);
        const clippedX = ncs.overflowX === "hidden" || ncs.overflowX === "clip";
        const clippedY = ncs.overflowY === "hidden" || ncs.overflowY === "clip";
        if (clippedX || clippedY) {
          const nr = n.getBoundingClientRect();
          const outX = clippedX && (r.left < nr.left - 1.5 || r.right > nr.right + 1.5);
          const outY = clippedY && (r.top < nr.top - 1.5 || r.bottom > nr.bottom + 1.5);
          if (outX || outY) {
            add(t, "svg-label-clipped-by-ancestor", { text: txt.slice(0, 40), ancestor: n.tagName.toLowerCase(), ancestorTestid: n.getAttribute("data-testid") || null });
            break;
          }
        }
        n = n.parentElement;
      }
    }
    return out.slice(0, 24);
  });
}

async function collectContrast(page) {
  return page.evaluate(() => {
    const parse = (s) => {
      const m = String(s || "").match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(/[,\s/]+/).filter(Boolean).map((x) => parseFloat(x));
      return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    };
    const over = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
    const lum = (c) => {
      const f = (v) => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };
    const ratio = (a, b) => {
      const l1 = lum(a);
      const l2 = lum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const WHITE = { r: 255, g: 255, b: 255, a: 1 };
    const shown = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && parseFloat(cs.opacity || "1") > 0.05;
    };
    // Colors carried by a CSS gradient (computed background-image). Chrome serialises gradient stops as rgb()/rgba().
    const gradientStops = (image) => {
      if (!image || image === "none" || !/gradient\(/.test(image)) return [];
      const tokens = String(image).match(/rgba?\([^)]*\)/g) || [];
      const stops = [];
      for (const t of tokens) {
        const c = parse(t);
        if (c && c.a > 0) stops.push(c);
      }
      return stops;
    };
    /**
     * Effective text background(s) for an element. Where a surface is painted with a CSS gradient (e.g. the status
     * band's `background: linear-gradient(...)`, including the dark night variant), its background-color is
     * transparent — so a naive ancestor walk would wrongly measure the text against the paper behind the band.
     * Instead every gradient stop is treated as a possible backdrop, nearer translucent layers are composited over
     * each candidate, and `measure` reports the WORST contrast across candidates.
     */
    const bgOf = (el) => {
      const layers = [];
      let n = el;
      while (n && n.nodeType === 1) {
        const cs = getComputedStyle(n);
        const c = parse(cs.backgroundColor);
        const img = cs.backgroundImage && cs.backgroundImage !== "none" ? cs.backgroundImage : null;
        layers.push({ c: c && c.a > 0 ? c : null, img, el: n });
        if (c && c.a >= 0.999) break; // opaque background-color hides everything behind it
        if (img) {
          const stops = gradientStops(img);
          if (stops.some((s) => s.a >= 0.999)) break; // opaque gradient stops hide what is behind this layer
        }
        n = n.parentElement;
      }
      let cands = [{ color: WHITE, source: "white-fallback", hasImage: false }];
      for (let i = layers.length - 1; i >= 0; i--) {
        const layer = layers[i];
        const source = layer.el.getAttribute("data-testid") || layer.el.tagName.toLowerCase();
        let cur = cands;
        // background-color is painted beneath the layer's background-image
        if (layer.c) cur = cur.map((cand) => ({ color: over(layer.c, cand.color), source, hasImage: cand.hasImage }));
        if (layer.img) {
          const stops = gradientStops(layer.img);
          if (stops.length) {
            const next = [];
            for (const cand of cur) for (const s of stops) next.push({ color: over(s, cand.color), source, hasImage: true });
            cur = next;
          } else {
            // url()/image texture: keep the computed color candidate, flag it for manual review
            cur = cur.map((cand) => ({ color: cand.color, source: cand.source, hasImage: true }));
          }
        }
        if (cur !== cands) {
          const seen = new Set();
          const dedup = [];
          for (const x of cur) {
            const k = `${Math.round(x.color.r)},${Math.round(x.color.g)},${Math.round(x.color.b)}`;
            if (!seen.has(k)) {
              seen.add(k);
              dedup.push(x);
            }
          }
          cands = dedup.slice(0, 16);
        }
      }
      return cands;
    };
    const measure = (el, id, note) => {
      const cs = getComputedStyle(el);
      const fg0 = parse(cs.color) || { r: 0, g: 0, b: 0, a: 1 };
      const elOpacity = parseFloat(cs.opacity || "1");
      const fgAlpha = (fg0.a === undefined ? 1 : fg0.a) * (Number.isFinite(elOpacity) ? elOpacity : 1);
      const candidates = bgOf(el);
      // Worst case across every possible backdrop (gradient stops, layered translucent backgrounds).
      let worst = null;
      for (const cand of candidates) {
        // Text opacity (element opacity × color alpha) blends the glyph color into its backdrop.
        const fgOn = fgAlpha < 1 ? over({ ...fg0, a: fgAlpha }, cand.color) : fg0;
        const r = ratio(fgOn, cand.color);
        if (!worst || r < worst.r) worst = { r, cand, fgOn };
      }
      const bg = worst.cand;
      const r = worst.r;
      const fontSize = parseFloat(cs.fontSize) || 16;
      const fontWeight = parseInt(cs.fontWeight, 10) || 400;
      const large = fontSize >= 24 || (fontWeight >= 700 && fontSize >= 18.66);
      const threshold = large ? 3 : 4.5;
      return {
        id,
        note,
        text: (el.innerText || "").replace(/\s+/g, " ").trim().slice(0, 64),
        tag: el.tagName.toLowerCase(),
        fontSize,
        fontWeight,
        largeText: large,
        fg: cs.color,
        opacity: Number.isFinite(elOpacity) ? elOpacity : 1,
        fgEffective: `rgb(${Math.round(worst.fgOn.r)}, ${Math.round(worst.fgOn.g)}, ${Math.round(worst.fgOn.b)})`,
        bg: `rgb(${Math.round(bg.color.r)}, ${Math.round(bg.color.g)}, ${Math.round(bg.color.b)})`,
        bgSource: bg.source,
        hasBgImage: bg.hasImage,
        bgCandidates: candidates.length,
        ratio: Math.round(r * 100) / 100,
        threshold,
        meetsAA: r >= threshold - 0.05,
      };
    };
    const out = [];
    const selectors = [
      ["status-heading", '[data-testid="status-heading"]'],
      ["advice-text", '[data-testid="advice-text"]'],
      ["total-sun", '[data-testid="total-sun"]'],
      ["add-spot-button", '[data-testid="add-spot"]'],
      ["today-button", '[data-testid="today-button"]'],
      ["date-input", '[data-testid="date-input"]'],
    ];
    for (const [id, sel] of selectors) {
      const el = document.querySelector(sel);
      if (!el || !shown(el)) {
        out.push({ id, note: sel, missing: true });
        continue;
      }
      out.push(measure(el, id, sel));
    }
    const tagEl = [...document.querySelectorAll("header *, [data-testid=header] *")]
      .filter((el) => shown(el) && (el.innerText || "").replace(/\s+/g, " ").trim() === "When winter sun finds your spot")
      .sort((a, b) => (a.innerText || "").length - (b.innerText || "").length)[0];
    if (tagEl) out.push(measure(tagEl, "muted-tagline", "header tagline (muted text)"));
    // chips: small rounded elements with their own background inside key regions
    const chipCandidates = [...document.querySelectorAll('[data-testid="status-band"] *, [data-testid="spot-card"] *, [data-testid="compare-section"] *, [data-testid="header"] *')].filter((el) => {
      if (!shown(el)) return false;
      const t = (el.innerText || "").trim();
      if (!t || t.length > 48) return false;
      const cs = getComputedStyle(el);
      const bg = parse(cs.backgroundColor);
      const rad = parseFloat(cs.borderRadius) || 0;
      return bg && bg.a > 0 && rad >= 6 && el.children.length <= 2;
    });
    const seen = new Set();
    let n = 0;
    for (const el of chipCandidates) {
      const key = (el.getAttribute("data-testid") || el.tagName) + "|" + (el.innerText || "").trim().slice(0, 24);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(measure(el, `chip-${n + 1}`, "rounded chip/badge"));
      n += 1;
      if (n >= 6) break;
    }
    return out;
  });
}

async function selectDisplay(locator) {
  await locator.first().waitFor({ state: "visible", timeout: 9000 });
  return locator.first().evaluate((el) => {
    const tag = el.tagName.toLowerCase();
    const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
    if (tag === "select") {
      const o = el.selectedOptions && el.selectedOptions[0];
      return { tag, value: el.value, text: clean(o ? o.textContent : ""), options: [...el.options].map((x) => ({ value: x.value, text: clean(x.textContent), label: x.label })) };
    }
    return { tag, value: el.getAttribute("value"), text: clean(el.innerText), options: [] };
  });
}
/** Measure a compare bar's fill vs its track (heuristic: bar is the fill inside a parent track, or a track with a child fill, or exposes aria-valuenow). */
async function measureBar(locator) {
  return locator.first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    const parent = el.parentElement;
    const pr = parent ? parent.getBoundingClientRect() : null;
    const pcs = parent ? getComputedStyle(parent) : null;
    const cs = getComputedStyle(el);
    const kids = [...el.children].map((k) => k.getBoundingClientRect()).filter((k) => k.width > 0 && k.height > 0);
    let mode = "unknown";
    let fillWidth = r.width;
    let trackWidth = pr ? pr.width : null;
    let fraction = null;
    if (parent && pr && pr.width > 0) {
      if (r.width >= pr.width - 1) {
        if (kids.length) {
          mode = "track-with-child";
          fillWidth = kids[0].width;
          trackWidth = r.width;
        } else {
          mode = "full-parent";
          fraction = 1;
        }
      } else mode = "fill-in-parent";
    }
    if (fraction === null && trackWidth && trackWidth > 0) fraction = Math.min(1, Math.max(0, fillWidth / trackWidth));
    const now = el.getAttribute("aria-valuenow");
    const max = el.getAttribute("aria-valuemax");
    if (now !== null && max !== null && Number(max) > 0) {
      fraction = Math.min(1, Math.max(0, Number(now) / Number(max)));
      mode = "aria-valuenow";
    }
    return {
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute("role") || null,
      width: Math.round(r.width * 10) / 10,
      height: Math.round(r.height * 10) / 10,
      parentWidth: pr ? Math.round(pr.width * 10) / 10 : null,
      parentTag: parent ? parent.tagName.toLowerCase() : null,
      parentDisplay: pcs ? pcs.display : null,
      childCount: kids.length,
      mode,
      fillWidth: Math.round(fillWidth * 10) / 10,
      trackWidth: trackWidth ? Math.round(trackWidth * 10) / 10 : null,
      fraction: fraction === null ? null : Math.round(fraction * 1000) / 1000,
      inlineWidth: el.style.width || null,
      ariaValueNow: now,
      ariaValueMax: max,
      background: cs.backgroundColor,
    };
  });
}
async function waitBarStable(locator, timeout = 4000) {
  const t0 = Date.now();
  let prev = null;
  let since = null;
  let last = null;
  while (Date.now() - t0 < timeout) {
    last = await measureBar(locator);
    const key = JSON.stringify([last.mode, last.width, last.fillWidth, last.trackWidth, last.fraction]);
    if (key === prev) {
      if (since === null) since = Date.now();
      if (Date.now() - since >= 320) return last;
    } else {
      prev = key;
      since = Date.now();
    }
    await sleep(90);
  }
  return last;
}
async function readCompareCard(card) {
  const out = { fields: {} };
  for (const id of ["compare-status", "compare-total", "compare-longest", "compare-windows"]) {
    const l = card.locator(`[data-testid="${id}"]`).first();
    const exists = (await l.count()) > 0;
    out.fields[id] = { exists, visible: exists ? await isVisibleQuick(l) : false, text: exists ? norm(await l.innerText().catch(() => "")) : "" };
  }
  const barLoc = card.locator('[data-testid="compare-bar"]').first();
  const barExists = (await barLoc.count()) > 0;
  let bar = null;
  if (barExists && (await isVisibleQuick(barLoc))) {
    try {
      bar = await waitBarStable(barLoc);
      bar.exists = true;
      bar.visible = true;
    } catch (err) {
      bar = { exists: true, visible: true, error: String((err && err.message) || err) };
    }
  } else bar = { exists: barExists, visible: false };
  out.bar = bar;
  out.fullText = norm(await card.innerText().catch(() => ""));
  return out;
}

// ---------------------------------------------------------------------------
// Pre-flight hygiene, cleanup, runtime-error finalization, evidence output
// ---------------------------------------------------------------------------
async function preflight() {
  const out = { at: new Date().toISOString(), removedStaleNorthTest: [], resetDemoSpots: [], demoPresent: {}, spotCountBefore: null, error: null };
  try {
    const list = await nodeApi("GET", "/api/spots");
    if (list.status !== 200 || !list.json || !Array.isArray(list.json.spots)) throw new Error(`GET /api/spots returned HTTP ${list.status}: ${truncate(list.text, 200)}`);
    let spots = list.json.spots;
    out.spotCountBefore = spots.length;
    for (const s of spots.filter((x) => x && x.name === NORTH_NAME)) {
      const del = await nodeApi("DELETE", `/api/spots/${encodeURIComponent(s.spotId)}`);
      out.removedStaleNorthTest.push({ spotId: s.spotId, status: del.status, ok: del.status === 200 || del.status === 404 });
    }
    for (const demo of [DEMO.east, DEMO.west]) {
      const s = spots.find((x) => x && x.name === demo.name);
      out.demoPresent[demo.name] = !!s;
      if (!s) continue;
      const fields = ["latitude", "longitude", "timezone", "facingAzimuthDeg", "obstructionDistanceM", "obstructionHeightM"];
      const drift = fields.filter((f) => s[f] !== demo[f]);
      if (drift.length) {
        const body = { ...spotInputOf(s), ...Object.fromEntries(fields.map((f) => [f, demo[f]])) };
        const put = await nodeApi("PUT", `/api/spots/${encodeURIComponent(s.spotId)}`, body);
        out.resetDemoSpots.push({ name: demo.name, spotId: s.spotId, drift, status: put.status, ok: put.status === 200 });
        if (put.status !== 200) throw new Error(`Could not reset drifted demo spot "${demo.name}" to frozen values: HTTP ${put.status}`);
      }
    }
    if (out.removedStaleNorthTest.length) advisory("precondition", `Removed ${out.removedStaleNorthTest.length} stale "${NORTH_NAME}" spot(s) from a previous QA run.`);
    if (out.resetDemoSpots.length) advisory("precondition", `Reset drifted demo geometry to frozen PLAN values: ${out.resetDemoSpots.map((r) => `${r.name} (${r.drift.join(", ")})`).join("; ")}.`);
  } catch (err) {
    out.error = err && err.message ? err.message : String(err);
    log(`! preflight failed: ${out.error}`);
  }
  evidence.preconditions = out;
  return out;
}

async function cleanup() {
  const out = { at: new Date().toISOString(), deletedNorth: [], restoredEast: null, finalSpots: null, errors: [], notes: [] };
  try {
    const list = await nodeApi("GET", "/api/spots");
    if (list.status !== 200 || !list.json || !Array.isArray(list.json.spots)) throw new Error(`GET /api/spots returned HTTP ${list.status}`);
    const spots = list.json.spots;
    for (const s of spots.filter((x) => x && x.name === NORTH_NAME)) {
      const del = await nodeApi("DELETE", `/api/spots/${encodeURIComponent(s.spotId)}`);
      out.deletedNorth.push({ spotId: s.spotId, status: del.status, ok: del.status === 200 || del.status === 404 });
    }
    if (out.deletedNorth.some((d) => !d.ok)) throw new Error(`Failed to delete leftover "${NORTH_NAME}" spot(s): ${JSON.stringify(out.deletedNorth)}`);
    if (state.eastTouched && state.eastBeforeEdit) {
      const base = spotInputOf(state.eastBeforeEdit);
      const id = state.eastBeforeEdit.spotId;
      const cur = await nodeApi("GET", `/api/spots/${encodeURIComponent(id)}`);
      if (cur.status !== 200 || !cur.json || !cur.json.spot) throw new Error(`GET East spot before restore returned HTTP ${cur.status}`);
      const differs = Object.keys(base).some((k) => JSON.stringify(cur.json.spot[k]) !== JSON.stringify(base[k]));
      if (differs) {
        const put = await nodeApi("PUT", `/api/spots/${encodeURIComponent(id)}`, base);
        out.restoredEast = { spotId: id, status: put.status, ok: put.status === 200, restoredFields: base };
        if (put.status !== 200) throw new Error(`Failed to restore "${base.name}" to its pre-QA values: HTTP ${put.status}`);
      } else {
        out.restoredEast = { spotId: id, alreadyBaseline: true };
      }
    }
    const final = await nodeApi("GET", "/api/spots");
    if (final.status === 200 && final.json && Array.isArray(final.json.spots)) {
      out.finalSpots = final.json.spots.map((s) => ({ spotId: s.spotId, name: s.name, facingAzimuthDeg: s.facingAzimuthDeg, obstructionDistanceM: s.obstructionDistanceM, obstructionHeightM: s.obstructionHeightM }));
      const names = out.finalSpots.map((s) => s.name);
      out.notes.push(`final spot names: ${names.join(", ") || "(none)"}`);
    } else out.notes.push(`final GET /api/spots status ${final.status}`);
  } catch (err) {
    out.errors.push(err && err.message ? err.message : String(err));
  }
  evidence.cleanup = out;
  check("cleanup: live table left with no QA spot edits (North test removed, East restored)", out.errors.length === 0, out.errors.length ? out.errors.join("; ") : { deletedNorth: out.deletedNorth.length, restoredEast: out.restoredEast, final: out.finalSpots });
  return out;
}

function finalizeRuntimeErrors() {
  const hardConsole = [];
  const softConsole = [];
  for (const e of evidence.errors.consoleErrors) {
    if (/net::ERR_ABORTED/i.test(e.text || "")) softConsole.push(e);
    else hardConsole.push(e);
  }
  const hardReqFailures = evidence.errors.requestFailures.filter((e) => !e.aborted);
  const softReqFailures = evidence.errors.requestFailures.filter((e) => e.aborted);
  check("runtime: no console errors", hardConsole.length === 0, hardConsole.length ? hardConsole.slice(0, 6) : "0 console errors");
  check("runtime: no uncaught page errors", evidence.errors.pageErrors.length === 0, evidence.errors.pageErrors.length ? evidence.errors.pageErrors.slice(0, 6) : "0 page errors");
  check("runtime: no failed network requests", hardReqFailures.length === 0, hardReqFailures.length ? hardReqFailures.slice(0, 6) : "0 failed requests");
  check("runtime: no HTTP 4xx/5xx responses (incl. favicon)", evidence.errors.httpErrors.length === 0, evidence.errors.httpErrors.length ? evidence.errors.httpErrors.slice(0, 8) : "0 error responses");
  for (const e of softReqFailures) advisory("request aborted (net::ERR_ABORTED)", `${e.method} ${e.url} (${e.resourceType}) on ${e.page} — reported, treated as advisory (typically a superseded fetch or navigation abort).`);
  for (const e of softConsole) advisory("console error net::ERR_ABORTED", `${e.text} (${e.page}) — reported, treated as advisory.`);
}

function renderEvidenceMd() {
  const lines = [];
  lines.push("# Dhoop — live browser QA evidence");
  lines.push("");
  lines.push(`- **Result:** ${evidence.result === "pass" ? "PASS" : "FAIL"}`);
  lines.push(`- **Base URL:** ${evidence.meta.baseUrl}`);
  lines.push(`- **Started / finished (UTC):** ${evidence.meta.startedAt} → ${evidence.meta.finishedAt}`);
  lines.push(`- **Browser:** ${evidence.meta.browser || "n/a"} · playwright-core ${evidence.meta.playwrightCore || "n/a"} · Node ${evidence.meta.node}`);
  lines.push(`- **Checks:** ${checks.filter((c) => c.ok).length}/${checks.length} passed · **Advisories:** ${advisories.length} · **Failed assertions / phase errors:** ${evidence.failureCount}`);
  lines.push("");
  lines.push("## Phases");
  lines.push("");
  lines.push("| Phase | Status | Duration (ms) | Error |");
  lines.push("|---|---|---|---|");
  for (const p of evidence.phases) lines.push(`| ${p.name} | ${p.status} | ${p.durationMs ?? ""} | ${p.error ? truncate(String(p.error).replace(/\|/g, "\\|"), 300) : ""} |`);
  lines.push("");
  lines.push("## Value summary");
  lines.push("");
  lines.push("```json");
  lines.push(JSON.stringify(evidence.summary, null, 2));
  lines.push("```");
  lines.push("");
  lines.push("## Screenshots");
  lines.push("");
  lines.push("| File | Width | Height | Bytes |");
  lines.push("|---|---|---|---|");
  for (const s of evidence.screenshots) lines.push(`| [${s.file}](../${s.file.split("/").slice(-1)[0]}) | ${s.width ?? "?"} | ${s.height ?? "?"} | ${s.bytes ?? "?"} |`);
  lines.push("");
  lines.push("## Failed checks");
  lines.push("");
  const failed = checks.filter((c) => !c.ok);
  if (!failed.length) lines.push("None.");
  for (const f of failed) {
    lines.push(`- **${f.name}** — ${typeof f.detail === "string" ? f.detail : "```json\n" + JSON.stringify(f.detail, null, 2) + "\n```"}`);
  }
  lines.push("");
  lines.push("## Phase errors");
  lines.push("");
  if (!evidence.phaseErrors.length) lines.push("None.");
  for (const e of evidence.phaseErrors) lines.push(`- **${e.phase}:** ${e.error}`);
  lines.push("");
  lines.push("## Advisories / manual review notes");
  lines.push("");
  if (!advisories.length) lines.push("None.");
  for (const a of advisories) lines.push(`- **${a.name}** — ${typeof a.detail === "string" ? a.detail : "```json\n" + JSON.stringify(a.detail, null, 2) + "\n```"}`);
  lines.push("");
  lines.push("## Recorded values (JSON)");
  lines.push("");
  lines.push("```json");
  lines.push(JSON.stringify(evidence.values, null, 2));
  lines.push("```");
  lines.push("");
  lines.push("## Server snapshots via API (JSON)");
  lines.push("");
  lines.push("```json");
  lines.push(JSON.stringify(evidence.api, null, 2));
  lines.push("```");
  lines.push("");
  lines.push("## Accessibility checks (JSON)");
  lines.push("");
  lines.push("```json");
  lines.push(JSON.stringify(evidence.a11y, null, 2));
  lines.push("```");
  lines.push("");
  lines.push("## Runtime error log (JSON)");
  lines.push("");
  lines.push("```json");
  lines.push(JSON.stringify(evidence.errors, null, 2));
  lines.push("```");
  lines.push("");
  lines.push("## Preconditions & cleanup (JSON)");
  lines.push("");
  lines.push("```json");
  lines.push(JSON.stringify({ preconditions: evidence.preconditions, cleanup: evidence.cleanup, viewportMetrics: evidence.viewportMetrics }, null, 2));
  lines.push("```");
  lines.push("");
  return lines.join("\n");
}

function buildSummary() {
  const v = evidence.values;
  const pickUi = (u) => (u ? { status: u.status, advice: u.advice, totalText: u.totalText, totalMinutes: u.totalMinutes, longestText: u.longestText, longestMinutes: u.longestMinutes, windowsText: u.windowsText, windowsRows: u.windowsRows, dateValue: u.dateValue } : null);
  const pickCalc = (c) => (c ? { totalSunMinutes: c.totalSunMinutes, longestWindow: c.longestWindow, intervals: c.intervals, solarNoonLocal: localTime(c.solarNoon), sunriseLocal: localTime(c.sunrise), sunsetLocal: localTime(c.sunset), obstructionElevationDeg: c.obstructionElevationDeg, skyPathMaxAltitudeDeg: c.skyPathMaxAltitudeDeg, skyPathAltitudeAtSolarNoonDeg: c.skyPathAltitudeAtSolarNoonDeg } : null);
  return {
    result: evidence.result,
    checks: { total: checks.length, passed: checks.filter((c) => c.ok).length, failed: checks.filter((c) => !c.ok).length, advisories: advisories.length },
    eastWinter: { ui: pickUi(v.winterEastUi), server: pickCalc(v.winterEastServer) },
    westWinter: { ui: pickUi(v.winterWestUi), server: pickCalc(v.winterWestServer) },
    eastSummer: { ui: pickUi(v.summerEastUi), server: pickCalc(v.summerEastServer) },
    westSummer: { ui: pickUi(v.summerWestUi), server: pickCalc(v.summerWestServer) },
    northTest: v.northTest ? { spotId: v.northTest.spotId, ui: pickUi(v.northTest.ui), previewText: v.northTest.previewFinal, savedSpot: v.northTest.savedSpot, server: pickCalc(v.northTest.server) } : null,
    eastEdit: v.eastEdit ? { baselineMinutes: v.eastEdit.baseline ? v.eastEdit.baseline.totalMinutes : null, previewBefore: v.eastEdit.previewBefore, previewAfter: v.eastEdit.previewAfter, postEdit: pickUi(v.eastEdit.postEdit), postReload: pickUi(v.eastEdit.postReload), restored: pickUi(v.eastEdit.restored), editedSpot: v.eastEdit.editedSpot } : null,
    compare: v.compare || null,
    screenshots: evidence.screenshots.map((s) => ({ file: s.file, width: s.width, height: s.height, bytes: s.bytes })),
    cleanup: evidence.cleanup,
  };
}

function flushEvidence() {
  evidence.meta.finishedAt = new Date().toISOString();
  evidence.checks = checks;
  evidence.advisories = advisories;
  const failedChecks = checks.filter((c) => !c.ok).map((c) => ({ type: "check", name: c.name, detail: c.detail }));
  const failures = [...failedChecks, ...evidence.phaseErrors.map((e) => ({ type: "phase-error", ...e }))];
  evidence.failures = failures;
  evidence.failureCount = failures.length;
  evidence.checkCount = checks.length;
  evidence.result = failures.length ? "fail" : "pass";
  evidence.summary = buildSummary();
  for (const dir of [ARTIFACTS_DIR, QA_SHOTS_DIR]) fs.mkdirSync(dir, { recursive: true });
  const json = JSON.stringify(evidence, null, 2);
  fs.writeFileSync(RESULTS_JSON, json);
  fs.writeFileSync(EVIDENCE_JSON, json);
  fs.writeFileSync(EVIDENCE_MD, renderEvidenceMd());
}

function printSummary() {
  const passed = checks.filter((c) => c.ok).length;
  const failedChecks = checks.filter((c) => !c.ok);
  log("");
  log("================ DHOOP LIVE QA — SUMMARY ================");
  log(`Result: ${evidence.result === "pass" ? "PASS" : "FAIL"}`);
  log(`Base URL: ${BASE_URL}`);
  log(`Checks: ${passed}/${checks.length} passed, ${checks.length - passed} failed; advisories: ${advisories.length}`);
  log("Phases:");
  for (const p of evidence.phases) log(`  - ${p.name}: ${p.status}${p.error ? ` — ${truncate(p.error, 240)}` : ""}`);
  if (evidence.phaseErrors.length) {
    log("Phase errors:");
    for (const e of evidence.phaseErrors) log(`  - [${e.phase}] ${e.error}`);
  }
  if (failedChecks.length) {
    log("Failed checks:");
    for (const c of failedChecks) log(`  - ${c.name}${c.detail ? ` — ${brief(c.detail, 320)}` : ""}`);
  }
  const s = evidence.summary || {};
  const line = (label, obj) => {
    if (!obj) return;
    const ui = obj.ui || {};
    const sv = obj.server || {};
    log(`  ${label}: total ${JSON.stringify(ui.totalText)} (${ui.totalMinutes} min; API ${sv.totalSunMinutes} min), longest ${JSON.stringify(ui.longestText)}, windows "${truncate(ui.windowsText || "", 160)}", API intervals ${sv.intervals ? sv.intervals.length : "?"} (${(sv.intervals || []).map((i) => `${localTime(i.start)}–${localTime(i.end)}`).join(", ")}), noon alt ≈ ${sv.skyPathAltitudeAtSolarNoonDeg ? Number(sv.skyPathAltitudeAtSolarNoonDeg.altitudeDeg).toFixed(2) : "?"}°, status ${JSON.stringify(ui.status)}`);
  };
  log("Recorded values:");
  line("East balcony 2026-12-20", s.eastWinter);
  line("West balcony 2026-12-20", s.westWinter);
  line("East balcony 2027-06-21", s.eastSummer);
  line("West balcony 2027-06-21", s.westSummer);
  if (s.northTest) {
    const n = s.northTest;
    log(`  North test: total ${JSON.stringify(n.ui && n.ui.totalText)}, advice ${JSON.stringify(n.ui && n.ui.advice)}, preview ${JSON.stringify(truncate(n.previewText || "", 140))}, saved ${JSON.stringify(n.savedSpot)}`);
  }
  if (s.eastEdit) {
    const e = s.eastEdit;
    log(`  East edit: baseline ${e.baselineMinutes} min → post-save ${e.postEdit && e.postEdit.totalText} → post-reload ${e.postReload && e.postReload.totalText} → restored ${e.restored && e.restored.totalText}; preview changed: ${JSON.stringify(truncate(e.previewBefore || "", 70))} → ${JSON.stringify(truncate(e.previewAfter || "", 70))}`);
  }
  if (s.compare) log(`  Compare: A=${JSON.stringify(s.compare.a && s.compare.a.label)} B=${JSON.stringify(s.compare.b && s.compare.b.label)}; bars A=${JSON.stringify(s.compare.a && s.compare.a.bar && s.compare.a.bar.fraction)} B=${JSON.stringify(s.compare.b && s.compare.b.bar && s.compare.b.bar.fraction)}; A/B totals ${s.compare.a && s.compare.a.fields && s.compare.a.fields["compare-total"].text} / ${s.compare.b && s.compare.b.fields && s.compare.b.fields["compare-total"].text}`);
  log("Screenshots:");
  for (const sh of evidence.screenshots) log(`  - ${sh.file} (${sh.width}×${sh.height}, ${sh.bytes} bytes)`);
  log(`Evidence: ${path.relative(ROOT, RESULTS_JSON)}, ${path.relative(ROOT, EVIDENCE_JSON)}, ${path.relative(ROOT, EVIDENCE_MD)}`);
  log("=========================================================");
}

// ---------------------------------------------------------------------------
// Phase helpers & phases: desktop baseline, compare, date recalculation, mobile
// ---------------------------------------------------------------------------
function pickChrome() {
  for (const c of CHROME_CANDIDATES) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {
      /* ignore */
    }
  }
  return null;
}
function parseDurMax(value) {
  return String(value || "")
    .split(",")
    .reduce((max, raw) => {
      const x = raw.trim();
      const v = parseFloat(x);
      const sec = x.endsWith("ms") ? v / 1000 : v;
      return Math.max(max, Number.isFinite(sec) ? sec : 0);
    }, 0);
}
/** Read the main Today UI. `longestTimeout` is short when the spot may have no windows (longest-window could be hidden). */
async function readUi(page, { longestTimeout = 9000 } = {}) {
  const status = await visibleText(page.locator('[data-testid="status-heading"]').first(), 9000);
  const advice = await visibleText(page.locator('[data-testid="advice-text"]').first(), 9000);
  const totalText = await visibleText(page.locator('[data-testid="total-sun"]').first(), 9000);
  const longestText = await visibleText(page.locator('[data-testid="longest-window"]').first(), longestTimeout).catch(() => "");
  const windowsText = await waitForStableText(page.locator('[data-testid="sun-windows"]').first());
  const windowsRows = await countRows(page, "sun-windows");
  const dateValue = await page.locator('[data-testid="date-input"]').first().inputValue().catch(() => null);
  return {
    status,
    advice,
    totalText,
    totalMinutes: parseDurationMinutes(totalText),
    longestText,
    longestMinutes: parseDurationMinutes(longestText),
    windowsText,
    windowsRows,
    dateValue,
  };
}
/** Observe (for evidence only) whether Save is disabled / preview is busy right after a field edit. */
async function observePreviewPending(page, ms = 1200) {
  const save = await editorEl(page, "editor-save");
  const preview = await editorEl(page, "editor-preview");
  const t0 = Date.now();
  let signal = null;
  while (Date.now() - t0 < ms) {
    const disabled = await save.isDisabled().catch(() => false);
    const busy = await preview.getAttribute("aria-busy").catch(() => null);
    const text = norm(await preview.innerText().catch(() => ""));
    if (disabled) signal = "save-disabled";
    else if (busy === "true") signal = "preview-aria-busy";
    else if (PENDING_RE.test(text)) signal = "preview-pending-text";
    else if (signal) break;
    await sleep(25);
  }
  return { observed: !!signal, signal };
}
async function scrollTop(page) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page);
  await sleep(160);
}

async function phaseDesktopInitial() {
  desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "en-US", timezoneId: "Asia/Kolkata" });
  desktopPage = await desktopContext.newPage();
  attachTrackers(desktopPage, "desktop-1440");
  const page = desktopPage;
  let res = null;
  try {
    res = await page.goto(BASE_URL + "/", { waitUntil: "domcontentloaded", timeout: 45000 });
    evidence.meta.initialDocumentStatus = res ? res.status() : null;
    check("load: document responds 200", !!res && res.status() === 200, `HTTP ${res ? res.status() : "no response"}`);
    await waitForSpots(page, 30000);
  } catch (err) {
    await failureShot(page, "desktop-initial");
    throw err;
  }
  check("load: app-shell visible", await waitUntil(() => isVisibleQuick(page.locator('[data-testid="app-shell"]')), { timeout: 3000 }));
  const headerText = norm(await page.locator('[data-testid="header"]').first().innerText().catch(() => ""));
  check("load: header visible with wordmark", (await isVisibleQuick(page.locator('[data-testid="header"]'))) && /dhoop/i.test(headerText), truncate(headerText, 110));
  if (!/dhoop\./.test(headerText)) advisory("wordmark-period", "Header text does not contain a literal 'dhoop.' (the dot may be CSS/styled separately).");
  const bodyText = norm(await page.locator("body").innerText().catch(() => ""));
  check("copy: tagline 'When winter sun finds your spot' present", bodyText.includes(TAGLINE), truncate(bodyText.slice(0, 160), 160));
  check("copy: badge 'Clear-sky estimate' present", bodyText.includes(BADGE));
  const east = spotCard(page, EAST_NAME);
  const west = spotCard(page, WEST_NAME);
  check("seed: 'East balcony' card visible", await isVisibleQuick(east), truncate(norm(await east.innerText().catch(() => "")), 130));
  check("seed: 'West balcony' card visible", await isVisibleQuick(west), truncate(norm(await west.innerText().catch(() => "")), 130));
  check("seed: 'East balcony' selected by default", await isCardSelected(east), `data-selected=${await east.getAttribute("data-selected").catch(() => null)}`);
  check("seed: 'West balcony' not selected by default", !(await isCardSelected(west)), `data-selected=${await west.getAttribute("data-selected").catch(() => null)}`);
  const selectedCount = await page.locator('[data-testid="spot-card"][data-selected="true"]').count();
  check("seed: exactly one spot card is marked selected", selectedCount === 1, `count=${selectedCount}`);

  const firstLoad = {};
  for (const id of ["status-band", "status-heading", "advice-text", "total-sun", "longest-window", "sun-windows", "sky-chart", "day-timeline"]) {
    firstLoad[id] = await waitUntil(() => isVisibleQuick(page.locator(`[data-testid="${id}"]`)), { timeout: 6000 });
  }
  evidence.values.initialFirstLoadVisible = firstLoad;
  check("first load: status band, heading, advice, total-sun visible", firstLoad["status-band"] && firstLoad["status-heading"] && firstLoad["advice-text"] && firstLoad["total-sun"], firstLoad);
  check("first load: sky chart and timeline visible", firstLoad["sky-chart"] && firstLoad["day-timeline"], { skyChart: firstLoad["sky-chart"], timeline: firstLoad["day-timeline"] });
  check("first load: sun-windows and longest-window visible", firstLoad["sun-windows"] && firstLoad["longest-window"], { sunWindows: firstLoad["sun-windows"], longestWindow: firstLoad["longest-window"] });
  await settle(page);
  check("first load: loading indicator hidden once data has arrived", !(await isVisibleQuick(page.locator('[data-testid="loading"]'))));

  const initialDate = await page.locator('[data-testid="date-input"]').first().inputValue().catch(() => "");
  const today = todayIST();
  evidence.values.initialLoad = { initialDate, todayIST: today, isToday: initialDate === today, firstLoad };
  evidence.meta.todayISTAtInitialLoad = today;
  check("first load: date input holds a YYYY-MM-DD value", /^\d{4}-\d{2}-\d{2}$/.test(initialDate), initialDate);
  if (initialDate === today) {
    const heading = await visibleText(page.locator('[data-testid="status-heading"]').first());
    const markerVisible = await waitUntil(() => isVisibleQuick(page.locator('[data-testid="current-marker"]')), { timeout: 4000 });
    evidence.values.initialTodayStatus = { heading, markerVisible };
    check("copy: today's status heading is one of the frozen strings", STATUS_HEADINGS.includes(heading), heading);
    check("today: current-marker visible on first load when viewing today", markerVisible);
  } else {
    advisory("initial-date", `First-load date is ${initialDate}; today in Asia/Kolkata is ${today}. Expected if the app restores a last-used date; frozen copy checks for today's heading are skipped.`);
  }

  const metrics = await page.evaluate(() => {
    const rect = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      const visibleH = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
      return {
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        left: Math.round(r.left),
        right: Math.round(r.right),
        width: Math.round(r.width),
        height: Math.round(r.height),
        visibleFraction: r.height > 0 ? Math.round((visibleH / r.height) * 100) / 100 : 0,
        vw: window.innerWidth,
        vh,
      };
    };
    return {
      scrollY: Math.round(window.scrollY),
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      bodyScrollWidth: document.body.scrollWidth,
      statusHeading: rect('[data-testid="status-heading"]'),
      statusBand: rect('[data-testid="status-band"]'),
      skyChart: rect('[data-testid="sky-chart"]'),
      timeline: rect('[data-testid="day-timeline"]'),
      advice: rect('[data-testid="advice-text"]'),
    };
  });
  evidence.viewportMetrics.desktop1440 = metrics;
  check("desktop 1440: no horizontal overflow (scrollWidth <= innerWidth + 1)", metrics.scrollWidth <= metrics.innerWidth + 1, `scrollWidth=${metrics.scrollWidth} innerWidth=${metrics.innerWidth} bodyScrollWidth=${metrics.bodyScrollWidth}`);
  check("desktop 1440: status heading fully above the fold at 1440×900", !!metrics.statusHeading && metrics.statusHeading.top >= -1 && metrics.statusHeading.bottom <= metrics.statusHeading.vh + 1, metrics.statusHeading);
  check("desktop 1440: status band ≥90% visible above the fold", !!metrics.statusBand && metrics.statusBand.top >= -1 && metrics.statusBand.visibleFraction >= 0.9, metrics.statusBand);
  check("desktop 1440: sky chart is above the fold (≥85% visible in first 900px)", !!metrics.skyChart && metrics.skyChart.top < metrics.skyChart.vh && metrics.skyChart.visibleFraction >= 0.85, metrics.skyChart);
  check("desktop 1440: timeline starts above the fold", !!metrics.timeline && metrics.timeline.top >= -1 && metrics.timeline.top < metrics.timeline.vh, metrics.timeline);
  const clipped0 = await findClippedText(page);
  evidence.viewportMetrics.desktop1440.clippedText = clipped0;
  check("desktop 1440: no clipped text labels", clipped0.length === 0, clipped0.slice(0, 6));
}

async function phaseDesktopWinterCompare() {
  const page = desktopPage;
  await dismissOverlays(page);
  let dr;
  try {
    dr = await setDate(page, TARGET_DATE);
  } catch (err) {
    await failureShot(page, "winter-date");
    throw err;
  }
  evidence.values.dateSetWinter = dr;
  check("date: input accepts 2026-12-20", (await page.locator('[data-testid="date-input"]').first().inputValue()) === TARGET_DATE);
  if (dr.changed && dr.status !== null) check("date: winter recalculation request returned 200", dr.status === 200, `HTTP ${dr.status}`);
  else if (!dr.changed) {
    // When the run happens on 20 Dec 2026 IST, the target date is already today's default: no date change is needed.
    check("date: 2026-12-20 is already the default today date (no recalculation request needed)", dr.value === TARGET_DATE && (await page.locator('[data-testid="date-input"]').first().inputValue()) === TARGET_DATE, "date input already showed 2026-12-20 — today in Asia/Kolkata at run time");
  }
  if (!(await isCardSelected(spotCard(page, EAST_NAME)))) await selectSpot(page, EAST_NAME);
  check("winter: East balcony is selected", await isCardSelected(spotCard(page, EAST_NAME)));
  await settle(page);

  const list = await pageApi(page, "/api/spots");
  check("api: GET /api/spots returns {spots: [...]}", list.status === 200 && !!list.body && Array.isArray(list.body.spots), `HTTP ${list.status}, count=${list.body && list.body.spots ? list.body.spots.length : "?"}`);
  assertOrThrow(list.status === 200 && list.body && Array.isArray(list.body.spots), `GET /api/spots failed: HTTP ${list.status}`);
  evidence.api.spotsBefore = list.body.spots.map((s) => ({
    spotId: s.spotId,
    name: s.name,
    cityLabel: s.cityLabel,
    latitude: s.latitude,
    longitude: s.longitude,
    timezone: s.timezone,
    facingAzimuthDeg: s.facingAzimuthDeg,
    obstructionDistanceM: s.obstructionDistanceM,
    obstructionHeightM: s.obstructionHeightM,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  }));
  const eastSpot = list.body.spots.find((s) => s.name === EAST_NAME);
  const westSpot = list.body.spots.find((s) => s.name === WEST_NAME);
  check("seed: API lists both seeded demo spots", !!eastSpot && !!westSpot, { names: list.body.spots.map((s) => s.name) });
  assertOrThrow(eastSpot && westSpot, "Seeded East/West balcony spots missing from GET /api/spots (run scripts/seed.mjs)");
  state.eastBeforeEdit = deepCopy(eastSpot);
  state.eastId = eastSpot.spotId;
  state.westId = westSpot.spotId;

  // ---- East balcony, winter solstice ----
  const eastUi = await readUi(page, { longestTimeout: 9000 });
  const eastCalc = await fetchSunSnapshot(page, eastSpot.spotId, TARGET_DATE);
  const eastChartSig = await domSignature(page, "sky-chart");
  const eastTimelineSig = await domSignature(page, "day-timeline");
  evidence.values.winterEastUi = eastUi;
  evidence.values.winterEastServer = summarizeCalc(eastCalc);
  evidence.api.eastWinter = { spotId: eastSpot.spotId, ...summarizeCalc(eastCalc) };
  evidence.values.eastChartSig = eastChartSig;
  evidence.values.eastTimelineSig = eastTimelineSig;
  log(`  · East UI: total "${eastUi.totalText}", longest "${eastUi.longestText}", windows "${truncate(eastUi.windowsText, 160)}" (${eastUi.windowsRows.count} row(s), ${eastUi.windowsRows.mode}); advice "${truncate(eastUi.advice, 160)}"`);

  // The UI renders whole minutes (formatDuration rounds to the nearest minute), while the API may return fractional minutes.
  check("winter East: total-sun minutes parsed from UI equal API totalSunMinutes as displayed (formatDuration rounding)", eastUi.totalMinutes !== null && eastUi.totalMinutes === displayMinutes(eastCalc.totalSunMinutes), `UI "${eastUi.totalText}" → ${eastUi.totalMinutes} min; API ${eastCalc.totalSunMinutes} min (displayed as ${displayMinutes(eastCalc.totalSunMinutes)})`);
  check("winter East: longest-window minutes equal API longestWindow.durationMinutes as displayed", eastUi.longestMinutes !== null && !!eastCalc.longestWindow && eastUi.longestMinutes === displayMinutes(eastCalc.longestWindow.durationMinutes), `UI "${eastUi.longestText}" → ${eastUi.longestMinutes} min; API ${eastCalc.longestWindow ? eastCalc.longestWindow.durationMinutes : "none"} (displayed as ${eastCalc.longestWindow ? displayMinutes(eastCalc.longestWindow.durationMinutes) : "n/a"})`);
  check("winter East: sun-windows list has ≥1 visible row", eastUi.windowsRows.count >= 1, eastUi.windowsRows);
  check("winter East: API reports ≥1 interval and a positive total", Array.isArray(eastCalc.intervals) && eastCalc.intervals.length >= 1 && eastCalc.totalSunMinutes > 0, `intervals=${eastCalc.intervals ? eastCalc.intervals.length : "?"}, total=${eastCalc.totalSunMinutes}`);
  if (eastUi.windowsRows.mode === "semantic-rows") check("winter East: UI window row count equals API interval count", eastUi.windowsRows.count === eastCalc.intervals.length, `rows=${eastUi.windowsRows.count}; intervals=${eastCalc.intervals.length}`);
  else advisory("window-row-mode", `sun-windows rows were counted via '${eastUi.windowsRows.mode}' rather than semantic row elements (li/[role=listitem]/tr); verify the list is accessible.`);
  const eastNoonMs = new Date(eastCalc.solarNoon).getTime();
  check("winter East: every API window ends by solar noon", !!eastCalc.solarNoon && eastCalc.intervals.every((iv) => new Date(iv.end).getTime() <= eastNoonMs + 1000 && new Date(iv.start).getTime() < new Date(iv.end).getTime()), { solarNoonLocal: localTime(eastCalc.solarNoon), intervals: eastCalc.intervals.map((iv) => `${localTime(iv.start)}–${localTime(iv.end)}`) });
  const eastBoundaries = eastCalc.intervals[0] ? [localTime(eastCalc.intervals[0].start), localTime(eastCalc.intervals[0].end)] : [];
  check("winter East: UI window text displays server-rendered local times for the first interval", eastBoundaries.length === 2 && eastBoundaries.some((t) => eastUi.windowsText.includes(t)), { expectedAnyOf: eastBoundaries, uiWindowsText: truncate(eastUi.windowsText, 240) });
  check("winter East: UI window text contains a morning (AM) time", /\bAM\b/.test(eastUi.windowsText), truncate(eastUi.windowsText, 200));
  check("winter East: status heading and advice are non-empty", eastUi.status.length > 0 && eastUi.advice.length > 0, { status: eastUi.status, advice: truncate(eastUi.advice, 180) });

  // ---- West balcony, winter solstice (server side; UI is checked after the card click, below) ----
  const westCalc = await fetchSunSnapshot(page, westSpot.spotId, TARGET_DATE);
  evidence.values.winterWestServer = summarizeCalc(westCalc);
  evidence.api.westWinter = { spotId: westSpot.spotId, ...summarizeCalc(westCalc) };
  const westNoonMs = new Date(westCalc.solarNoon).getTime();
  check("winter West: API reports ≥1 interval and positive total", Array.isArray(westCalc.intervals) && westCalc.intervals.length >= 1 && westCalc.totalSunMinutes > 0, `intervals=${westCalc.intervals ? westCalc.intervals.length : "?"}, total=${westCalc.totalSunMinutes}`);
  check("winter West: every API window starts at/after solar noon", !!westCalc.solarNoon && westCalc.intervals.every((iv) => new Date(iv.start).getTime() >= westNoonMs - 1000 && new Date(iv.start).getTime() < new Date(iv.end).getTime()), { solarNoonLocal: localTime(westCalc.solarNoon), intervals: westCalc.intervals.map((iv) => `${localTime(iv.start)}–${localTime(iv.end)}`) });

  // ---- Screenshot: desktop-home.png (before any CRUD, East selected, 2026-12-20) ----
  await scrollTop(page);
  await prepareShot(page);
  check("screenshot prep: no dialog is open before desktop-home.png", !(await isVisibleQuick(page.locator('[data-testid="spot-editor"]'))));
  check("screenshot prep: page is scrolled to the top before desktop-home.png", (await page.evaluate(() => Math.round(window.scrollY))) === 0);
  const home = await shoot(page, "docs/screenshots/desktop-home.png");
  check("screenshot: docs/screenshots/desktop-home.png is 1440×900", home.width === 1440 && home.height === 900, `${home.width}×${home.height}`);

  // ---- Sky chart analysis + screenshot: sky-chart.png ----
  const { info: chartInfo } = await analyzeSkyChart(page);
  evidence.values.skyChart = {
    rootTag: chartInfo.rootTag,
    svgCount: chartInfo.svgCount,
    geometry: chartInfo.geometry,
    svgText: chartInfo.svgText,
    htmlText: chartInfo.htmlText,
    summaryText: chartInfo.summaryText,
    summaryChunks: chartInfo.summaryChunks.slice(0, 10),
  };
  const chartAccessibleText = `${chartInfo.svgText} ${chartInfo.htmlText} ${chartInfo.summaryText}`;
  check("sky chart: SVG with real geometry (path/polyline length > 0, non-zero bounding boxes)", chartInfo.svgCount >= 1 && chartInfo.geometry.some((g) => g.pathsWithLength > 0 && g.totalPathLength > 0 && g.nonzeroBBoxShapes > 0), chartInfo.geometry);
  const cardinalOk = (letter, word) => {
    const boundary = "[\\s,|·/()\\[\\]:;–—-]";
    const exact = new RegExp(`(^|${boundary})(?:${letter}|${word})(?=$|${boundary})`);
    const named = new RegExp(`(^|${boundary})${word}(?=$|${boundary})`, "i");
    return exact.test(chartAccessibleText) || named.test(chartAccessibleText);
  };
  const cardinals = { N: cardinalOk("N", "North"), E: cardinalOk("E", "East"), S: cardinalOk("S", "South"), W: cardinalOk("W", "West") };
  evidence.values.skyChart.cardinals = cardinals;
  check("sky chart: N/E/S/W labels present in chart text", cardinals.N && cardinals.E && cardinals.S && cardinals.W, cardinals);
  check("sky chart: obstruction label text present", /obstruct|opposite (wall|building)|wall top|blocked/i.test(chartAccessibleText), truncate(chartAccessibleText, 220));
  check("sky chart: accessible summary text mentions sunrise", /sunrise/i.test(chartAccessibleText), truncate(chartInfo.summaryText || chartInfo.htmlText, 220));
  check("sky chart: accessible summary text mentions sunset", /sunset/i.test(chartAccessibleText), truncate(chartInfo.summaryText || chartInfo.htmlText, 220));
  check("sky chart: accessible summary text mentions obstruction", /obstruct|opposite (wall|building)|wall top|blocked/i.test(chartInfo.summaryText || chartInfo.htmlText), truncate(chartInfo.summaryText || chartInfo.htmlText, 220));

  const chartHandle = await skyChartShotHandle(page);
  const chartEl = chartHandle.asElement();
  assertOrThrow(chartEl, "Could not resolve the sky-chart card element for sky-chart.png");
  const shotMeta = await chartEl.evaluate((node) => {
    const r = node.getBoundingClientRect();
    return { tag: node.tagName.toLowerCase(), testid: node.getAttribute("data-testid"), width: Math.round(r.width), height: Math.round(r.height), textSnippet: (node.innerText || "").replace(/\s+/g, " ").trim().slice(0, 100) };
  });
  evidence.values.skyChartShotElement = shotMeta;
  await prepareShot(page);
  const chartShot = await shoot(page, "docs/screenshots/sky-chart.png", { locator: chartEl });
  check("screenshot: docs/screenshots/sky-chart.png captured at a useful size", chartShot.width >= 280 && chartShot.height >= 200, `${chartShot.width}×${chartShot.height}; element=${JSON.stringify(shotMeta)}`);

  // ---- Compare section: defaults, figures, bars, screenshot ----
  const compare = page.locator('[data-testid="compare-section"]').first();
  await compare.waitFor({ state: "visible", timeout: 9000 });
  await compare.scrollIntoViewIfNeeded();
  await settle(page);
  await sleep(350);
  const selA = page.locator('[data-testid="spot-a-select"]').first();
  const selB = page.locator('[data-testid="spot-b-select"]').first();
  const infoA = await selectDisplay(selA);
  const infoB = await selectDisplay(selB);
  check("compare: spot-a-select defaults to East balcony", /East balcony/.test(infoA.text) && (infoA.tag !== "select" || infoA.value === eastSpot.spotId), { text: infoA.text, value: infoA.value, tag: infoA.tag });
  check("compare: spot-b-select defaults to West balcony", /West balcony/.test(infoB.text) && (infoB.tag !== "select" || infoB.value === westSpot.spotId), { text: infoB.text, value: infoB.value, tag: infoB.tag });
  const cardA = page.locator('[data-testid="compare-a"]').first();
  const cardB = page.locator('[data-testid="compare-b"]').first();
  await cardA.waitFor({ state: "visible" });
  await cardB.waitFor({ state: "visible" });
  const readA = await readCompareCard(cardA);
  const readB = await readCompareCard(cardB);
  for (const [side, read] of [["A", readA], ["B", readB]]) {
    const f = read.fields;
    check(`compare ${side}: status, total, longest, windows and bar are all visible`, f["compare-status"].visible && f["compare-total"].visible && f["compare-longest"].visible && f["compare-windows"].visible && !!read.bar && read.bar.exists === true && read.bar.visible === true && typeof read.bar.width === "number" && read.bar.width > 0 && read.bar.height > 0, { status: f["compare-status"], total: f["compare-total"], longest: f["compare-longest"], windows: f["compare-windows"], bar: read.bar });
    check(`compare ${side}: windows text is non-empty`, (f["compare-windows"].text || "").length > 0, truncate(f["compare-windows"].text, 160));
    check(`compare ${side}: status and longest-window text are non-empty`, f["compare-status"].text.length > 0 && f["compare-longest"].text.length > 0, { status: f["compare-status"].text, longest: f["compare-longest"].text });
  }
  const cmpTotalA = parseDurationMinutes(readA.fields["compare-total"].text);
  const cmpTotalB = parseDurationMinutes(readB.fields["compare-total"].text);
  check("compare A: total minutes equal East balcony's winter API total as displayed", cmpTotalA !== null && cmpTotalA === displayMinutes(eastCalc.totalSunMinutes), `UI "${readA.fields["compare-total"].text}" → ${cmpTotalA}; API ${eastCalc.totalSunMinutes} (displayed as ${displayMinutes(eastCalc.totalSunMinutes)})`);
  check("compare B: total minutes equal West balcony's winter API total as displayed", cmpTotalB !== null && cmpTotalB === displayMinutes(westCalc.totalSunMinutes), `UI "${readB.fields["compare-total"].text}" → ${cmpTotalB}; API ${westCalc.totalSunMinutes} (displayed as ${displayMinutes(westCalc.totalSunMinutes)})`);
  const fracA = readA.bar && typeof readA.bar.fraction === "number" ? readA.bar.fraction : null;
  const fracB = readB.bar && typeof readB.bar.fraction === "number" ? readB.bar.fraction : null;
  evidence.values.compare = {
    a: { label: infoA.text, tag: infoA.tag, value: infoA.value, fields: readA.fields, bar: readA.bar },
    b: { label: infoB.text, tag: infoB.tag, value: infoB.value, fields: readB.fields, bar: readB.bar },
    totalA: cmpTotalA,
    totalB: cmpTotalB,
  };
  if (fracA !== null && fracB !== null) {
    check("compare: bars are normalized so the larger total fills 100% of its track", Math.max(fracA, fracB) >= 0.97, { fractionA: fracA, fractionB: fracB, totalA: cmpTotalA, totalB: cmpTotalB, modeA: readA.bar.mode, modeB: readB.bar.mode });
    if (cmpTotalA > cmpTotalB) {
      check("compare: bar widths follow the totals (A wider than B)", fracA >= fracB - 0.02 && (Math.abs(cmpTotalA - cmpTotalB) < 2 || fracA - fracB >= 0.01), { fractionA: fracA, fractionB: fracB, totalA: cmpTotalA, totalB: cmpTotalB });
    } else if (cmpTotalB > cmpTotalA) {
      check("compare: bar widths follow the totals (B wider than A)", fracB >= fracA - 0.02 && (Math.abs(cmpTotalA - cmpTotalB) < 2 || fracB - fracA >= 0.01), { fractionA: fracA, fractionB: fracB, totalA: cmpTotalA, totalB: cmpTotalB });
    } else {
      check("compare: equal totals render equal bar fractions", Math.abs(fracA - fracB) <= 0.02, { fractionA: fracA, fractionB: fracB, totalA: cmpTotalA, totalB: cmpTotalB });
    }
  } else advisory("compare-bars-unmeasured", `Could not resolve a normalized bar fraction from both bars (A=${JSON.stringify(readA.bar)}, B=${JSON.stringify(readB.bar)}); review the compare bar markup (expected [data-testid="compare-bar"] as the fill inside its track, or role=progressbar with aria-valuenow/max).`);

  // Optional: change A to West and confirm compare A recalculates to match B, then restore A to East.
  const swap = { attempted: false };
  if (infoA.tag === "select" && infoA.options.some((o) => /West balcony/.test(o.text))) {
    const optWest = infoA.options.find((o) => /West balcony/.test(o.text));
    const optEast = infoA.options.find((o) => /East balcony/.test(o.text));
    swap.attempted = true;
    await selA.selectOption(optWest.value).catch(() => {});
    await settle(page);
    await sleep(550);
    const infoA2 = await selectDisplay(selA);
    const readA2 = await readCompareCard(cardA);
    const readB2 = await readCompareCard(cardB);
    swap.after = { select: infoA2.text, total: readA2.fields["compare-total"].text, status: readA2.fields["compare-status"].text, windows: truncate(readA2.fields["compare-windows"].text, 160) };
    const figuresMatchB = ["compare-total", "compare-status", "compare-longest"].every((k) => readA2.fields[k].text === readB2.fields[k].text);
    const changedFromEast = ["compare-total", "compare-windows", "compare-status"].some((k) => readA2.fields[k].text !== readA.fields[k].text);
    swap.matchesB = figuresMatchB;
    swap.changedFromEast = changedFromEast;
    if (/West balcony/.test(infoA2.text)) {
      check("compare (optional): choosing West as A recalculates A's figures to match B", figuresMatchB, { aTotal: readA2.fields["compare-total"].text, bTotal: readB2.fields["compare-total"].text, aWindows: truncate(readA2.fields["compare-windows"].text, 120), bWindows: truncate(readB2.fields["compare-windows"].text, 120) });
      check("compare (optional): changing A away from East changed at least one displayed figure", changedFromEast, { beforeTotal: readA.fields["compare-total"].text, afterTotal: readA2.fields["compare-total"].text, beforeWindows: truncate(readA.fields["compare-windows"].text, 100), afterWindows: truncate(readA2.fields["compare-windows"].text, 100) });
    } else advisory("compare-swap", "Selecting West as spot A did not change the control's selection; skipped optional recalculation check.");
    if (optEast) {
      await selA.selectOption(optEast.value).catch(() => {});
      await settle(page);
      await sleep(450);
      const back = await selectDisplay(selA);
      swap.restored = /East balcony/.test(back.text);
      check("compare: spot A restored to East balcony after the optional swap", swap.restored, back.text);
    }
  }
  evidence.values.compareSwap = swap;

  await compare.scrollIntoViewIfNeeded();
  await prepareShot(page);
  const compareShot = await shoot(page, "docs/screenshots/compare.png", { locator: compare });
  check("screenshot: docs/screenshots/compare.png captured at a useful size", compareShot.width >= 320 && compareShot.height >= 200, `${compareShot.width}×${compareShot.height}`);

  // ---- Click West balcony: selection, UI totals/windows, chart/timeline update ----
  const westSelect = await selectSpot(page, WEST_NAME);
  evidence.values.westSelectResponseStatus = westSelect.status;
  if (westSelect.status !== null) check("select: West balcony sun request returned 200", westSelect.status === 200, `HTTP ${westSelect.status}`);
  check("select: West balcony card is marked selected", await isCardSelected(spotCard(page, WEST_NAME)));
  check("select: East balcony card is no longer selected", !(await isCardSelected(spotCard(page, EAST_NAME))));
  await settle(page);
  const westUi = await readUi(page, { longestTimeout: 9000 });
  evidence.values.winterWestUi = westUi;
  log(`  · West UI: total "${westUi.totalText}", longest "${westUi.longestText}", windows "${truncate(westUi.windowsText, 160)}" (${westUi.windowsRows.count} row(s)); advice "${truncate(westUi.advice, 160)}"`);
  check("winter West: UI total minutes equal API totalSunMinutes as displayed", westUi.totalMinutes !== null && westUi.totalMinutes === displayMinutes(westCalc.totalSunMinutes), `UI "${westUi.totalText}" → ${westUi.totalMinutes} min; API ${westCalc.totalSunMinutes} min (displayed as ${displayMinutes(westCalc.totalSunMinutes)})`);
  check("winter West: longest-window minutes equal API longestWindow as displayed", westUi.longestMinutes !== null && !!westCalc.longestWindow && westUi.longestMinutes === displayMinutes(westCalc.longestWindow.durationMinutes), `UI "${westUi.longestText}" → ${westUi.longestMinutes}; API ${westCalc.longestWindow ? westCalc.longestWindow.durationMinutes : "none"} (displayed as ${westCalc.longestWindow ? displayMinutes(westCalc.longestWindow.durationMinutes) : "n/a"})`);
  check("winter West: sun-windows list has ≥1 visible row", westUi.windowsRows.count >= 1, westUi.windowsRows);
  const westBoundaries = westCalc.intervals[0] ? [localTime(westCalc.intervals[0].start), localTime(westCalc.intervals[0].end)] : [];
  check("winter West: UI window text displays server-rendered local times for the first interval", westBoundaries.length === 2 && westBoundaries.some((t) => westUi.windowsText.includes(t)), { expectedAnyOf: westBoundaries, uiWindowsText: truncate(westUi.windowsText, 240) });
  check("winter West: UI windows show afternoon (PM) time", /\bPM\b/.test(westUi.windowsText), truncate(westUi.windowsText, 200));
  check("winter: East and West window texts differ", eastUi.windowsText !== westUi.windowsText, { east: truncate(eastUi.windowsText, 110), west: truncate(westUi.windowsText, 110) });
  const westChartSig = await domSignature(page, "sky-chart");
  const westTimelineSig = await domSignature(page, "day-timeline");
  check("select: sky chart DOM updates when switching East → West", JSON.stringify(westChartSig) !== JSON.stringify(eastChartSig), { east: truncate(eastChartSig, 170), west: truncate(westChartSig, 170) });
  check("select: timeline DOM updates when switching East → West", JSON.stringify(westTimelineSig) !== JSON.stringify(eastTimelineSig), { east: truncate(eastTimelineSig, 170), west: truncate(westTimelineSig, 170) });
  evidence.values.winterCompare = {
    eastTotalMinutes: eastUi.totalMinutes,
    westTotalMinutes: westUi.totalMinutes,
    eastWindows: eastCalc.intervals,
    westWindows: westCalc.intervals,
    eastAdvice: eastUi.advice,
    westAdvice: westUi.advice,
    adviceChanged: eastUi.advice !== westUi.advice,
  };

  // ---- Select East again: state restored ----
  await selectSpot(page, EAST_NAME);
  await settle(page);
  const eastAgainUi = await readUi(page, { longestTimeout: 9000 });
  evidence.values.winterEastAfterReturn = eastAgainUi;
  check("select: clicking East again restores its total and windows", eastAgainUi.totalText === eastUi.totalText && eastAgainUi.windowsText === eastUi.windowsText && eastAgainUi.totalMinutes === eastUi.totalMinutes, { before: eastUi.totalText, after: eastAgainUi.totalText, windowsAfter: truncate(eastAgainUi.windowsText, 120) });
  check("select: East is selected and West is deselected after returning", (await isCardSelected(spotCard(page, EAST_NAME))) && !(await isCardSelected(spotCard(page, WEST_NAME))));
  await settle(page);
}

async function phaseDateRecalculation() {
  const page = desktopPage;
  await dismissOverlays(page);
  if (!(await isCardSelected(spotCard(page, EAST_NAME)))) await selectSpot(page, EAST_NAME);
  const dr = await setDate(page, SUMMER_DATE);
  evidence.values.dateSetSummer = dr;
  check("date: input accepts 2027-06-21", (await page.locator('[data-testid="date-input"]').first().inputValue()) === SUMMER_DATE);
  if (dr.changed && dr.status !== null) check("date: summer recalculation request returned 200", dr.status === 200, `HTTP ${dr.status}`);
  await settle(page);
  const winterEastUi = evidence.values.winterEastUi;
  const winterEastCalc = evidence.values.winterEastServer;
  const winterWestUi = evidence.values.winterWestUi;
  const winterWestCalc = evidence.values.winterWestServer;

  const eastSummerUi = await readUi(page, { longestTimeout: 9000 });
  const eastSummerCalc = await fetchSunSnapshot(page, state.eastId, SUMMER_DATE);
  evidence.values.summerEastUi = eastSummerUi;
  evidence.values.summerEastServer = summarizeCalc(eastSummerCalc);
  evidence.api.eastSummer = { spotId: state.eastId, ...summarizeCalc(eastSummerCalc) };
  log(`  · East summer UI: total "${eastSummerUi.totalText}", longest "${eastSummerUi.longestText}", windows "${truncate(eastSummerUi.windowsText, 160)}"; advice "${truncate(eastSummerUi.advice, 160)}"`);
  const eastSummerSummary = summarizeCalc(eastSummerCalc);
  check("summer East: UI total minutes equal API total as displayed", eastSummerUi.totalMinutes !== null && eastSummerUi.totalMinutes === displayMinutes(eastSummerCalc.totalSunMinutes), `UI ${eastSummerUi.totalMinutes}; API ${eastSummerCalc.totalSunMinutes} (displayed as ${displayMinutes(eastSummerCalc.totalSunMinutes)})`);
  check("summer East: total minutes differ from winter and are larger", eastSummerUi.totalMinutes !== null && eastSummerUi.totalMinutes !== winterEastUi.totalMinutes && eastSummerUi.totalMinutes > winterEastUi.totalMinutes, `${winterEastUi.totalText} (${winterEastUi.totalMinutes} min) → ${eastSummerUi.totalText} (${eastSummerUi.totalMinutes} min)`);
  evidence.values.summerEastAdviceChanged = eastSummerUi.advice !== winterEastUi.advice;
  const summerEastChartSig = await domSignature(page, "sky-chart");
  const summerEastTimelineSig = await domSignature(page, "day-timeline");
  check("summer East: sky chart DOM updates for the new date", JSON.stringify(summerEastChartSig) !== JSON.stringify(evidence.values.eastChartSig), { winter: truncate(evidence.values.eastChartSig, 160), summer: truncate(summerEastChartSig, 160) });
  check("summer East: timeline DOM updates for the new date", JSON.stringify(summerEastTimelineSig) !== JSON.stringify(evidence.values.eastTimelineSig), { winter: truncate(evidence.values.eastTimelineSig, 160), summer: truncate(summerEastTimelineSig, 160) });
  const winterNoonAlt = winterEastCalc.skyPathAltitudeAtSolarNoonDeg ? Number(winterEastCalc.skyPathAltitudeAtSolarNoonDeg.altitudeDeg) : null;
  const summerNoonAlt = eastSummerSummary.skyPathAltitudeAtSolarNoonDeg ? Number(eastSummerSummary.skyPathAltitudeAtSolarNoonDeg.altitudeDeg) : null;
  check("summer East: sun's noon altitude is higher than on 2026-12-20 (server skyPath)", winterNoonAlt !== null && summerNoonAlt !== null && summerNoonAlt > winterNoonAlt + 20, { winterNoonAltitudeDeg: winterNoonAlt, summerNoonAltitudeDeg: summerNoonAlt });
  evidence.values.noonAltitude = { winter: winterNoonAlt, summer: summerNoonAlt };
  const summerBody = norm(await page.locator("body").innerText().catch(() => ""));
  evidence.values.dateContext = { inputValue: await page.locator('[data-testid="date-input"]').first().inputValue(), bodyMentions2027: /2027/.test(summerBody), bodyMentions21Jun: /21 Jun|Jun 21|21 June|June 21/.test(summerBody) };
  if (!/2027|21 Jun|Jun 21/.test(summerBody)) advisory("summer-date-context", "The date-input value is 2027-06-21, but no other visible text mentions 2027 or 21 Jun; confirm the date is visible to users outside the native input.");

  // West balcony, summer solstice
  if (!(await isCardSelected(spotCard(page, WEST_NAME)))) await selectSpot(page, WEST_NAME);
  await settle(page);
  const westSummerUi = await readUi(page, { longestTimeout: 9000 });
  const westSummerCalc = await fetchSunSnapshot(page, state.westId, SUMMER_DATE);
  evidence.values.summerWestUi = westSummerUi;
  evidence.values.summerWestServer = summarizeCalc(westSummerCalc);
  evidence.api.westSummer = { spotId: state.westId, ...summarizeCalc(westSummerCalc) };
  check("summer West: UI total minutes equal API total as displayed", westSummerUi.totalMinutes !== null && westSummerUi.totalMinutes === displayMinutes(westSummerCalc.totalSunMinutes), `UI ${westSummerUi.totalMinutes}; API ${westSummerCalc.totalSunMinutes} (displayed as ${displayMinutes(westSummerCalc.totalSunMinutes)})`);
  check("summer West: total minutes differ from winter and are larger", westSummerUi.totalMinutes !== null && westSummerUi.totalMinutes !== winterWestUi.totalMinutes && westSummerUi.totalMinutes > winterWestUi.totalMinutes, `${winterWestUi.totalMinutes} min → ${westSummerUi.totalMinutes} min`);
  if (westSummerUi.advice === winterWestUi.advice) advisory("summer-advice-same", "West balcony advice copy is identical on 2026-12-20 and 2027-06-21 (figures still differ).");

  // Return to the deterministic winter date with East selected
  if (!(await isCardSelected(spotCard(page, EAST_NAME)))) await selectSpot(page, EAST_NAME);
  const back = await setDate(page, TARGET_DATE);
  evidence.values.dateSetBackToWinter = back;
  const restoredUi = await readUi(page, { longestTimeout: 9000 });
  evidence.values.winterEastAfterRoundTrip = restoredUi;
  check("date: returning to 2026-12-20 restores the East winter total and windows", restoredUi.totalText === winterEastUi.totalText && restoredUi.windowsText === winterEastUi.windowsText, { total: restoredUi.totalText, windows: truncate(restoredUi.windowsText, 120) });
  if (eastSummerUi.advice === winterEastUi.advice) advisory("summer-advice-same", "East balcony advice copy is identical on 2026-12-20 and 2027-06-21 (totals and windows still differ).");
}

async function phaseMobile390() {
  mobileContext390 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: "en-US", timezoneId: "Asia/Kolkata" });
  mobilePage390 = await mobileContext390.newPage();
  attachTrackers(mobilePage390, "mobile-390");
  const page = mobilePage390;
  let resp = null;
  try {
    resp = await page.goto(BASE_URL + "/", { waitUntil: "domcontentloaded", timeout: 45000 });
    check("mobile 390: document responds 200", !!resp && resp.status() === 200, `HTTP ${resp ? resp.status() : "no response"}`);
    await waitForSpots(page, 30000);
    await setDate(page, TARGET_DATE);
    if (!(await isCardSelected(spotCard(page, EAST_NAME)))) await selectSpot(page, EAST_NAME);
    await settle(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await prepareShot(page);
    const shot = await shoot(page, "docs/screenshots/mobile-home.png");
    check("screenshot: docs/screenshots/mobile-home.png is 390×844", shot.width === 390 && shot.height === 844, `${shot.width}×${shot.height}`);
    check("mobile 390: East and West balcony cards are visible", (await isVisibleQuick(spotCard(page, EAST_NAME))) && (await isVisibleQuick(spotCard(page, WEST_NAME))));
    const visible = {};
    for (const id of ["status-band", "status-heading", "advice-text", "total-sun", "sky-chart", "day-timeline", "sun-windows"]) visible[id] = await waitUntil(() => isVisibleQuick(page.locator(`[data-testid="${id}"]`)), { timeout: 5000 });
    check("mobile 390: status, advice, stats, chart, timeline and windows are all rendered", Object.values(visible).every(Boolean), visible);
    const m = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, bodyScrollWidth: document.body.scrollWidth, innerWidth: window.innerWidth, innerHeight: window.innerHeight, scrollY: Math.round(window.scrollY) }));
    evidence.viewportMetrics.mobile390 = { ...m, visible };
    check("mobile 390: no horizontal overflow (scrollWidth <= innerWidth + 1)", m.scrollWidth <= m.innerWidth + 1, `scrollWidth=${m.scrollWidth} innerWidth=${m.innerWidth} bodyScrollWidth=${m.bodyScrollWidth}`);
    const clipped = await findClippedText(page);
    evidence.viewportMetrics.mobile390.clippedText = clipped;
    check("mobile 390: no clipped or off-screen labels", clipped.length === 0, clipped.slice(0, 8));
    const targets = await page.evaluate((ids) => {
      const out = {};
      for (const id of ids) {
        const el = document.querySelector(`[data-testid="${id}"]`);
        if (!el) {
          out[id] = { missing: true };
          continue;
        }
        const r = el.getBoundingClientRect();
        out[id] = { width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10 };
      }
      return out;
    }, ["date-prev", "date-next", "today-button", "date-input", "add-spot", "spot-card"]);
    evidence.viewportMetrics.mobile390.touchTargets = targets;
    for (const id of ["date-prev", "date-next", "today-button"]) check(`mobile 390: ${id} touch target is at least 44×44px`, !!targets[id] && !targets[id].missing && targets[id].width >= 43.5 && targets[id].height >= 43.5, targets[id]);
    check("mobile 390: add-spot touch target is at least 44×44px", !!targets["add-spot"] && !targets["add-spot"].missing && targets["add-spot"].width >= 43.5 && targets["add-spot"].height >= 43.5, targets["add-spot"]);
    if (targets["date-input"] && targets["date-input"].height < 43.5) advisory("mobile-date-input-size", `Native date input is ${targets["date-input"].width}×${targets["date-input"].height}px; verify it is comfortably tappable (>=44px recommended).`);

    // Mobile header date controls: next → today → back by input
    const input = page.locator('[data-testid="date-input"]').first();
    const startVal = await input.inputValue();
    await page.locator('[data-testid="date-next"]').first().click();
    const nextOk = await waitUntil(async () => (await input.inputValue().catch(() => startVal)) !== startVal, { timeout: 5000 });
    await settle(page);
    const afterNext = await input.inputValue();
    check("mobile 390: date-next advances the date by one day", nextOk && dayDiff(startVal, afterNext) === 1, `${startVal} → ${afterNext}`);
    const today = todayIST();
    await page.locator('[data-testid="today-button"]').first().click();
    const todayOk = await waitUntil(async () => (await input.inputValue().catch(() => "")) === today, { timeout: 5000 });
    await settle(page);
    const afterToday = await input.inputValue();
    check("mobile 390: today-button goes to today's date in Asia/Kolkata", todayOk, `${afterToday} (expected ${today})`);
    await setDate(page, TARGET_DATE);
    check("mobile 390: date input can be set back to 2026-12-20", (await input.inputValue()) === TARGET_DATE, await input.inputValue());
    await settle(page);
    if (!(await isCardSelected(spotCard(page, EAST_NAME)))) await selectSpot(page, EAST_NAME);
    const rows = await countRows(page, "sun-windows");
    check("mobile 390: East winter sun-windows rows ≥1 after date interactions", rows.count >= 1, rows);
  } catch (err) {
    await failureShot(page, "mobile-390");
    throw err;
  } finally {
    try {
      await mobileContext390.close();
    } catch {
      /* ignore */
    }
  }
}

async function phaseMobile360() {
  mobileContext360 = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 1, locale: "en-US", timezoneId: "Asia/Kolkata" });
  mobilePage360 = await mobileContext360.newPage();
  attachTrackers(mobilePage360, "mobile-360");
  const page = mobilePage360;
  try {
    const resp = await page.goto(BASE_URL + "/", { waitUntil: "domcontentloaded", timeout: 45000 });
    check("mobile 360: document responds 200", !!resp && resp.status() === 200, `HTTP ${resp ? resp.status() : "no response"}`);
    await waitForSpots(page, 30000);
    await setDate(page, TARGET_DATE);
    if (!(await isCardSelected(spotCard(page, EAST_NAME)))) await selectSpot(page, EAST_NAME);
    await settle(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    const m = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, bodyScrollWidth: document.body.scrollWidth, innerWidth: window.innerWidth, innerHeight: window.innerHeight }));
    evidence.viewportMetrics.mobile360 = m;
    check("mobile 360×800: no horizontal overflow (scrollWidth <= innerWidth + 1)", m.scrollWidth <= m.innerWidth + 1, `scrollWidth=${m.scrollWidth} innerWidth=${m.innerWidth} bodyScrollWidth=${m.bodyScrollWidth}`);
    check("mobile 360: East & West cards, sky chart, sun-windows and advice are rendered", (await isVisibleQuick(spotCard(page, EAST_NAME))) && (await isVisibleQuick(spotCard(page, WEST_NAME))) && (await isVisibleQuick(page.locator('[data-testid="sky-chart"]'))) && (await isVisibleQuick(page.locator('[data-testid="sun-windows"]'))) && (await isVisibleQuick(page.locator('[data-testid="advice-text"]'))) );
    const rows = await countRows(page, "sun-windows");
    check("mobile 360: East winter sun-windows rows ≥1", rows.count >= 1, rows);
    const clipped = await findClippedText(page);
    evidence.viewportMetrics.mobile360.clippedText = clipped;
    check("mobile 360: no clipped or off-screen labels", clipped.length === 0, clipped.slice(0, 8));
    await prepareShot(page);
    const small = await shoot(page, "qa-artifacts/mobile-360.png");
    evidence.viewportMetrics.mobile360.screenshot = small.file;
  } catch (err) {
    await failureShot(page, "mobile-360");
    throw err;
  } finally {
    try {
      await mobileContext360.close();
    } catch {
      /* ignore */
    }
  }
}

// ---------------------------------------------------------------------------
// Phases: add-spot (North test), delete via confirm, edit East 12→40 m + reload + restore
// ---------------------------------------------------------------------------
async function phaseAddNorth() {
  const page = desktopPage;
  await dismissOverlays(page);
  await setDate(page, TARGET_DATE);
  const addBtn = page.locator('[data-testid="add-spot"]').first();
  await addBtn.waitFor({ state: "visible", timeout: 9000 });
  await addBtn.scrollIntoViewIfNeeded().catch(() => {});
  await addBtn.click();
  await waitEditorOpen(page);
  check("add: clicking add-spot opens the editor dialog", await isVisibleQuick(page.locator('[data-testid="spot-editor"]')));
  const editorTitle = await visibleText(await editorEl(page, "editor-title"), 4000).catch(() => "");
  evidence.values.addEditorTitle = editorTitle;

  const preview = await editorEl(page, "editor-preview");
  const pOpening = await waitForStableText(preview, { timeout: 8000 });
  if (!pOpening) advisory("add-opening-preview", "Opening editor-preview text was empty or still pending after 8 s.");

  await fillField(await editorEl(page, "editor-name"), NORTH_NAME, "editor-name");
  check("add: editor-name accepts 'North test'", (await (await editorEl(page, "editor-name")).inputValue()) === NORTH_NAME);

  const city = await editorEl(page, "editor-city");
  await city.waitFor({ state: "visible" });
  const cityInfo = await city.evaluate((el) => {
    const tag = el.tagName.toLowerCase();
    const shown = tag === "select" ? (el.selectedOptions && el.selectedOptions[0] ? el.selectedOptions[0].textContent : "") : el.innerText || "";
    return { tag, shown: (shown || "").replace(/\s+/g, " ").trim(), options: tag === "select" ? [...el.options].map((o) => ({ value: o.value, text: (o.textContent || "").trim() })) : [] };
  });
  evidence.values.addCityControl = cityInfo;
  if (cityInfo.tag === "select") {
    if (!/jaipur/i.test(cityInfo.shown)) {
      const opt = cityInfo.options.find((o) => /jaipur/i.test(o.text));
      assertOrThrow(opt, `editor-city has no Jaipur option (options: ${cityInfo.options.map((o) => o.text).join(", ")})`);
      await city.selectOption(opt.value);
    }
    const shownNow = (await city.evaluate((el) => (el.selectedOptions[0] ? el.selectedOptions[0].textContent : ""))).trim();
    check("add: city Jaipur is selected in editor-city", /jaipur/i.test(shownNow), shownNow);
  } else check("add: editor-city shows Jaipur", /jaipur/i.test(cityInfo.shown), { tag: cityInfo.tag, shown: cityInfo.shown });

  const compass = await editorEl(page, "editor-compass");
  const compassVisible = await waitUntil(() => isVisibleQuick(compass), { timeout: 4000 });
  const compassInfo = compassVisible
    ? await compass.evaluate((el) => ({ tag: el.tagName.toLowerCase(), svgChildren: el.querySelectorAll("svg, svg *").length, text: (el.innerText || "").replace(/\s+/g, " ").trim().slice(0, 80), width: Math.round(el.getBoundingClientRect().width), height: Math.round(el.getBoundingClientRect().height) }))
    : null;
  check("add: editor-compass exists and is visible", compassVisible, compassInfo);
  evidence.values.addCompass = compassInfo;

  const facing = await editorEl(page, "editor-facing");
  const facingBefore = await facing.inputValue().catch(() => null);
  await fillField(facing, "0", "editor-facing");
  check("add: editor-facing accepts numeric 0", (await facing.inputValue()) === "0", `${facingBefore} → ${await facing.inputValue()}`);
  await fillField(await editorEl(page, "editor-distance"), "10", "editor-distance");
  await fillField(await editorEl(page, "editor-height"), "5", "editor-height");
  const distVal = await (await editorEl(page, "editor-distance")).inputValue();
  const heightVal = await (await editorEl(page, "editor-height")).inputValue();
  check("add: editor-distance=10 and editor-height=5", distVal === "10" && heightVal === "5", { distance: distVal, height: heightVal });

  const pending = await observePreviewPending(page);
  evidence.values.addPreviewPending = pending;
  if (!pending.observed) advisory("preview-pending-not-observed", "Save-disabled / pending preview state was not sampled in the 1.2 s window after the add-spot field edits (may have resolved before sampling).");
  const pChanged = await waitUntil(async () => {
    const t = norm(await preview.innerText().catch(() => ""));
    return !!t && t !== pOpening && !PENDING_RE.test(t);
  }, { timeout: 9000 });
  const previewFinal = await waitForStableText(preview, { timeout: 9000 });
  check("add: live preview recalculates after editing spot fields", pChanged && previewFinal !== pOpening && previewFinal.length > 0, { before: truncate(pOpening, 110), after: truncate(previewFinal, 150) });
  check("add: preview indicates no direct sun (or 0 min) for the north-facing spot on 2026-12-20", /no direct sun/i.test(previewFinal) || parseDurationMinutes(previewFinal) === 0, truncate(previewFinal, 240));

  const saveBtn = await editorEl(page, "editor-save");
  const saveEnabled = await waitUntil(async () => !(await saveBtn.isDisabled().catch(() => true)), { timeout: 9000 });
  check("add: editor-save is enabled after the preview settles", saveEnabled);
  assertOrThrow(saveEnabled, "editor-save stayed disabled after the preview settled");
  const postP = responsePromise(page, "POST", (p) => p === "/api/spots");
  await saveBtn.click();
  const post = await postP;
  check("add: POST /api/spots returned 201", !!post && post.status() === 201, `HTTP ${post ? post.status() : "no response"}`);
  const closed = await waitUntil(async () => !(await isVisibleQuick(page.locator('[data-testid="spot-editor"]'))), { timeout: 8000 });
  check("add: editor dialog closes after save", closed);
  const toast = await readToast(page);
  check("add: toast is shown after save", toast.visible && toast.text.length > 0, toast.text || "toast not visible");
  evidence.values.addToast = toast.text;
  await settle(page);

  const northCard = spotCard(page, NORTH_NAME);
  const appeared = await waitUntil(async () => isVisibleQuick(northCard), { timeout: 8000 });
  check("add: new 'North test' card appears in the spots list", appeared);
  assertOrThrow(appeared, "New 'North test' spot card did not appear after saving");
  const selOk = await waitUntil(async () => isCardSelected(northCard), { timeout: 5000 });
  check("add: new 'North test' card is selected", selOk);
  if (!selOk) await selectSpot(page, NORTH_NAME);
  const dateAfterAdd = await page.locator('[data-testid="date-input"]').first().inputValue();
  check("add: date stays 2026-12-20 after adding the spot", dateAfterAdd === TARGET_DATE, dateAfterAdd);
  if (dateAfterAdd !== TARGET_DATE) await setDate(page, TARGET_DATE);
  await settle(page);

  const advice = page.locator('[data-testid="advice-text"]').first();
  const total = page.locator('[data-testid="total-sun"]').first();
  await waitUntil(async () => {
    const a = norm(await advice.innerText().catch(() => ""));
    const t = parseDurationMinutes(norm(await total.innerText().catch(() => "")));
    return a.startsWith(NO_DIRECT_SUN_PREFIX) && t === 0;
  }, { timeout: 9000 });
  const northUi = await readUi(page, { longestTimeout: 3000 });
  check("add: advice starts with 'No direct sun reaches this spot on'", northUi.advice.startsWith(NO_DIRECT_SUN_PREFIX), truncate(northUi.advice, 240));
  check("add: total-sun shows 0 min for the north-facing spot on 2026-12-20", northUi.totalMinutes === 0, northUi.totalText);
  check("add: date is still 2026-12-20 when the no-sun verdict is shown", northUi.dateValue === TARGET_DATE, northUi.dateValue);

  const listN = await pageApi(page, "/api/spots");
  const allN = listN.body && Array.isArray(listN.body.spots) ? listN.body.spots : null;
  const northMatches = allN ? allN.filter((s) => s.name === NORTH_NAME) : [];
  check("add: API lists exactly one 'North test' spot", listN.status === 200 && northMatches.length === 1, allN ? allN.map((s) => s.name) : `HTTP ${listN.status}`);
  const northSpot = northMatches[0] || null;
  assertOrThrow(northSpot, "North test spot not found in GET /api/spots after save");
  const geometry = {
    facingAzimuthDeg: northSpot.facingAzimuthDeg,
    obstructionDistanceM: northSpot.obstructionDistanceM,
    obstructionHeightM: northSpot.obstructionHeightM,
    latitude: northSpot.latitude,
    longitude: northSpot.longitude,
    timezone: northSpot.timezone,
    cityLabel: northSpot.cityLabel,
  };
  check("add: saved geometry is Jaipur, facing 0°, distance 10 m, height 5 m", geometry.facingAzimuthDeg === 0 && geometry.obstructionDistanceM === 10 && geometry.obstructionHeightM === 5 && Math.abs(geometry.latitude - 26.9124) < 1e-6 && Math.abs(geometry.longitude - 75.7873) < 1e-6 && geometry.timezone === "Asia/Kolkata", geometry);
  const northCalc = await fetchSunSnapshot(page, northSpot.spotId, TARGET_DATE);
  check("add: API reports zero sun minutes and no intervals for 'North test' on 2026-12-20", northCalc.totalSunMinutes === 0 && Array.isArray(northCalc.intervals) && northCalc.intervals.length === 0, { totalSunMinutes: northCalc.totalSunMinutes, intervals: northCalc.intervals });
  check("add: UI total equals API total for 'North test' as displayed", northUi.totalMinutes === displayMinutes(northCalc.totalSunMinutes), `${northUi.totalMinutes} vs ${northCalc.totalSunMinutes}`);

  evidence.values.northTest = {
    spotId: northSpot.spotId,
    previewOpening: pOpening,
    previewFinal,
    pendingObserved: pending,
    savedSpot: geometry,
    ui: { status: northUi.status, advice: northUi.advice, totalText: northUi.totalText, totalMinutes: northUi.totalMinutes, longestText: northUi.longestText, windowsText: northUi.windowsText, windowsRows: northUi.windowsRows, dateValue: northUi.dateValue },
    server: summarizeCalc(northCalc),
  };
  evidence.api.northTest = { spotId: northSpot.spotId, ...summarizeCalc(northCalc) };
}

async function phaseDeleteNorth() {
  const page = desktopPage;
  await dismissOverlays(page);
  await setDate(page, TARGET_DATE);
  const northCard = spotCard(page, NORTH_NAME);
  const present = await waitUntil(async () => isVisibleQuick(northCard), { timeout: 6000 });
  if (!present) {
    check("delete: 'North test' card is present before delete", false, "card not visible");
    throw new Error("North test card is not present; cannot exercise the delete flow.");
  }
  await selectSpot(page, NORTH_NAME);
  await openEditorFor(page, NORTH_NAME);

  await (await editorEl(page, "editor-delete")).waitFor({ state: "visible", timeout: 6000 });
  check("delete: editor-delete button is available in the editor", true);
  await (await editorEl(page, "editor-delete")).click();
  const confirmDel = page.locator('[data-testid="confirm-delete"]').first();
  const confirmCancel = page.locator('[data-testid="confirm-cancel"]').first();
  const confirmShown = await waitUntil(async () => (await isVisibleQuick(confirmDel)) && (await isVisibleQuick(confirmCancel)), { timeout: 5000 });
  check("delete: confirmation appears with confirm-delete and confirm-cancel", confirmShown);
  assertOrThrow(confirmShown, "Confirmation dialog did not appear after clicking editor-delete");
  const confirmText = await confirmDel
    .evaluate((el) => {
      const box = el.closest('[role="alertdialog"], [role="dialog"], dialog') || el.parentElement;
      return (box.innerText || "").replace(/\s+/g, " ").trim().slice(0, 260);
    })
    .catch(() => "");
  evidence.values.deleteConfirmText = confirmText;
  await confirmCancel.click();
  const confirmHidden = await waitUntil(async () => !(await isVisibleQuick(confirmDel)) && !(await isVisibleQuick(confirmCancel)), { timeout: 5000 });
  check("delete: cancel dismisses the confirmation without deleting", confirmHidden);
  await sleep(300);
  const stillThere = (await northCard.count()) > 0 && (await isVisibleQuick(northCard));
  check("delete: after cancelling, 'North test' still exists in the list", stillThere);

  // Second attempt: the editor may still be open, or cancel may have closed it — handle both.
  if (!(await isVisibleQuick(page.locator('[data-testid="spot-editor"]'))) || !(await isVisibleQuick(await editorEl(page, "editor-delete")))) {
    await openEditorFor(page, NORTH_NAME);
  }
  check("delete: editor is open for the confirming delete attempt", await isVisibleQuick(await editorEl(page, "editor-delete")));
  await (await editorEl(page, "editor-delete")).click();
  const confirmShown2 = await waitUntil(async () => isVisibleQuick(confirmDel), { timeout: 5000 });
  assertOrThrow(confirmShown2, "Confirmation dialog did not appear on the second delete attempt");
  const deleteP = responsePromise(page, "DELETE", (p) => p.startsWith("/api/spots/"));
  await confirmDel.click();
  const delResp = await deleteP;
  check("delete: DELETE /api/spots/:id returned 200", !!delResp && delResp.status() === 200, `HTTP ${delResp ? delResp.status() : "no response"}`);
  const gone = await waitUntil(async () => (await northCard.count()) === 0, { timeout: 9000 });
  check("delete: 'North test' card is removed after confirming", gone);
  const toast = await readToast(page);
  check("delete: toast is shown after deleting", toast.visible && toast.text.length > 0, toast.text || "toast not visible");
  evidence.values.deleteToast = toast.text;
  await settle(page);

  await page.reload({ waitUntil: "domcontentloaded", timeout: 45000 });
  await waitForSpots(page, 30000);
  const countAfterReload = await spotCard(page, NORTH_NAME).count();
  check("delete: 'North test' is still gone after a page reload", countAfterReload === 0, `count=${countAfterReload}`);
  const afterList = await pageApi(page, "/api/spots");
  check("delete: API no longer lists 'North test'", afterList.status === 200 && !!afterList.body && !afterList.body.spots.some((s) => s.name === NORTH_NAME), afterList.body && afterList.body.spots ? afterList.body.spots.map((s) => s.name) : `HTTP ${afterList.status}`);
  evidence.values.deleteNorth = { deleted: gone, countAfterReload, finalNames: afterList.body && afterList.body.spots ? afterList.body.spots.map((s) => s.name) : null };
}

async function phaseEditEast() {
  const page = desktopPage;
  await dismissOverlays(page);
  await setDate(page, TARGET_DATE);
  if (!(await isCardSelected(spotCard(page, EAST_NAME)))) await selectSpot(page, EAST_NAME);
  await settle(page);

  // Capture the exact pre-edit spot object (what cleanup will restore to, even if this phase crashes mid-way).
  const list = await pageApi(page, "/api/spots");
  const eastSpot = list.body && list.body.spots ? list.body.spots.find((s) => s.name === EAST_NAME) : null;
  assertOrThrow(eastSpot, "East balcony missing from GET /api/spots before edit");
  state.eastBeforeEdit = deepCopy(eastSpot);
  state.eastId = eastSpot.spotId;
  const baselineUi = await readUi(page, { longestTimeout: 9000 });
  const baselineCalc = await fetchSunSnapshot(page, eastSpot.spotId, TARGET_DATE);
  const winterEastUiRec = evidence.values.winterEastUi;
  const winterEastCalcRec = evidence.values.winterEastServer;
  check("edit: starting East winter total matches the recorded baseline", baselineUi.totalText === winterEastUiRec.totalText && baselineCalc.totalSunMinutes === winterEastCalcRec.totalSunMinutes, { ui: baselineUi.totalText, api: baselineCalc.totalSunMinutes, baselineUi: winterEastUiRec.totalText });
  check("edit: East balcony starts at the seeded 12 m wall height before editing", eastSpot.obstructionHeightM === 12, `obstructionHeightM=${eastSpot.obstructionHeightM}`);
  const baselineChartSig = await domSignature(page, "sky-chart");
  const baselineTimelineSig = await domSignature(page, "day-timeline");

  await openEditorFor(page, EAST_NAME);
  await waitEditorOpen(page);
  const heightInput = await editorEl(page, "editor-height");
  await heightInput.waitFor({ state: "visible" });
  const heightBefore = await heightInput.inputValue();
  check("edit: editor opens with East balcony's saved wall height (12)", heightBefore === String(eastSpot.obstructionHeightM), `editor-height=${heightBefore}, saved=${eastSpot.obstructionHeightM}`);
  const preview = await editorEl(page, "editor-preview");
  const pBefore = await waitForStableText(preview, { timeout: 9000 });

  await fillField(heightInput, "40", "editor-height");
  check("edit: editor-height accepts 40", (await heightInput.inputValue()) === "40");
  const pending = await observePreviewPending(page);
  evidence.values.editPreviewPending = pending;
  if (!pending.observed) advisory("preview-pending-not-observed-edit", "Save-disabled / pending preview state was not sampled in the 1.2 s window after editing editor-height (may have resolved before sampling).");
  const pChanged = await waitUntil(async () => {
    const t = norm(await preview.innerText().catch(() => ""));
    return !!t && t !== pBefore && !PENDING_RE.test(t);
  }, { timeout: 9000 });
  const pAfter = await waitForStableText(preview, { timeout: 9000 });
  const durBefore = parseDurationMinutes(pBefore);
  const durAfter = parseDurationMinutes(pAfter);
  check("edit: live preview recalculates after raising the opposite wall to 40 m", pChanged && pAfter !== pBefore && pAfter.length > 0, { before: truncate(pBefore, 120), after: truncate(pAfter, 160) });
  if (durBefore !== null && durAfter !== null) check("edit: preview total minutes decrease when the wall goes 12 m → 40 m", durAfter < durBefore, `${durBefore} → ${durAfter} min`);
  else advisory("edit-preview-minutes-unparsed", `Could not parse a minute total from the preview text; before=${JSON.stringify(truncate(pBefore, 170))}, after=${JSON.stringify(truncate(pAfter, 170))}.`);

  const saveBtn = await editorEl(page, "editor-save");
  const saveEnabled = await waitUntil(async () => !(await saveBtn.isDisabled().catch(() => true)), { timeout: 9000 });
  check("edit: editor-save is enabled after the preview settles", saveEnabled);
  assertOrThrow(saveEnabled, "editor-save stayed disabled after the preview settled");
  state.eastTouched = true;
  const putP = responsePromise(page, "PUT", (p) => p.startsWith("/api/spots/"));
  await saveBtn.click();
  const put = await putP;
  check("edit: PUT /api/spots/:id returned 200", !!put && put.status() === 200, `HTTP ${put ? put.status() : "no response"}`);
  const closed = await waitUntil(async () => !(await isVisibleQuick(page.locator('[data-testid="spot-editor"]'))), { timeout: 8000 });
  check("edit: editor dialog closes after save", closed);
  const toast = await readToast(page);
  check("edit: toast is shown after save", toast.visible && toast.text.length > 0, toast.text || "toast not visible");
  evidence.values.editToast = toast.text;
  await settle(page);

  const lowered = await waitUntil(async () => {
    const m = parseDurationMinutes(norm(await page.locator('[data-testid="total-sun"]').first().innerText().catch(() => "")));
    return m !== null && m < baselineUi.totalMinutes;
  }, { timeout: 9000 });
  await settle(page);
  const postEditUi = await readUi(page, { longestTimeout: 3000 });
  const postEditCalc = await fetchSunSnapshot(page, eastSpot.spotId, TARGET_DATE);
  check("edit: main total-sun shrinks after saving the 40 m wall", lowered && postEditUi.totalMinutes !== null && postEditUi.totalMinutes < baselineUi.totalMinutes, `${baselineUi.totalText} (${baselineUi.totalMinutes} min) → ${postEditUi.totalText} (${postEditUi.totalMinutes} min)`);
  check("edit: API total equals UI total after save as displayed and is below baseline", displayMinutes(postEditCalc.totalSunMinutes) === postEditUi.totalMinutes && postEditCalc.totalSunMinutes < baselineCalc.totalSunMinutes, { api: postEditCalc.totalSunMinutes, ui: postEditUi.totalMinutes, baseline: baselineCalc.totalSunMinutes });
  const afterSaveList = await pageApi(page, "/api/spots");
  const eastAfterSave = afterSaveList.body && afterSaveList.body.spots ? afterSaveList.body.spots.find((s) => s.name === EAST_NAME) : null;
  const savedGeom = eastAfterSave ? { facingAzimuthDeg: eastAfterSave.facingAzimuthDeg, obstructionDistanceM: eastAfterSave.obstructionDistanceM, obstructionHeightM: eastAfterSave.obstructionHeightM } : null;
  check("edit: saved East balcony has height 40, facing 90° and distance 18 m", !!savedGeom && savedGeom.obstructionHeightM === 40 && savedGeom.facingAzimuthDeg === 90 && savedGeom.obstructionDistanceM === 18, savedGeom);
  check("edit: sun-window rows shrink (or clear) after raising the wall to 40 m", postEditUi.windowsRows.count <= baselineUi.windowsRows.count && (postEditUi.windowsRows.count < baselineUi.windowsRows.count || postEditUi.totalMinutes < baselineUi.totalMinutes), { rowsBefore: baselineUi.windowsRows.count, rowsAfter: postEditUi.windowsRows.count, totalAfter: postEditUi.totalMinutes, windowsTextAfter: truncate(postEditUi.windowsText, 140) });
  const postChartSig = await domSignature(page, "sky-chart");
  const postTimelineSig = await domSignature(page, "day-timeline");
  check("edit: sky chart DOM updates when the opposite wall rises to 40 m", JSON.stringify(postChartSig) !== JSON.stringify(baselineChartSig), { before: truncate(baselineChartSig, 160), after: truncate(postChartSig, 160) });
  check("edit: timeline DOM updates when the opposite wall rises to 40 m", JSON.stringify(postTimelineSig) !== JSON.stringify(baselineTimelineSig), { before: truncate(baselineTimelineSig, 160), after: truncate(postTimelineSig, 160) });
  evidence.values.eastAfterSaveSig = { postChartSig, postTimelineSig };

  // ---- Reload: persistence ----
  await page.reload({ waitUntil: "domcontentloaded", timeout: 45000 });
  await waitForSpots(page, 30000);
  const dateAfterReload = await page.locator('[data-testid="date-input"]').first().inputValue().catch(() => "");
  evidence.values.editDateAfterReload = dateAfterReload;
  await setDate(page, TARGET_DATE);
  if (!(await isCardSelected(spotCard(page, EAST_NAME)))) await selectSpot(page, EAST_NAME);
  await settle(page);
  const persisted = await waitUntil(async () => {
    const m = parseDurationMinutes(norm(await page.locator('[data-testid="total-sun"]').first().innerText().catch(() => "")));
    return m === postEditUi.totalMinutes;
  }, { timeout: 9000 });
  await settle(page);
  const postReloadUi = await readUi(page, { longestTimeout: 3000 });
  const postReloadCalc = await fetchSunSnapshot(page, eastSpot.spotId, TARGET_DATE);
  const reloadList = await pageApi(page, "/api/spots");
  const eastAfterReload = reloadList.body && reloadList.body.spots ? reloadList.body.spots.find((s) => s.name === EAST_NAME) : null;
  check("edit: after refresh (2026-12-20 re-applied) East balcony's lowered total persists", persisted && postReloadUi.totalMinutes === postEditUi.totalMinutes && postReloadUi.totalMinutes < baselineUi.totalMinutes, { before: baselineUi.totalMinutes, afterSave: postEditUi.totalMinutes, afterReload: postReloadUi.totalMinutes, dateAfterReload });
  check("edit: API after reload confirms saved height 40 and the lowered total", !!eastAfterReload && eastAfterReload.obstructionHeightM === 40 && displayMinutes(postReloadCalc.totalSunMinutes) === postReloadUi.totalMinutes && postReloadCalc.totalSunMinutes < baselineCalc.totalSunMinutes, { height: eastAfterReload ? eastAfterReload.obstructionHeightM : null, apiTotal: postReloadCalc.totalSunMinutes, uiTotal: postReloadUi.totalMinutes });

  // ---- Restore East balcony to its captured baseline through the editor UI ----
  await openEditorFor(page, EAST_NAME);
  await waitEditorOpen(page);
  const heightRestore = await editorEl(page, "editor-height");
  const restoreVal = String(eastSpot.obstructionHeightM);
  const heightShown = await heightRestore.inputValue();
  const pRestoreBefore = await waitForStableText(await editorEl(page, "editor-preview"), { timeout: 9000 });
  await fillField(heightRestore, restoreVal, "editor-height");
  await observePreviewPending(page);
  await waitUntil(async () => {
    const t = norm(await (await editorEl(page, "editor-preview")).innerText().catch(() => ""));
    return !!t && t !== pRestoreBefore && !PENDING_RE.test(t);
  }, { timeout: 9000 });
  const pRestoreAfter = await waitForStableText(await editorEl(page, "editor-preview"), { timeout: 9000 });
  check("restore: editor opened with persisted height 40 and accepts 12", heightShown === "40" && (await heightRestore.inputValue()) === restoreVal, `${heightShown} → ${await heightRestore.inputValue()}; preview "${truncate(pRestoreBefore, 70)}" → "${truncate(pRestoreAfter, 70)}"`);
  const restoreSave = await editorEl(page, "editor-save");
  const restoreSaveEnabled = await waitUntil(async () => !(await restoreSave.isDisabled().catch(() => true)), { timeout: 9000 });
  assertOrThrow(restoreSaveEnabled, "editor-save stayed disabled while restoring East balcony");
  const restorePutP = responsePromise(page, "PUT", (p) => p.startsWith("/api/spots/"));
  await restoreSave.click();
  const restorePut = await restorePutP;
  check("restore: PUT restoring height 12 returned 200", !!restorePut && restorePut.status() === 200, `HTTP ${restorePut ? restorePut.status() : "no response"}`);
  const restoreClosed = await waitUntil(async () => !(await isVisibleQuick(page.locator('[data-testid="spot-editor"]'))), { timeout: 8000 });
  check("restore: editor dialog closes after restoring", restoreClosed);
  await readToast(page);
  await settle(page);
  const restoredOk = await waitUntil(async () => {
    const m = parseDurationMinutes(norm(await page.locator('[data-testid="total-sun"]').first().innerText().catch(() => "")));
    return m === baselineUi.totalMinutes;
  }, { timeout: 9000 });
  await settle(page);
  const restoredUi = await readUi(page, { longestTimeout: 9000 });
  const restoredCalc = await fetchSunSnapshot(page, eastSpot.spotId, TARGET_DATE);
  check("restore: East balcony total returns to the 12 m baseline", restoredOk && restoredUi.totalMinutes === baselineUi.totalMinutes && displayMinutes(restoredCalc.totalSunMinutes) === displayMinutes(baselineCalc.totalSunMinutes), `${postEditUi.totalMinutes} → ${restoredUi.totalMinutes} min (baseline ${baselineUi.totalMinutes})`);

  evidence.values.eastEdit = {
    baseline: { totalText: baselineUi.totalText, totalMinutes: baselineUi.totalMinutes, longestText: baselineUi.longestText, windowsText: baselineUi.windowsText, windowsRows: baselineUi.windowsRows, server: summarizeCalc(baselineCalc) },
    previewBefore: pBefore,
    previewAfter: pAfter,
    previewMinutesBefore: durBefore,
    previewMinutesAfter: durAfter,
    pendingObserved: pending,
    postEdit: { status: postEditUi.status, advice: postEditUi.advice, totalText: postEditUi.totalText, totalMinutes: postEditUi.totalMinutes, longestText: postEditUi.longestText, windowsText: postEditUi.windowsText, windowsRows: postEditUi.windowsRows, dateValue: postEditUi.dateValue },
    postReload: { status: postReloadUi.status, advice: postReloadUi.advice, totalText: postReloadUi.totalText, totalMinutes: postReloadUi.totalMinutes, windowsText: postReloadUi.windowsText, windowsRows: postReloadUi.windowsRows, dateAfterReload },
    restored: { status: restoredUi.status, advice: restoredUi.advice, totalText: restoredUi.totalText, totalMinutes: restoredUi.totalMinutes, windowsText: restoredUi.windowsText, windowsRows: restoredUi.windowsRows },
    savedGeometry: savedGeom,
    editedSpot: { apiPostEdit: summarizeCalc(postEditCalc), apiPostReload: summarizeCalc(postReloadCalc), apiRestored: summarizeCalc(restoredCalc) },
    chartChanged: JSON.stringify(postChartSig) !== JSON.stringify(baselineChartSig),
    timelineChanged: JSON.stringify(postTimelineSig) !== JSON.stringify(baselineTimelineSig),
  };
}

// ---------------------------------------------------------------------------
// Phase: keyboard, accessibility, contrast (evidence-only), reduced motion
// ---------------------------------------------------------------------------
async function phaseA11yKeyboard() {
  const page = desktopPage;
  await dismissOverlays(page);
  try {
    await page.reload({ waitUntil: "domcontentloaded", timeout: 45000 });
  } catch (err) {
    await failureShot(page, "a11y-reload");
    throw err;
  }
  await waitForSpots(page, 30000);
  await setDate(page, TARGET_DATE);
  if (!(await isCardSelected(spotCard(page, EAST_NAME)))) await selectSpot(page, EAST_NAME);
  await settle(page);

  // ---- Contrast (computed colors + effective background + WCAG ratio; evidence only, manually reviewed) ----
  const contrast = await collectContrast(page);
  evidence.a11y.contrast = contrast;
  const measured = contrast.filter((c) => !c.missing);
  const failingAA = measured.filter((c) => !c.meetsAA);
  for (const c of measured) log(`  · contrast ${c.id}: ${c.ratio}:1 (AA ${c.threshold}:1; ${c.largeText ? "large" : "normal"} ${c.fontSize}px/${c.fontWeight}; fg ${c.fg} on ${c.bg} via ${c.bgSource}${c.hasBgImage ? "; background-image present" : ""}) ${c.meetsAA ? "ok" : "BELOW AA"} — "${truncate(c.text, 40)}"`);
  if (failingAA.length) advisory("contrast-below-AA", `${failingAA.length} measured element(s) below WCAG AA (review manually; gradient/background-image cases may not measure accurately): ${failingAA.map((c) => `${c.id} ${c.ratio}:1 < ${c.threshold}:1`).join("; ")}.`);
  for (const c of contrast.filter((c) => c.missing)) advisory("contrast-not-measured", `${c.id} not found or not visible (${c.note}).`);

  // ---- Headings, landmarks, accessible names ----
  const audit = await page.evaluate(() => {
    const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
    const shown = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && parseFloat(cs.opacity || "1") > 0.05;
    };
    const nameOf = (el) => {
      const aria = clean(el.getAttribute("aria-label"));
      if (aria) return aria;
      const lb = (el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean).map((id) => clean((document.getElementById(id) || {}).innerText || "")).filter(Boolean).join(" ");
      if (lb) return lb;
      const t = clean(el.innerText);
      if (t) return t;
      if (el.tagName === "A") {
        const img = el.querySelector("img[alt]");
        if (img && clean(img.alt)) return clean(img.alt);
        const svgT = el.querySelector("svg title");
        if (svgT && clean(svgT.textContent)) return clean(svgT.textContent);
      }
      const title = clean(el.getAttribute("title"));
      if (title) return title;
      return "";
    };
    const controls = [...document.querySelectorAll('button, [role="button"], a[href]')].filter(shown).map((el) => ({ tag: el.tagName.toLowerCase(), testid: el.getAttribute("data-testid"), name: nameOf(el).slice(0, 90) }));
    const headings = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter(shown).map((el) => ({ tag: el.tagName.toLowerCase(), text: clean(el.innerText).slice(0, 100) }));
    return {
      controls,
      headings,
      landmarks: { header: !!document.querySelector('[data-testid="header"], header, [role="banner"]'), main: !!document.querySelector('main, [role="main"]'), nav: !!document.querySelector('nav, [role="navigation"]'), footer: !!document.querySelector('footer, [role="contentinfo"]') },
      mainCount: document.querySelectorAll("main").length,
      imgsWithoutAlt: [...document.querySelectorAll("img")].filter(shown).filter((i) => !i.hasAttribute("alt")).length,
      htmlLang: document.documentElement.lang || "",
      docTitle: document.title,
      svgsWithoutName: [...document.querySelectorAll("svg")].filter(shown).filter((s) => !(s.getAttribute("aria-label") || s.getAttribute("aria-labelledby") || s.querySelector("title") || s.getAttribute("aria-hidden") === "true")).length,
    };
  });
  evidence.a11y.pageAudit = { controlsCount: audit.controls.length, unnamedControls: audit.controls.filter((c) => !c.name), headings: audit.headings, landmarks: audit.landmarks, mainCount: audit.mainCount, imgsWithoutAlt: audit.imgsWithoutAlt, htmlLang: audit.htmlLang, title: audit.docTitle, svgsWithoutName: audit.svgsWithoutName };
  check("a11y: document has a lang attribute and non-empty title", !!audit.htmlLang && audit.docTitle.trim().length > 0, { lang: audit.htmlLang, title: audit.docTitle });
  check("a11y: visible headings include an h1", audit.headings.some((h) => h.tag === "h1") && audit.headings.length >= 2, audit.headings.slice(0, 6));
  check("a11y: every visible button/link has an accessible name", audit.controls.length > 0 && audit.controls.every((c) => c.name.length > 0), { count: audit.controls.length, unnamed: audit.controls.filter((c) => !c.name) });
  check("a11y: header, main and footer landmarks are present", audit.landmarks.header && audit.landmarks.main && audit.landmarks.footer, audit.landmarks);
  check("a11y: every visible image has an alt attribute", audit.imgsWithoutAlt === 0, `imgsWithoutAlt=${audit.imgsWithoutAlt}`);
  if (!audit.landmarks.nav) advisory("a11y-nav-landmark", "No <nav>/role=navigation landmark found (single-screen app; review manually).");
  if (audit.svgsWithoutName > 0) advisory("a11y-unnamed-svgs", `${audit.svgsWithoutName} visible <svg> element(s) lack aria-label/labelledby/<title>/aria-hidden. Decorative svgs should be aria-hidden="true"; informational ones need a name.`);

  // ---- Tab traversal: date controls + add-spot reachable, focus styles recorded ----
  await page.evaluate(() => {
    const a = document.activeElement;
    if (a && a.blur) a.blur();
    window.scrollTo(0, 0);
  });
  const seenKeys = {};
  const tabLog = [];
  for (let i = 0; i < 110; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return { key: null, body: true };
      const own = el.getAttribute("data-testid");
      const closest = el.closest("[data-testid]") ? el.closest("[data-testid]").getAttribute("data-testid") : null;
      const cs = getComputedStyle(el);
      const p = el.parentElement;
      const pcs = p ? getComputedStyle(p) : null;
      const outlineVisible = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth || "0") > 0;
      const shadowVisible = !!cs.boxShadow && cs.boxShadow !== "none" && !/^(rgba?\([^)]*\)\s+)?0px 0px 0px 0px/.test(cs.boxShadow);
      const parentOutlineVisible = !!pcs && pcs.outlineStyle !== "none" && parseFloat(pcs.outlineWidth || "0") > 0;
      return {
        key: own || closest,
        own,
        closest,
        tag: el.tagName.toLowerCase(),
        type: el.getAttribute("type") || null,
        name: (el.getAttribute("aria-label") || (el.innerText || el.value || "")).replace(/\s+/g, " ").trim().slice(0, 50),
        outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`,
        boxShadow: cs.boxShadow,
        parentOutlineVisible,
        focusVisible: !!(outlineVisible || shadowVisible || parentOutlineVisible),
      };
    });
    tabLog.push(info);
    if (info.key && seenKeys[info.key] === undefined) seenKeys[info.key] = i;
    // Keep going until all five header/list controls have been reached in this pass (or the traversal budget is spent),
    // so the recorded order is not an artefact of where the previous mouse interaction left the focus start point.
    if (["date-prev", "date-input", "date-next", "today-button", "add-spot"].every((k) => seenKeys[k] !== undefined)) break;
  }
  evidence.a11y.tabTraversal = { stops: tabLog.length, seenKeys, requiredStops: Object.fromEntries(["date-input", "date-next", "date-prev", "today-button", "add-spot"].filter((k) => seenKeys[k] !== undefined).map((k) => [k, tabLog[seenKeys[k]]])), log: tabLog };
  check("keyboard: Tab traversal reaches the date-input", seenKeys["date-input"] !== undefined, { stops: tabLog.length, seenKeys });
  check("keyboard: Tab traversal reaches add-spot", seenKeys["add-spot"] !== undefined, { stops: tabLog.length, seenKeys });
  for (const key of ["date-input", "add-spot"]) {
    const stop = tabLog[seenKeys[key]];
    if (stop) check(`keyboard: ${key} shows a visible focus indicator when focused`, stop.focusVisible === true, { outline: stop.outline, boxShadow: stop.boxShadow, name: stop.name });
  }
  for (const key of ["date-prev", "date-next", "today-button"]) if (seenKeys[key] === undefined) advisory("keyboard-tab-order", `Tab traversal did not reach ${key} within ${tabLog.length} stops.`);

  // ---- Native button activation with Space and Enter ----
  const dateInput = page.locator('[data-testid="date-input"]').first();
  await setDate(page, TARGET_DATE);
  const beforeNext = await dateInput.inputValue();
  await page.locator('[data-testid="date-next"]').first().focus();
  await page.keyboard.press("Space");
  const advanced = await waitUntil(async () => (await dateInput.inputValue().catch(() => beforeNext)) !== beforeNext, { timeout: 5000 });
  await settle(page);
  const afterNextValue = await dateInput.inputValue();
  check("keyboard: Space activates the date-next button (next day)", advanced && dayDiff(beforeNext, afterNextValue) === 1, `${beforeNext} → ${afterNextValue}`);
  await page.locator('[data-testid="date-prev"]').first().focus();
  await page.keyboard.press("Enter");
  const wentBack = await waitUntil(async () => (await dateInput.inputValue().catch(() => afterNextValue)) !== afterNextValue, { timeout: 5000 });
  await settle(page);
  const afterPrevValue = await dateInput.inputValue();
  check("keyboard: Enter activates the date-prev button (previous day)", wentBack && dayDiff(afterNextValue, afterPrevValue) === -1, `${afterNextValue} → ${afterPrevValue}`);

  // ---- Open the editor with keyboard only (Tab to add-spot, Enter) ----
  const focusKeyOf = () => page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return null;
    return el.getAttribute("data-testid") || (el.closest("[data-testid]") ? el.closest("[data-testid]").getAttribute("data-testid") : null);
  });
  let reached = false;
  for (let i = 0; i < 130; i++) {
    await page.keyboard.press("Tab");
    if ((await focusKeyOf()) === "add-spot") {
      reached = true;
      break;
    }
  }
  check("keyboard: add-spot can be focused via Tab", reached);
  assertOrThrow(reached, "Could not focus add-spot via Tab within 130 stops");
  await page.keyboard.press("Enter");
  const opened = await waitUntil(async () => isVisibleQuick(page.locator('[data-testid="spot-editor"]')), { timeout: 4000 });
  check("keyboard: Enter on add-spot opens the editor dialog", opened);
  assertOrThrow(opened, "Editor dialog did not open after pressing Enter on add-spot");
  await settle(page);

  // ---- Focus trap: 30 Tab presses stay inside the dialog ----
  const trap = { stops: 0, escaped: [], names: [] };
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press("Tab");
    const r = await page.evaluate(() => {
      const el = document.activeElement;
      const dlg = document.querySelector('[data-testid="spot-editor"]');
      if (!dlg) return { inside: false, name: "no-dialog" };
      const inside = el === dlg || dlg.contains(el);
      const name = el ? el.getAttribute("data-testid") || (el.getAttribute("aria-label") || el.innerText || el.tagName || "").replace(/\s+/g, " ").trim().slice(0, 40) : "none";
      return { inside, name };
    });
    trap.stops += 1;
    if (!r.inside) {
      trap.escaped.push({ stop: i + 1, landedOn: r.name });
      if (trap.escaped.length >= 5) break;
    }
    if (!trap.names.includes(r.name)) trap.names.push(r.name);
  }
  evidence.a11y.focusTrap = trap;
  check("keyboard: focus stays trapped inside the editor dialog across 30 Tab presses", trap.escaped.length === 0, trap.escaped.length ? trap.escaped : { stops: trap.stops, visited: trap.names });

  // ---- Form labels & button names inside the open editor ----
  const dialogAudit = await page.evaluate(() => {
    const root = document.querySelector('[data-testid="spot-editor"]');
    if (!root) return null;
    const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
    const controls = [...root.querySelectorAll("input, select, textarea")]
      .map((el) => {
        const type = (el.getAttribute("type") || el.tagName.toLowerCase()).toLowerCase();
        if (type === "hidden") return null;
        const id = el.id || "";
        let labels = [];
        if (id) {
          const esc = window.CSS && CSS.escape ? CSS.escape(id) : id;
          labels = [...document.querySelectorAll(`label[for="${esc}"]`)].map((l) => clean(l.innerText));
        }
        const wrap = el.closest("label");
        if (wrap) labels.push(clean(wrap.innerText));
        const ariaLabel = clean(el.getAttribute("aria-label"));
        const ariaLabelledby = (el.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean).map((i) => clean((document.getElementById(i) || {}).innerText || "")).filter(Boolean).join(" ");
        const fs = el.closest("fieldset");
        const legend = clean((fs ? fs.querySelector("legend") : null)?.innerText || "");
        const label = ariaLabel || ariaLabelledby || labels.filter(Boolean).join(" / ") || legend;
        return {
          testid: el.getAttribute("data-testid") || (el.closest("[data-testid]") ? el.closest("[data-testid]").getAttribute("data-testid") : null) || id || null,
          tag: el.tagName.toLowerCase(),
          type,
          label: label.slice(0, 70),
          labelSource: ariaLabel ? "aria-label" : ariaLabelledby ? "aria-labelledby" : labels.filter(Boolean).length ? "label" : legend ? "legend" : null,
          placeholder: el.getAttribute("placeholder") || null,
        };
      })
      .filter(Boolean);
    const buttons = [...root.querySelectorAll('button, [role="button"]')].map((el) => ({ testid: el.getAttribute("data-testid"), name: clean(el.getAttribute("aria-label") || el.innerText).slice(0, 70) }));
    return { controls, buttons };
  });
  evidence.a11y.editor = dialogAudit;
  const unlabeled = dialogAudit ? dialogAudit.controls.filter((c) => !c.labelSource) : [];
  check("a11y: every editor form control has an accessible label (label / aria-label / aria-labelledby / legend)", !!dialogAudit && dialogAudit.controls.length > 0 && unlabeled.length === 0, { controls: dialogAudit ? dialogAudit.controls.length : 0, unlabeled });
  const unnamedButtons = dialogAudit ? dialogAudit.buttons.filter((b) => !b.name) : [];
  check("a11y: every editor button has an accessible name", !!dialogAudit && dialogAudit.buttons.length > 0 && unnamedButtons.length === 0, { buttons: dialogAudit ? dialogAudit.buttons.length : 0, unnamed: unnamedButtons });

  // ---- Escape closes + focus returns to add-spot ----
  await page.keyboard.press("Escape");
  const closedByEsc = await waitUntil(async () => !(await isVisibleQuick(page.locator('[data-testid="spot-editor"]'))), { timeout: 4000 });
  check("keyboard: Escape closes the editor dialog", closedByEsc);
  const focusReturned = await waitUntil(
    () =>
      page.evaluate(() => {
        const el = document.activeElement;
        return !!(el && el.closest('[data-testid="add-spot"]'));
      }),
    { timeout: 2500 },
  );
  const activeInfo = await page.evaluate(() => {
    const el = document.activeElement;
    return { tag: el ? el.tagName.toLowerCase() : null, testid: el ? el.getAttribute("data-testid") || (el.closest("[data-testid]") ? el.closest("[data-testid]").getAttribute("data-testid") : null) : null, name: el ? (el.getAttribute("aria-label") || el.innerText || "").replace(/\s+/g, " ").trim().slice(0, 50) : null };
  });
  check("keyboard: focus returns to add-spot after Escape closes the dialog", focusReturned, activeInfo);

  // ---- prefers-reduced-motion: today's current marker + any visible running animations ----
  await page.emulateMedia({ reducedMotion: "reduce" });
  await sleep(200);
  const today = todayIST();
  await page.locator('[data-testid="today-button"]').first().click();
  const dateIsToday = await waitUntil(async () => (await page.locator('[data-testid="date-input"]').first().inputValue().catch(() => "")) === today, { timeout: 5000 });
  await settle(page);
  check("today: today-button sets the date to today's date in Asia/Kolkata", dateIsToday, `${await page.locator('[data-testid="date-input"]').first().inputValue()} vs ${today}`);
  const marker = page.locator('[data-testid="current-marker"]').first();
  const markerVisible = await waitUntil(() => isVisibleQuick(marker), { timeout: 8000 });
  check("today: current-marker is visible when viewing today", markerVisible);
  if (markerVisible) {
    const motion = await page.evaluate(() => {
      const parseDurList = (s) =>
        String(s || "")
          .split(",")
          .reduce((mx, raw) => {
            const x = raw.trim();
            const v = parseFloat(x);
            const sec = x.endsWith("ms") ? v / 1000 : v;
            return Math.max(mx, Number.isFinite(sec) ? sec : 0);
          }, 0);
      const shown = (el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && parseFloat(cs.opacity || "1") > 0.05;
      };
      const el = document.querySelector('[data-testid="current-marker"]');
      const cs = el ? getComputedStyle(el) : null;
      const active = [...document.querySelectorAll("body *")]
        .filter(shown)
        .map((e) => ({ e, cs: getComputedStyle(e) }))
        .filter(({ cs: x }) => x.animationName && x.animationName !== "none" && parseDurList(x.animationDuration) > 0.05)
        .map(({ e, cs: x }) => ({ tag: e.tagName.toLowerCase(), testid: e.getAttribute("data-testid") || null, animationName: x.animationName, animationDuration: x.animationDuration }))
        .slice(0, 12);
      return {
        prefersReduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
        marker: el ? { animationName: cs.animationName, animationDuration: cs.animationDuration, animationIterationCount: cs.animationIterationCount, transitionDuration: cs.transitionDuration, transitionProperty: cs.transitionProperty } : null,
        activeLongAnimations: active,
      };
    });
    evidence.a11y.reducedMotion = motion;
    check("a11y: prefers-reduced-motion is emulated as 'reduce'", motion.prefersReduced === true);
    if (motion.marker) {
      const animOk = motion.marker.animationName === "none" || parseDurMax(motion.marker.animationDuration) <= 0.05;
      check("a11y: current-marker animation/transition is suppressed under reduced motion", animOk && parseDurMax(motion.marker.transitionDuration) <= 0.05, motion.marker);
    }
    if (motion.activeLongAnimations.length > 0) advisory("reduced-motion-active-animations", `Visible elements still running CSS animations > 50 ms under prefers-reduced-motion: ${motion.activeLongAnimations.map((a) => `${a.testid || a.tag} (${a.animationName}, ${a.animationDuration})`).join("; ")}.`);
  }
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await setDate(page, TARGET_DATE).catch(() => {});
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  log(`Dhoop live browser QA → ${BASE_URL}`);
  log(`Evidence: ${path.relative(ROOT, RESULTS_JSON)} and ${path.relative(ROOT, QA_SHOTS_DIR)}/qa-evidence.{json,md}`);
  log(`Started: ${STARTED_AT} · today (Asia/Kolkata) at start: ${todayIST()}`);
  for (const dir of [ARTIFACTS_DIR, QA_SHOTS_DIR, SHOTS_DIR]) fs.mkdirSync(dir, { recursive: true });
  try {
    await preflight();
    const exe = pickChrome();
    try {
      browser = exe
        ? await chromium.launch({ executablePath: exe, headless: process.env.QA_HEADFUL !== "1", args: ["--force-color-profile=srgb", "--hide-crash-restore-bubble"] })
        : await chromium.launch({ channel: "chrome", headless: process.env.QA_HEADFUL !== "1", args: ["--force-color-profile=srgb", "--hide-crash-restore-bubble"] });
    } catch (err) {
      throw new Error(`Could not launch system Chrome (tried: ${CHROME_CANDIDATES.join(", ") || "channel chrome"}). Set CHROME_PATH to a Chrome executable. ${err && err.message ? err.message : err}`);
    }
    try {
      evidence.meta.browser = `Chrome ${await browser.version()} (headless: ${process.env.QA_HEADFUL !== "1"})`;
      evidence.meta.chromePath = exe || "channel:chrome";
    } catch {
      /* ignore */
    }
    await phase("desktop-initial", [], phaseDesktopInitial);
    await phase("desktop-winter-compare", ["desktop-initial"], phaseDesktopWinterCompare);
    await phase("date-recalculation", ["desktop-winter-compare"], phaseDateRecalculation);
    await phase("mobile-390", [], phaseMobile390);
    await phase("mobile-360", [], phaseMobile360);
    await phase("add-north-test", ["desktop-winter-compare"], phaseAddNorth);
    await phase("delete-north-test", ["add-north-test"], phaseDeleteNorth);
    await phase("edit-east-balcony", ["desktop-winter-compare"], phaseEditEast);
    await phase("a11y-keyboard", ["desktop-initial"], phaseA11yKeyboard);
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    evidence.phaseErrors.push({ phase: "runner", error: truncate(message, 1500) });
    log(`! runner error: ${message}`);
  } finally {
    // Safety net: always leave the shared live workspace with the two seeded demo spots only —
    // East balcony restored to the exact pre-QA spot object and any "North test" removed.
    try {
      await cleanup();
    } catch (err) {
      evidence.phaseErrors.push({ phase: "cleanup", error: truncate(err && err.message ? err.message : String(err), 1000) });
    }
    for (const c of [mobileContext390, mobileContext360, desktopContext]) {
      try {
        if (c) await c.close();
      } catch {
        /* ignore */
      }
    }
    try {
      if (browser) await browser.close();
    } catch {
      /* ignore */
    }
    finalizeRuntimeErrors();
    try {
      flushEvidence();
      printSummary();
    } catch (err) {
      console.error(`Failed to write evidence: ${err && err.stack ? err.stack : err}`);
      process.exitCode = 1;
    }
    const failedCount = checks.filter((c) => !c.ok).length + evidence.phaseErrors.length;
    process.exitCode = failedCount > 0 ? 1 : 0;
  }
}

main();
