/**
 * Dhoop — clear-sky solar geometry, opposite-wall obstruction model, and
 * deterministic "when is the sun on this spot" advice.
 *
 * The solar position follows the NOAA Solar Calculator equations (Meeus,
 * "Astronomical Algorithms") exactly as frozen in PLAN.md. No refraction,
 * finite solar-disc, or atmospheric corrections are applied.
 *
 * Everything in this module is pure and deterministic: the only clock is the
 * `nowMs` argument, and all calendar-day work happens in the spot's IANA zone
 * through Luxon (never the server/browser zone). No I/O, no network.
 */
import { DateTime, IANAZone } from "luxon";
import { LIMITS } from "../shared/constants";
import type {
  CurrentState,
  SkyState,
  SunCalculation,
  SunCurrent,
  SunInterval,
  SunSkyPoint,
  SunSpotInput,
} from "../shared/types";

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const MINUTE_MS = 60_000;
const SAMPLE_STEP_MS = MINUTE_MS;
const SKY_STEP_MS = 10 * MINUTE_MS;
const REFINE_TOLERANCE_MS = 250;
const MERGE_GAP_MS = 5_000;
const MIN_INTERVAL_MS = MINUTE_MS;
const SOON_MS = 20 * MINUTE_MS;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function mod(value: number, modulus: number): number {
  return ((value % modulus) + modulus) % modulus;
}

/**
 * Wrap any angle in degrees to [-180, 180). 180 becomes -180 and -180 stays
 * -180, so the range is half-open.
 */
export function normalizeDegrees(angleDeg: number): number {
  const wrapped = mod(angleDeg + 180, 360) - 180;
  return wrapped === 180 ? -180 : wrapped;
}

/** Wrap any azimuth in degrees clockwise from true north to [0, 360). */
export function normalizeAzimuthDegrees(angleDeg: number): number {
  return mod(angleDeg, 360);
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function round2(value: number): number {
  return roundTo(value, 2);
}

function round3(value: number): number {
  return roundTo(value, 3);
}

/** Rounded azimuth kept in [0, 360): 359.9996 rounds to 0 rather than 360. */
function roundAzimuth3(value: number): number {
  const rounded = round3(value);
  return rounded >= 360 ? 0 : rounded;
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

/* -------------------------------------------------------------------------- */
/* Solar position (NOAA Solar Calculator / Meeus)                              */
/* -------------------------------------------------------------------------- */

export interface SolarPosition {
  /** Geometric altitude in degrees above the horizon (no refraction). */
  altitudeDeg: number;
  /** Azimuth in degrees clockwise from true north: 0=N, 90=E, 180=S, 270=W. */
  azimuthDeg: number;
}

/**
 * Geometric sun position for an instant and observer.
 *
 * @param unixMillis Unix epoch time in milliseconds.
 * @param lat Observer latitude in degrees, north positive.
 * @param lon Observer longitude in degrees, east positive.
 */
export function solarPosition(unixMillis: number, lat: number, lon: number): SolarPosition {
  const jd = unixMillis / 86_400_000 + 2_440_587.5;
  const t = (jd - 2_451_545) / 36_525;

  // Geometric mean longitude and mean anomaly of the sun (degrees).
  const l0 = mod(280.46646 + t * (36000.76983 + t * 0.0003032), 360);
  const mDeg = 357.52911 + t * (35999.05029 - t * 0.0001537);
  const e = 0.016708634 - t * (0.000042037 + t * 0.0000001267);

  const mRad = mDeg * DEG_TO_RAD;
  const l0Rad = l0 * DEG_TO_RAD;

  // Equation of the centre, true longitude, apparent longitude.
  const c =
    Math.sin(mRad) * (1.914602 - t * (0.004817 + t * 0.000014)) +
    Math.sin(2 * mRad) * (0.019993 - t * 0.000101) +
    Math.sin(3 * mRad) * 0.000289;
  const trueLongitude = l0 + c;
  const omegaDeg = 125.04 - 1934.136 * t;
  const omegaRad = omegaDeg * DEG_TO_RAD;
  const apparentLongitude = trueLongitude - 0.00569 - 0.00478 * Math.sin(omegaRad);

  // Mean and corrected obliquity of the ecliptic.
  const meanObliquity =
    23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const obliquityCorrection = meanObliquity + 0.00256 * Math.cos(omegaRad);
  const obliquityRad = obliquityCorrection * DEG_TO_RAD;

  const declinationRad = Math.asin(
    clamp(
      Math.sin(obliquityRad) * Math.sin(apparentLongitude * DEG_TO_RAD),
      -1,
      1,
    ),
  );
  const declinationDeg = declinationRad * RAD_TO_DEG;

  // Equation of time in minutes.
  const y = Math.tan(obliquityRad / 2) ** 2;
  const equationOfTimeMinutes =
    4 *
    RAD_TO_DEG *
    (y * Math.sin(2 * l0Rad) -
      2 * e * Math.sin(mRad) +
      4 * e * y * Math.sin(mRad) * Math.cos(2 * l0Rad) -
      0.5 * y * y * Math.sin(4 * l0Rad) -
      1.25 * e * e * Math.sin(2 * mRad));

  // UTC time of day as minutes past UTC midnight, including seconds and ms.
  const utc = new Date(unixMillis);
  const minutesUtc =
    utc.getUTCHours() * 60 +
    utc.getUTCMinutes() +
    utc.getUTCSeconds() / 60 +
    utc.getUTCMilliseconds() / 60_000;

  const trueSolarTimeMinutes = mod(minutesUtc + equationOfTimeMinutes + 4 * lon, 1440);
  const hourAngleDeg = normalizeDegrees(trueSolarTimeMinutes / 4 - 180);
  const hourAngleRad = hourAngleDeg * DEG_TO_RAD;
  const latRad = lat * DEG_TO_RAD;

  // Local altitude and azimuth (clockwise from true north).
  const cosZenith =
    Math.sin(latRad) * Math.sin(declinationRad) +
    Math.cos(latRad) * Math.cos(declinationRad) * Math.cos(hourAngleRad);
  const zenithRad = Math.acos(clamp(cosZenith, -1, 1));
  const altitudeDeg = 90 - zenithRad * RAD_TO_DEG;

  const azimuthRad = Math.atan2(
    Math.sin(hourAngleRad),
    Math.cos(hourAngleRad) * Math.sin(latRad) - Math.tan(declinationRad) * Math.cos(latRad),
  );
  const azimuthDeg = mod(azimuthRad * RAD_TO_DEG + 180, 360);

  return { altitudeDeg, azimuthDeg };
}

/* -------------------------------------------------------------------------- */
/* Obstruction and classification                                              */
/* -------------------------------------------------------------------------- */

/**
 * Elevation angle of the top of an opposite wall as seen from the spot:
 * atan2(height, distance) in degrees. A zero-height wall blocks nothing above
 * the horizon (returns +0).
 */
export function obstructionElevationDeg(heightM: number, distanceM: number): number {
  if (heightM === 0) return 0;
  const degrees = Math.atan2(heightM, distanceM) * RAD_TO_DEG;
  return Object.is(degrees, -0) ? 0 : degrees;
}

/**
 * Classify the sun for a spot.
 * - `inFront` is strict: |normalize(azimuth - facing)| < 90.
 * - `isDaylight` is strict: altitude > 0.
 * - `isSunny` is strict: daylight, in front, and altitude > obstruction elevation.
 */
export function classifySun(
  azimuthDeg: number,
  altitudeDeg: number,
  facingAzimuthDeg: number,
  obstructionElevationDeg: number,
): SkyState {
  const isDaylight = altitudeDeg > 0;
  const inFront = Math.abs(normalizeDegrees(azimuthDeg - facingAzimuthDeg)) < 90;
  const isSunny = isDaylight && inFront && altitudeDeg > obstructionElevationDeg;
  return isSunny ? "sun" : isDaylight ? "shade" : "night";
}

function toCurrentState(state: SkyState): CurrentState {
  return state === "night" ? "down" : state;
}

/* -------------------------------------------------------------------------- */
/* Calendar helpers                                                            */
/* -------------------------------------------------------------------------- */

/** True when `zone` is an IANA zone name Luxon/Intl recognises. */
export function isValidIanaZone(zone: string): boolean {
  return typeof zone === "string" && zone.length > 0 && IANAZone.isValidZone(zone);
}

/**
 * Strict YYYY-MM-DD check: exact shape and a real calendar date (no rollover
 * such as 2026-02-30 becoming March 2).
 */
export function isValidDateString(date: string): boolean {
  if (typeof date !== "string" || !DATE_PATTERN.test(date)) return false;
  const parsed = DateTime.fromISO(date, { zone: "utc" });
  return parsed.isValid && parsed.toISODate() === date;
}

/** Today's calendar date (YYYY-MM-DD) in the supplied IANA zone. */
export function todayInZone(timezone: string, nowMs: number): string {
  if (!isValidIanaZone(timezone)) {
    throw new RangeError(`Invalid IANA timezone: ${String(timezone)}`);
  }
  if (typeof nowMs !== "number" || !Number.isFinite(nowMs)) {
    throw new RangeError("nowMs must be a finite Unix timestamp in milliseconds");
  }
  const dt = DateTime.fromMillis(nowMs, { zone: timezone });
  const date = dt.toISODate();
  if (!dt.isValid || date === null) {
    throw new RangeError(`Cannot resolve a local date in timezone ${timezone}`);
  }
  return date;
}

/**
 * Parse the local day [dayStart, nextDayStart) for a calendar date in an IANA
 * zone. DST days naturally come out 23 h or 25 h long.
 */
function localDayBounds(date: string, timezone: string): { startMs: number; endMs: number } {
  const [year, month, day] = date.split("-").map(Number);
  const start = DateTime.fromObject({ year, month, day }, { zone: timezone });
  if (!start.isValid) {
    throw new RangeError(`Cannot resolve ${date} in timezone ${timezone}`);
  }
  const next = start.plus({ days: 1 }).startOf("day");
  if (!next.isValid) {
    throw new RangeError(`Cannot resolve the next local day after ${date} in timezone ${timezone}`);
  }
  const startMs = start.toMillis();
  const endMs = next.toMillis();
  if (!(endMs > startMs)) {
    throw new RangeError(`Degenerate local day for ${date} in timezone ${timezone}`);
  }
  return { startMs, endMs };
}

/* -------------------------------------------------------------------------- */
/* Formatting                                                                  */
/* -------------------------------------------------------------------------- */

/** Local wall-clock time in the spot's zone, e.g. "12:20 PM" (English locale). */
export function formatLocalTime(ms: number, timezone: string): string {
  if (typeof ms !== "number" || !Number.isFinite(ms)) {
    throw new RangeError("ms must be a finite Unix timestamp in milliseconds");
  }
  if (!isValidIanaZone(timezone)) {
    throw new RangeError(`Invalid IANA timezone: ${String(timezone)}`);
  }
  return DateTime.fromMillis(ms, { zone: timezone })
    .setLocale("en-US")
    .toFormat("h:mm a");
}

/**
 * Compact duration: "45 min", "2 h 00 min", "1 h 05 min".
 *
 * Windows are refined geometric estimates, so we round to 0.1 min (6 s) before
 * rounding to whole minutes for display. This keeps sub-second differences
 * between symmetric estimates (e.g. 104.5 vs 104.49 min) from flipping the
 * displayed minute (both show "1 h 45 min"). The numeric `durationMinutes` /
 * `totalSunMinutes` fields remain rounded to 2 decimals.
 */
export function formatDuration(minutes: number): string {
  const safe = Number.isFinite(minutes) && minutes > 0 ? minutes : 0;
  const totalMinutes = Math.round(roundTo(safe, 1));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours} h ${String(mins).padStart(2, "0")} min`;
}

/** Human label for a calendar date, e.g. "Sun, 20 Dec". */
export function formatDayLabel(date: string): string {
  if (!isValidDateString(date)) {
    throw new RangeError(`Invalid date: ${String(date)}`);
  }
  return DateTime.fromISO(date, { zone: "utc" }).setLocale("en-US").toFormat("ccc, d LLL");
}

/* -------------------------------------------------------------------------- */
/* Sampling and refinement                                                     */
/* -------------------------------------------------------------------------- */

interface Sample {
  at: number;
  altitudeDeg: number;
  azimuthDeg: number;
  state: SkyState;
  daylight: boolean;
}

interface Span {
  startMs: number;
  endMs: number;
}

interface StateTransition {
  /** First instant (within REFINE_TOLERANCE_MS) known to be in the new state. */
  at: number;
  from: SkyState;
  to: SkyState;
}

interface Crossing {
  /** First instant known to be past the crossing (within tolerance). */
  at: number;
  /** Phase at `at` (the phase the day moved into). */
  after: string;
}

/**
 * Binary-search the first instant in (t0, t1] whose phase differs from the
 * phase at t0. Precondition: phaseAt(t0) !== phaseAt(t1). The returned instant
 * is at most REFINE_TOLERANCE_MS after the true crossing and is guaranteed to
 * be in the new phase.
 */
function refineCrossing(t0: number, t1: number, phaseAt: (t: number) => string): Crossing {
  const firstPhase = phaseAt(t0);
  let lo = t0;
  let hi = t1;
  while (hi - lo > REFINE_TOLERANCE_MS) {
    const mid = Math.floor((lo + hi) / 2);
    if (phaseAt(mid) === firstPhase) lo = mid;
    else hi = mid;
  }
  return { at: hi, after: phaseAt(hi) };
}

/**
 * Ternary-search the instant of maximum altitude inside a bracket that
 * contains a local maximum (normally the samples on either side of the
 * highest sampled altitude). Returns the midpoint once the bracket is within
 * REFINE_TOLERANCE_MS.
 */
function refineMaximumAltitude(
  loMs: number,
  hiMs: number,
  altitudeAt: (t: number) => number,
): number {
  let lo = loMs;
  let hi = hiMs;
  while (hi - lo > REFINE_TOLERANCE_MS) {
    const third = (hi - lo) / 3;
    const m1 = lo + third;
    const m2 = hi - third;
    if (altitudeAt(m1) < altitudeAt(m2)) lo = m1;
    else hi = m2;
  }
  return Math.round((lo + hi) / 2);
}

function mergeSpans(spans: Span[]): Span[] {
  if (spans.length === 0) return [];
  const merged: Span[] = [{ startMs: spans[0].startMs, endMs: spans[0].endMs }];
  for (let i = 1; i < spans.length; i += 1) {
    const next = spans[i];
    const last = merged[merged.length - 1];
    if (next.startMs - last.endMs < MERGE_GAP_MS) {
      if (next.endMs > last.endMs) last.endMs = next.endMs;
    } else {
      merged.push({ startMs: next.startMs, endMs: next.endMs });
    }
  }
  return merged;
}

function collectStateTransitions(
  samples: Sample[],
  stateAt: (t: number) => SkyState,
  dayStart: number,
  dayEnd: number,
): StateTransition[] {
  const transitions: StateTransition[] = [];
  for (let i = 1; i < samples.length; i += 1) {
    const prev = samples[i - 1];
    const cur = samples[i];
    if (prev.state === cur.state) continue;
    const fromState = prev.state;
    const crossing = refineCrossing(prev.at, cur.at, (t) => {
      return stateAt(t) === fromState ? "from" : "to";
    });
    // Only transitions strictly inside the selected local day count.
    if (crossing.at <= dayStart || crossing.at >= dayEnd) continue;
    transitions.push({ at: crossing.at, from: fromState, to: stateAt(crossing.at) });
  }
  return transitions;
}

/* -------------------------------------------------------------------------- */
/* Validation                                                                  */
/* -------------------------------------------------------------------------- */

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function assertFiniteInRange(
  name: string,
  value: unknown,
  min: number,
  max: number,
): asserts value is number {
  if (!isFiniteNumber(value) || value < min || value > max) {
    throw new RangeError(`${name} must be a finite number between ${min} and ${max}`);
  }
}

function validateSunInput(input: SunSpotInput, date: string, nowMs: number): void {
  if (!isValidDateString(date)) {
    throw new RangeError(`Invalid date "${String(date)}": expected a real calendar date in YYYY-MM-DD format`);
  }
  if (date < LIMITS.MIN_DATE || date > LIMITS.MAX_DATE) {
    throw new RangeError(`Date ${date} is outside the supported range ${LIMITS.MIN_DATE}..${LIMITS.MAX_DATE}`);
  }
  if (input === null || typeof input !== "object") {
    throw new RangeError("input must be a SunSpotInput object");
  }
  if (typeof input.timezone !== "string" || !isValidIanaZone(input.timezone)) {
    throw new RangeError(`Invalid IANA timezone: ${String(input.timezone)}`);
  }
  assertFiniteInRange("latitude", input.latitude, LIMITS.LATITUDE_MIN, LIMITS.LATITUDE_MAX);
  assertFiniteInRange("longitude", input.longitude, LIMITS.LONGITUDE_MIN, LIMITS.LONGITUDE_MAX);
  assertFiniteInRange("facingAzimuthDeg", input.facingAzimuthDeg, LIMITS.FACING_MIN, LIMITS.FACING_MAX);
  assertFiniteInRange("obstructionDistanceM", input.obstructionDistanceM, LIMITS.DISTANCE_MIN, LIMITS.DISTANCE_MAX);
  assertFiniteInRange("obstructionHeightM", input.obstructionHeightM, LIMITS.HEIGHT_MIN, LIMITS.HEIGHT_MAX);
  if (!isFiniteNumber(nowMs)) {
    throw new RangeError("nowMs must be a finite Unix timestamp in milliseconds");
  }
}

/* -------------------------------------------------------------------------- */
/* Main calculation                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Compute everything Dhoop shows for one spot on one local calendar date.
 *
 * @param input Spot fields needed for solar geometry (no name/label).
 * @param date Calendar date YYYY-MM-DD, interpreted in `input.timezone`.
 * @param nowMs Current instant in Unix milliseconds (also pins "today").
 * @throws RangeError for an invalid date, an out-of-range date, an invalid
 * IANA zone, or a numeric value outside its domain.
 */
export function computeSunCalculation(
  input: SunSpotInput,
  date: string,
  nowMs: number,
): SunCalculation {
  validateSunInput(input, date, nowMs);

  const timezone = input.timezone;
  const latitude = input.latitude;
  const longitude = input.longitude;
  const facing = normalizeAzimuthDegrees(input.facingAzimuthDeg);
  const obstruction = obstructionElevationDeg(input.obstructionHeightM, input.obstructionDistanceM);
  const { startMs: dayStart, endMs: dayEnd } = localDayBounds(date, timezone);

  const positionAt = (t: number): SolarPosition => solarPosition(t, latitude, longitude);
  const stateAt = (t: number): SkyState => {
    const position = positionAt(t);
    return classifySun(position.azimuthDeg, position.altitudeDeg, facing, obstruction);
  };
  const daylightAt = (t: number): boolean => positionAt(t).altitudeDeg > 0;

  /* ---- Sample every 60 s across the local day, plus the closing boundary. ---- */
  const samples: Sample[] = [];
  for (let t = dayStart; t < dayEnd; t += SAMPLE_STEP_MS) {
    const position = positionAt(t);
    samples.push({
      at: t,
      altitudeDeg: position.altitudeDeg,
      azimuthDeg: position.azimuthDeg,
      state: classifySun(position.azimuthDeg, position.altitudeDeg, facing, obstruction),
      daylight: position.altitudeDeg > 0,
    });
  }
  {
    const position = positionAt(dayEnd);
    samples.push({
      at: dayEnd,
      altitudeDeg: position.altitudeDeg,
      azimuthDeg: position.azimuthDeg,
      state: classifySun(position.azimuthDeg, position.altitudeDeg, facing, obstruction),
      daylight: position.altitudeDeg > 0,
    });
  }
  /** In-day samples only (the duplicate closing boundary at dayEnd excluded). */
  const gridSamples = samples.slice(0, -1);

  /* ---- Daylight spans, sunrise, sunset (refined to <= 250 ms). ---- */
  let sunriseMs: number | null = null;
  let sunsetMs: number | null = null;
  let daylightMs = 0;
  let daylightOpen: number | null = samples[0].daylight ? dayStart : null;
  for (let i = 1; i < samples.length; i += 1) {
    const prev = samples[i - 1];
    const cur = samples[i];
    if (prev.daylight === cur.daylight) continue;
    const crossing = refineCrossing(prev.at, cur.at, (t) => (daylightAt(t) ? "day" : "night"));
    if (cur.daylight) {
      daylightOpen = crossing.at;
      // First night -> daylight transition inside the local day.
      if (sunriseMs === null) sunriseMs = crossing.at;
    } else {
      if (daylightOpen !== null) {
        daylightMs += crossing.at - daylightOpen;
        daylightOpen = null;
      }
      // First daylight -> night transition in the local day. On high-latitude
      // days that begin in daylight, this sunset can precede the day's first
      // sunrise; recording it keeps the early daylight span discoverable.
      if (sunsetMs === null) sunsetMs = crossing.at;
    }
  }
  if (daylightOpen !== null) daylightMs += dayEnd - daylightOpen;
  const daylightMinutes = round2(daylightMs / MINUTE_MS);

  /* ---- Sunny spans: refine, merge gaps < 5 s, drop spans < 60 s. ---- */
  const rawSunnySpans: Span[] = [];
  {
    let open: number | null = samples[0].state === "sun" ? dayStart : null;
    for (let i = 1; i < samples.length; i += 1) {
      const prev = samples[i - 1];
      const cur = samples[i];
      const wasSunny = prev.state === "sun";
      const isSunny = cur.state === "sun";
      if (wasSunny === isSunny) continue;
      const crossing = refineCrossing(prev.at, cur.at, (t) => (stateAt(t) === "sun" ? "sun" : "not-sun"));
      if (isSunny) {
        open = crossing.at;
      } else if (open !== null) {
        const endMs = Math.min(crossing.at, dayEnd);
        if (endMs > open) rawSunnySpans.push({ startMs: open, endMs });
        open = null;
      }
    }
    if (open !== null && dayEnd > open) rawSunnySpans.push({ startMs: open, endMs: dayEnd });
  }
  const mergedSunSpans = mergeSpans(rawSunnySpans);
  const keptSunSpans = mergedSunSpans.filter((span) => span.endMs - span.startMs >= MIN_INTERVAL_MS);

  const intervals: SunInterval[] = keptSunSpans.map((span) => ({
    start: iso(span.startMs),
    end: iso(span.endMs),
    durationMinutes: round2((span.endMs - span.startMs) / MINUTE_MS),
  }));

  const totalSunMs = keptSunSpans.reduce((sum, span) => sum + (span.endMs - span.startMs), 0);
  const totalSunMinutes = round2(totalSunMs / MINUTE_MS);

  let longestIndex = -1;
  for (let i = 0; i < keptSunSpans.length; i += 1) {
    if (
      longestIndex === -1 ||
      keptSunSpans[i].endMs - keptSunSpans[i].startMs >
        keptSunSpans[longestIndex].endMs - keptSunSpans[longestIndex].startMs
    ) {
      longestIndex = i;
    }
  }
  const longestWindow: SunInterval | null = longestIndex >= 0 ? intervals[longestIndex] : null;

  /* ---- Solar noon: highest geometric altitude, sample + refine to ~1 s. ---- */
  let maxAltitudeIndex = 0;
  for (let i = 1; i < gridSamples.length; i += 1) {
    if (gridSamples[i].altitudeDeg > gridSamples[maxAltitudeIndex].altitudeDeg) {
      maxAltitudeIndex = i;
    }
  }
  const noonLo = maxAltitudeIndex > 0 ? gridSamples[maxAltitudeIndex - 1].at : dayStart;
  const noonHi =
    maxAltitudeIndex < gridSamples.length - 1 ? gridSamples[maxAltitudeIndex + 1].at : dayEnd;
  const solarNoonMs = refineMaximumAltitude(noonLo, noonHi, (t) => positionAt(t).altitudeDeg);

  /* ---- Sky path: every 10 min (start inclusive, < dayEnd) + sunrise/sunset. ---- */
  const skyByInstant = new Map<number, { at: number; altitudeDeg: number; azimuthDeg: number; state: SkyState }>();
  const rememberSky = (t: number): void => {
    if (skyByInstant.has(t)) return;
    const position = positionAt(t);
    skyByInstant.set(t, {
      at: t,
      altitudeDeg: position.altitudeDeg,
      azimuthDeg: position.azimuthDeg,
      state: classifySun(position.azimuthDeg, position.altitudeDeg, facing, obstruction),
    });
  };
  for (let t = dayStart; t < dayEnd; t += SKY_STEP_MS) rememberSky(t);
  if (sunriseMs !== null) rememberSky(sunriseMs);
  if (sunsetMs !== null) rememberSky(sunsetMs);
  const skyPath: SunSkyPoint[] = [...skyByInstant.values()]
    .sort((a, b) => a.at - b.at)
    .map((point) => ({
      at: iso(point.at),
      altitudeDeg: round3(point.altitudeDeg),
      azimuthDeg: roundAzimuth3(point.azimuthDeg),
      state: point.state,
    }));

  /* ---- State transitions, current status, and deterministic advice. ---- */
  const transitions = collectStateTransitions(samples, stateAt, dayStart, dayEnd);
  const isToday = date === todayInZone(timezone, nowMs);
  const dayLabel = formatDayLabel(date);
  const rangeText = (span: Span): string =>
    `${formatLocalTime(span.startMs, timezone)}\u2013${formatLocalTime(span.endMs, timezone)}`;

  let advice: string;
  let current: SunCurrent | null = null;

  // Today's current position is needed both for the status and (when today)
  // for choosing the advice branch even if no kept interval survives.
  let nowPosition: SolarPosition | null = null;
  let nowSky: SkyState | null = null;
  if (isToday) {
    nowPosition = positionAt(nowMs);
    nowSky = classifySun(nowPosition.azimuthDeg, nowPosition.altitudeDeg, facing, obstruction);
  }

  if (keptSunSpans.length === 0 && !(isToday && nowSky === "sun")) {
    // No kept intervals on any day (today, past, or future). The one exception
    // is today while the analytic state is "sun" inside a dropped <60 s sliver:
    // then `current` says sun, so the advice must quote that sunny boundary
    // instead of contradicting it with "No direct sun".
    advice = `No direct sun reaches this spot on ${dayLabel}. Try a south- or west-facing spot or lower the obstruction.`;
  } else if (!isToday || nowSky === null) {
    // Past or future date: best kept window, no "today" wording.
    const bestIndex = longestIndex;
    const best = intervals[bestIndex];
    advice = `Best window on ${dayLabel}: ${rangeText(keptSunSpans[bestIndex])} (${formatDuration(best.durationMinutes)}).`;
  } else if (nowSky === "sun") {
    // Find the sunny segment containing now for its end. Normally it is a kept
    // interval; if now is inside a tiny dropped interval (or a refinement gap)
    // fall back to the underlying sunny span without crashing.
    const containing = keptSunSpans.find((span) => span.startMs <= nowMs && nowMs < span.endMs);
    let endMs: number;
    if (containing) {
      endMs = containing.endMs;
    } else {
      const underlying =
        mergedSunSpans.find((span) => span.startMs <= nowMs && nowMs < span.endMs) ??
        mergedSunSpans.find((span) => span.endMs > nowMs);
      if (underlying) {
        endMs = underlying.endMs;
      } else {
        // A very short sunny sliver can fall entirely between two 60 s samples.
        // It is still "sun" analytically right now, so locate its real end in
        // the next minute instead of falling back to the day boundary.
        endMs = dayEnd;
        let previous = nowMs;
        const lookAheadEnd = Math.min(dayEnd, nowMs + MIN_INTERVAL_MS + SAMPLE_STEP_MS);
        for (let t = nowMs + 250; t < dayEnd && t <= lookAheadEnd; t += 250) {
          if (stateAt(t) !== "sun") {
            endMs = refineCrossing(previous, t, (ms) => (stateAt(ms) === "sun" ? "sun" : "not-sun")).at;
            break;
          }
          previous = t;
        }
      }
    }
    const remainingMs = endMs - nowMs;
    let text = `Sun is on this spot until ${formatLocalTime(endMs, timezone)}. Good time to put clothes out.`;
    if (remainingMs < SOON_MS) {
      const minutesLeft = Math.max(1, Math.ceil(remainingMs / MINUTE_MS));
      text += ` Only ${minutesLeft} min left.`;
    }
    advice = text;
  } else if (nowSky === "shade") {
    const later = keptSunSpans.find((span) => span.startMs >= nowMs);
    if (later) {
      const laterIndex = keptSunSpans.indexOf(later);
      advice = `Shade now. Sun returns at ${formatLocalTime(later.startMs, timezone)} and stays for ${formatDuration(
        intervals[laterIndex].durationMinutes,
      )}.`;
    } else {
      advice = `The sun is blocked for the rest of today. Best window was ${rangeText(
        keptSunSpans[longestIndex],
      )}.`;
    }
  } else {
    // Sun is down (night). Prefer a window that is still to come today.
    const later = keptSunSpans.find((span) => span.startMs >= nowMs);
    if (later) {
      advice = `Sun is down. First sun window: ${rangeText(later)}.`;
    } else {
      // Down after sunset with earlier intervals: best window today.
      advice = `Sun is down. Today\u2019s best window was ${rangeText(keptSunSpans[longestIndex])}.`;
    }
  }

  if (isToday && nowPosition !== null && nowSky !== null) {
    // The next transition must also change the state. Just after a crossing,
    // before the <=250 ms refinement is reached, the recorded crossing can
    // still lie ahead while the analytic state has already changed.
    const transition = transitions.find((tr) => tr.at > nowMs && tr.to !== nowSky) ?? null;
    current = {
      at: iso(nowMs),
      state: toCurrentState(nowSky),
      altitudeDeg: round3(nowPosition.altitudeDeg),
      azimuthDeg: roundAzimuth3(nowPosition.azimuthDeg),
      nextTransitionAt: transition ? iso(transition.at) : null,
      nextTransitionTo: transition ? toCurrentState(transition.to) : null,
      // Same primary string as today's advice.
      message: advice,
    };
  }

  return {
    date,
    timezone,
    computedAt: iso(nowMs),
    sunrise: sunriseMs !== null ? iso(sunriseMs) : null,
    sunset: sunsetMs !== null ? iso(sunsetMs) : null,
    solarNoon: iso(solarNoonMs),
    daylightMinutes,
    obstructionElevationDeg: round3(obstruction),
    intervals,
    totalSunMinutes,
    longestWindow,
    advice,
    skyPath,
    current,
  };
}
