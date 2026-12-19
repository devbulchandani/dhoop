import { describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import { DEMO_SPOTS, LIMITS } from "../shared/constants";
import type { SunCalculation, SunSpotInput } from "../shared/types";
import {
  classifySun,
  computeSunCalculation,
  formatDayLabel,
  formatDuration,
  formatLocalTime,
  isValidDateString,
  isValidIanaZone,
  normalizeDegrees,
  obstructionElevationDeg,
  solarPosition,
  todayInZone,
} from "./solar";

/* -------------------------------------------------------------------------- */
/* Fixtures and helpers                                                        */
/* -------------------------------------------------------------------------- */

const JAIPUR = { latitude: 26.9124, longitude: 75.7873, timezone: "Asia/Kolkata" } as const;
const NEW_YORK = { latitude: 40.7128, longitude: -74.006, timezone: "America/New_York" } as const;
const SYDNEY = { latitude: -33.8688, longitude: 151.2093, timezone: "Australia/Sydney" } as const;
const MUMBAI = { latitude: 19.076, longitude: 72.8777, timezone: "Asia/Kolkata" } as const;

const IST = "Asia/Kolkata";
const EN_DASH = "\u2013";
const CURLY_APOSTROPHE = "\u2019";
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const MINUTE_MS = 60_000;

/** A Jaipur spot: south-facing, 12 m wall at 18 m unless overridden. */
function spot(overrides: Partial<SunSpotInput> = {}): SunSpotInput {
  return {
    ...JAIPUR,
    facingAzimuthDeg: 180,
    obstructionDistanceM: 18,
    obstructionHeightM: 12,
    ...overrides,
  };
}

/** Epoch ms for a local wall-clock time like ("2026-12-20", "10:39") in `zone`. */
function localMs(date: string, time: string, zone = IST): number {
  const dt = DateTime.fromISO(`${date}T${time}:00`, { zone });
  if (!dt.isValid) throw new Error(`Bad local time ${date}T${time} in ${zone}`);
  return dt.toMillis();
}

function dayStartMs(date: string, zone = IST): number {
  return localMs(date, "00:00", zone);
}

function dayEndMs(date: string, zone = IST): number {
  return DateTime.fromISO(date, { zone }).plus({ days: 1 }).startOf("day").toMillis();
}

/** Spot-time text range like "10:39 AM–12:24 PM". */
function rangeText(startMs: number, endMs: number, zone = IST): string {
  return `${formatLocalTime(startMs, zone)}${EN_DASH}${formatLocalTime(endMs, zone)}`;
}

function classifyAt(input: SunSpotInput, t: number): string {
  const position = solarPosition(t, input.latitude, input.longitude);
  return classifySun(
    position.azimuthDeg,
    position.altitudeDeg,
    input.facingAzimuthDeg,
    obstructionElevationDeg(input.obstructionHeightM, input.obstructionDistanceM),
  );
}

/* -------------------------------------------------------------------------- */
/* NOAA position                                                               */
/* -------------------------------------------------------------------------- */

describe("solarPosition (NOAA Solar Calculator / Meeus)", () => {
  const date = "2026-12-21";
  const noonNow = localMs(date, "12:00");

  it("Jaipur winter solstice: solar noon altitude ~39.7°, azimuth near due south", () => {
    const result = computeSunCalculation(
      spot({ facingAzimuthDeg: 180, obstructionHeightM: 0 }),
      date,
      noonNow,
    );
    expect(result.solarNoon).not.toBeNull();
    const noonMs = Date.parse(result.solarNoon!);
    const noon = solarPosition(noonMs, JAIPUR.latitude, JAIPUR.longitude);

    // Test bounds, not hardcoded outputs: 90 - lat + dec ≈ 90 - 26.91 - 23.44.
    expect(noon.altitudeDeg).toBeGreaterThan(39.6);
    expect(noon.altitudeDeg).toBeLessThan(39.9);
    expect(noon.azimuthDeg).toBeGreaterThan(179.5);
    expect(noon.azimuthDeg).toBeLessThan(180.5);

    // It really is the day's maximum geometric altitude.
    const end = dayEndMs(date);
    for (let t = dayStartMs(date); t < end; t += MINUTE_MS) {
      expect(solarPosition(t, JAIPUR.latitude, JAIPUR.longitude).altitudeDeg).toBeLessThanOrEqual(
        noon.altitudeDeg + 0.001,
      );
    }
  });

  it("Jaipur winter solstice: day length ~10.2–10.5 h, sunrise ~07:05–07:25 IST, sunset ~17:25–17:45 IST", () => {
    const result = computeSunCalculation(
      spot({ facingAzimuthDeg: 180, obstructionHeightM: 0 }),
      date,
      noonNow,
    );
    expect(result.sunrise).not.toBeNull();
    expect(result.sunset).not.toBeNull();
    expect(result.sunrise!).toMatch(ISO_UTC);
    expect(result.sunset!).toMatch(ISO_UTC);

    const sunriseMs = Date.parse(result.sunrise!);
    const sunsetMs = Date.parse(result.sunset!);
    expect(sunriseMs).toBeLessThan(sunsetMs);
    expect((sunsetMs - sunriseMs) / (60 * MINUTE_MS)).toBeGreaterThanOrEqual(10.2);
    expect((sunsetMs - sunriseMs) / (60 * MINUTE_MS)).toBeLessThanOrEqual(10.5);
    expect(result.daylightMinutes).toBeGreaterThanOrEqual(10.2 * 60);
    expect(result.daylightMinutes).toBeLessThanOrEqual(10.5 * 60);
    expect(result.daylightMinutes).toBeCloseTo((sunsetMs - sunriseMs) / MINUTE_MS, 1);

    const srLocal = DateTime.fromISO(result.sunrise!, { zone: IST });
    const ssLocal = DateTime.fromISO(result.sunset!, { zone: IST });
    expect(srLocal.isValid).toBe(true);
    expect(ssLocal.isValid).toBe(true);
    expect(srLocal.toMillis()).toBeGreaterThanOrEqual(
      DateTime.fromISO("2026-12-21T07:05:00", { zone: IST }).toMillis(),
    );
    expect(srLocal.toMillis()).toBeLessThanOrEqual(
      DateTime.fromISO("2026-12-21T07:25:00", { zone: IST }).toMillis(),
    );
    expect(ssLocal.toMillis()).toBeGreaterThanOrEqual(
      DateTime.fromISO("2026-12-21T17:25:00", { zone: IST }).toMillis(),
    );
    expect(ssLocal.toMillis()).toBeLessThanOrEqual(
      DateTime.fromISO("2026-12-21T17:45:00", { zone: IST }).toMillis(),
    );
  });

  it("Jaipur 2026-03-20 equinox: noon altitude ~62.5–63.6°, azimuth near 180°", () => {
    const equinoxDate = "2026-03-20";
    const result = computeSunCalculation(
      spot({ facingAzimuthDeg: 180, obstructionHeightM: 12 }),
      equinoxDate,
      localMs(equinoxDate, "12:00"),
    );
    const noon = solarPosition(Date.parse(result.solarNoon!), JAIPUR.latitude, JAIPUR.longitude);
    expect(noon.altitudeDeg).toBeGreaterThan(62.5);
    expect(noon.altitudeDeg).toBeLessThan(63.6);
    expect(noon.azimuthDeg).toBeGreaterThan(179);
    expect(noon.azimuthDeg).toBeLessThan(181);
  });

  it("winter morning is in the southeast quadrant and afternoon in the southwest quadrant", () => {
    const morning = solarPosition(localMs(date, "09:00"), JAIPUR.latitude, JAIPUR.longitude);
    expect(morning.azimuthDeg).toBeGreaterThan(90);
    expect(morning.azimuthDeg).toBeLessThan(180);
    expect(morning.altitudeDeg).toBeGreaterThan(10);
    expect(morning.altitudeDeg).toBeLessThan(30);

    const afternoon = solarPosition(localMs(date, "15:00"), JAIPUR.latitude, JAIPUR.longitude);
    expect(afternoon.azimuthDeg).toBeGreaterThan(180);
    expect(afternoon.azimuthDeg).toBeLessThan(270);
    expect(afternoon.altitudeDeg).toBeGreaterThan(15);
    expect(afternoon.altitudeDeg).toBeLessThan(40);

    // The sun climbs toward the south and keeps warming the west side into the afternoon.
    expect(afternoon.altitudeDeg).toBeGreaterThan(morning.altitudeDeg);
    expect(afternoon.azimuthDeg).toBeGreaterThan(morning.azimuthDeg);
  });

  it("is far below the horizon at local midnight and keeps azimuth in [0, 360)", () => {
    const midnight = solarPosition(localMs(date, "00:00"), JAIPUR.latitude, JAIPUR.longitude);
    expect(midnight.altitudeDeg).toBeLessThan(-60);
    expect(midnight.azimuthDeg).toBeGreaterThanOrEqual(0);
    expect(midnight.azimuthDeg).toBeLessThan(360);
  });

  it("southern hemisphere: Sydney's winter-solstice sun is due north at noon, altitude ~32.7°", () => {
    const sydDate = "2026-06-21";
    const zone = SYDNEY.timezone;
    const northFacing: SunSpotInput = {
      ...SYDNEY,
      facingAzimuthDeg: 0,
      obstructionDistanceM: 18,
      obstructionHeightM: 0,
    };
    const result = computeSunCalculation(northFacing, sydDate, localMs(sydDate, "12:00", zone));
    const noon = solarPosition(Date.parse(result.solarNoon!), SYDNEY.latitude, SYDNEY.longitude);
    expect(noon.altitudeDeg).toBeGreaterThan(32.3);
    expect(noon.altitudeDeg).toBeLessThan(33.0);
    // Azimuth wraps at north: close to 0 (or 360).
    expect(Math.min(noon.azimuthDeg, 360 - noon.azimuthDeg)).toBeLessThan(0.5);

    // North-facing with no obstruction gets all of the winter daylight.
    expect(result.totalSunMinutes).toBeCloseTo(result.daylightMinutes, 1);
    expect(result.daylightMinutes).toBeCloseTo(9.75 * 60, 0);

    // A 12 m wall at 18 m (33.69°) tops the 32.7° winter-noon sun completely.
    const walled = computeSunCalculation(
      { ...northFacing, obstructionHeightM: 12 },
      sydDate,
      localMs(sydDate, "12:00", zone),
    );
    expect(walled.obstructionElevationDeg).toBe(33.69);
    expect(walled.intervals).toEqual([]);
    expect(walled.totalSunMinutes).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* Obstruction helper                                                          */
/* -------------------------------------------------------------------------- */

describe("obstructionElevationDeg", () => {
  it("is atan2(height, distance) in degrees", () => {
    expect(obstructionElevationDeg(12, 18)).toBeCloseTo(
      (Math.atan2(12, 18) * 180) / Math.PI,
      6,
    );
    expect(obstructionElevationDeg(12, 18)).toBeCloseTo(33.6900675, 6);
    expect(obstructionElevationDeg(18, 18)).toBe(45);
    expect(obstructionElevationDeg(1, Math.sqrt(3))).toBeCloseTo(30, 9);
    expect(obstructionElevationDeg(1, 100)).toBeCloseTo(0.5729387, 5);
  });

  it("returns +0 for a zero-height wall", () => {
    for (const distance of [1, 18, 200]) {
      expect(obstructionElevationDeg(0, distance)).toBe(0);
    }
    expect(Object.is(obstructionElevationDeg(0, 18), 0)).toBe(true);
  });

  it("increases with height at fixed distance and decreases with distance at fixed height", () => {
    const heights = [0, 1, 5, 12, 40, 200];
    for (let i = 1; i < heights.length; i += 1) {
      expect(obstructionElevationDeg(heights[i], 18)).toBeGreaterThan(
        obstructionElevationDeg(heights[i - 1], 18),
      );
    }
    const distances = [1, 5, 18, 100, 200];
    for (let i = 1; i < distances.length; i += 1) {
      expect(obstructionElevationDeg(12, distances[i])).toBeLessThan(
        obstructionElevationDeg(12, distances[i - 1]),
      );
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Classification and angle normalization                                      */
/* -------------------------------------------------------------------------- */

describe("classifySun and normalizeDegrees", () => {
  it("returns sun when daylight, in front, and above the obstruction", () => {
    expect(classifySun(180, 40, 180, 30)).toBe("sun");
    expect(classifySun(180, 40, 180, 0)).toBe("sun");
    expect(classifySun(120, 10, 90, 5)).toBe("sun");
  });

  it("uses strict inequalities at every boundary", () => {
    // altitude > obstruction (strict): equal is shade
    expect(classifySun(180, 40, 180, 40)).toBe("shade");
    expect(classifySun(180, 40.0001, 180, 40)).toBe("sun");
    // altitude > 0 (strict): zero is night, even with no obstruction
    expect(classifySun(180, 0, 180, 0)).toBe("night");
    expect(classifySun(180, 0.0001, 180, 0)).toBe("sun");
    expect(classifySun(180, -0.0001, 180, 0)).toBe("night");
    // |normalize(az - facing)| < 90 (strict)
    expect(classifySun(270, 30, 180, 0)).toBe("shade"); // diff 90
    expect(classifySun(269.999, 30, 180, 0)).toBe("sun"); // diff 89.999
    expect(classifySun(90, 30, 180, 0)).toBe("shade"); // diff -90
    expect(classifySun(90.001, 30, 180, 0)).toBe("sun"); // diff -89.999
    expect(classifySun(0, 30, 0, 0)).toBe("sun");
    expect(classifySun(271, 30, 0, 0)).toBe("sun"); // normalize(271) = -89 → in front
    expect(classifySun(269, 30, 0, 0)).toBe("shade"); // normalize(269) = -91 → behind
    // behind the facade is shade, never sun, even high above the wall
    expect(classifySun(0, 80, 180, 0)).toBe("shade");
    expect(classifySun(180, 80, 0, 0)).toBe("shade");
    // night wins regardless of facing or obstruction
    expect(classifySun(180, -5, 180, 0)).toBe("night");
  });

  it("treats facing 360 the same as facing 0 and accepts unnormalized facing values", () => {
    for (const [az, alt] of [
      [10, 30],
      [180, 30],
      [280, 30],
      [90, 30],
      [270, 30],
      [0, 30],
    ] as const) {
      expect(classifySun(az, alt, 360, 10)).toBe(classifySun(az, alt, 0, 10));
      expect(classifySun(az, alt, 720, 10)).toBe(classifySun(az, alt, 0, 10));
      expect(classifySun(az, alt, -360, 10)).toBe(classifySun(az, alt, 0, 10));
    }
  });

  it("normalizeDegrees wraps to the half-open interval [-180, 180)", () => {
    const cases: Array<[number, number]> = [
      [0, 0],
      [15, 15],
      [-15, -15],
      [90, 90],
      [-90, -90],
      [179.999, 179.999],
      [180, -180],
      [-180, -180],
      [181, -179],
      [-181, 179],
      [270, -90],
      [-270, 90],
      [359, -1],
      [-359, 1],
      [360, 0],
      [450, 90],
      [540, -180],
      [-360, 0],
      [-540, -180],
      [720, 0],
      [-720, 0],
      [12345.678, 105.678],
    ];
    for (const [input, expected] of cases) {
      expect(normalizeDegrees(input)).toBeCloseTo(expected, 9);
      const wrapped = normalizeDegrees(input);
      expect(wrapped).toBeGreaterThanOrEqual(-180);
      expect(wrapped).toBeLessThan(180);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Formatting helpers                                                          */
/* -------------------------------------------------------------------------- */

describe("format helpers", () => {
  it("formatLocalTime shows wall-clock time in the requested zone", () => {
    const instant = Date.parse("2026-12-20T06:50:00Z");
    expect(formatLocalTime(instant, "Asia/Kolkata")).toBe("12:20 PM");
    expect(formatLocalTime(instant, "UTC")).toBe("6:50 AM");
    expect(formatLocalTime(instant, "America/New_York")).toBe("1:50 AM");
    expect(formatLocalTime(Date.parse("2026-12-20T00:00:00Z"), "Asia/Kolkata")).toBe("5:30 AM");
    expect(formatLocalTime(Date.parse("2026-12-20T18:30:00Z"), "Asia/Kolkata")).toBe("12:00 AM");
    expect(formatLocalTime(Date.parse("2026-12-20T06:30:00Z"), "Asia/Kolkata")).toBe("12:00 PM");
    expect(formatLocalTime(Date.parse("2026-12-20T07:05:00Z"), "Asia/Kolkata")).toBe("12:35 PM");
  });

  it("formatLocalTime honours DST offsets in the zone", () => {
    // 16:00 UTC is noon in New York in June (EDT, UTC-4) and 11:00 in December (EST, UTC-5).
    expect(formatLocalTime(Date.parse("2026-06-15T16:00:00Z"), "America/New_York")).toBe("12:00 PM");
    expect(formatLocalTime(Date.parse("2026-12-15T17:00:00Z"), "America/New_York")).toBe("12:00 PM");
    expect(formatLocalTime(Date.parse("2026-06-15T16:00:00Z"), "UTC")).toBe("4:00 PM");
    expect(() => formatLocalTime(0, "Mars/Olympus")).toThrow(RangeError);
    expect(() => formatLocalTime(Number.NaN, "UTC")).toThrow(RangeError);
  });

  it("formatDuration uses whole minutes with 'h' and 'min'", () => {
    expect(formatDuration(120)).toBe("2 h 00 min");
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(65)).toBe("1 h 05 min");
    expect(formatDuration(60)).toBe("1 h 00 min");
    expect(formatDuration(59)).toBe("59 min");
    expect(formatDuration(0)).toBe("0 min");
    expect(formatDuration(143.6)).toBe("2 h 24 min");
    expect(formatDuration(45.4)).toBe("45 min");
  });

  it("formatDuration rounds to 0.1 min before whole minutes, so 104.5 and 104.49 agree", () => {
    expect(formatDuration(104.5)).toBe("1 h 45 min");
    expect(formatDuration(104.49)).toBe("1 h 45 min");
    expect(formatDuration(208.99)).toBe("3 h 29 min");
    expect(formatDuration(104.94)).toBe("1 h 45 min");
    expect(formatDuration(59.96)).toBe("1 h 00 min");
  });

  it("formatDayLabel renders English weekday and abbreviated month", () => {
    expect(formatDayLabel("2026-12-20")).toBe("Sun, 20 Dec");
    expect(formatDayLabel("2026-12-21")).toBe("Mon, 21 Dec");
    expect(formatDayLabel("2026-12-22")).toBe("Tue, 22 Dec");
    expect(formatDayLabel("2026-12-19")).toBe("Sat, 19 Dec");
    expect(formatDayLabel("2026-03-05")).toBe("Thu, 5 Mar");
    expect(formatDayLabel("2028-02-29")).toBe("Tue, 29 Feb");
    expect(() => formatDayLabel("2026-02-30")).toThrow(RangeError);
    expect(() => formatDayLabel("20-12-2026")).toThrow(RangeError);
  });
});

/* -------------------------------------------------------------------------- */
/* Zone/date validity and todayInZone                                          */
/* -------------------------------------------------------------------------- */

describe("isValidIanaZone, isValidDateString, todayInZone", () => {
  it("isValidIanaZone accepts real zones and rejects junk", () => {
    for (const zone of [
      "Asia/Kolkata",
      "America/New_York",
      "Australia/Sydney",
      "UTC",
      "Pacific/Kiritimati",
      "Asia/Calcutta",
    ]) {
      expect(isValidIanaZone(zone), zone).toBe(true);
    }
    for (const zone of [
      "",
      "Mars/Olympus",
      "Not/A_Zone",
      "Europe/Atlantis",
      "Asia/Kolkata ",
      "Asia/Kolkata\n",
      "Asia/Kolkata ",
      "GMT+5:30",
      "GMT+5:30-fake",
      "UTC+5:30",
      "IST ",
    ]) {
      expect(isValidIanaZone(zone), JSON.stringify(zone)).toBe(false);
    }
    expect(isValidIanaZone(null as unknown as string)).toBe(false);
    expect(isValidIanaZone(undefined as unknown as string)).toBe(false);
  });

  it("isValidDateString accepts strict, real calendar dates only", () => {
    for (const date of [
      "2025-01-01",
      "2026-12-20",
      "2026-02-28",
      "2028-02-29",
      "2028-12-31",
      "2026-04-30",
    ]) {
      expect(isValidDateString(date), date).toBe(true);
    }
    for (const date of [
      "2026-02-30",
      "2026-02-29",
      "2026-13-01",
      "2026-00-10",
      "2026-12-32",
      "2026-04-31",
      "2026-1-01",
      "2026-01-1",
      "26-12-20",
      "20-12-2026",
      "2026/12/20",
      "2026-12-20T00:00:00Z",
      " 2026-12-20",
      "2026-12-20 ",
      "2026-12-20\n",
      "abcd-ef-gh",
      "",
    ]) {
      expect(isValidDateString(date), JSON.stringify(date)).toBe(false);
    }
    expect(isValidDateString(null as unknown as string)).toBe(false);
    expect(isValidDateString(undefined as unknown as string)).toBe(false);
    expect(isValidDateString(20261220 as unknown as string)).toBe(false);
  });

  it("todayInZone returns the calendar date in the requested zone", () => {
    const instant = Date.parse("2026-12-20T20:00:00Z");
    expect(todayInZone("Asia/Kolkata", instant)).toBe("2026-12-21"); // 01:30 IST
    expect(todayInZone("America/New_York", instant)).toBe("2026-12-20"); // 15:00 EST
    expect(todayInZone("UTC", instant)).toBe("2026-12-20");
    expect(todayInZone("Pacific/Kiritimati", instant)).toBe("2026-12-21"); // UTC+14 → 10:00
    expect(todayInZone("Australia/Sydney", instant)).toBe("2026-12-21"); // AEDT (UTC+11)

    // Midnight in India is 18:30 UTC.
    expect(todayInZone("Asia/Kolkata", Date.parse("2026-12-20T18:29:59Z"))).toBe("2026-12-20");
    expect(todayInZone("Asia/Kolkata", Date.parse("2026-12-20T18:30:00Z"))).toBe("2026-12-21");
    // The same UTC instant is still the previous afternoon in New York.
    expect(todayInZone("America/New_York", Date.parse("2026-12-21T02:00:00Z"))).toBe("2026-12-20");
  });

  it("todayInZone rejects invalid zones and non-finite instants", () => {
    expect(() => todayInZone("Mars/Olympus", Date.parse("2026-12-20T20:00:00Z"))).toThrow(RangeError);
    expect(() => todayInZone("", Date.parse("2026-12-20T20:00:00Z"))).toThrow(RangeError);
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => todayInZone("Asia/Kolkata", bad)).toThrow(RangeError);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Input validation                                                            */
/* -------------------------------------------------------------------------- */

describe("computeSunCalculation input validation", () => {
  const nowMs = localMs("2026-12-20", "12:00");

  it("rejects invalid dates with RangeError", () => {
    for (const bad of [
      "2026-02-30",
      "2026-02-29",
      "2026-13-01",
      "2026-1-1",
      "20-12-2026",
      "2026-12-20T00:00:00Z",
      " 2026-12-20",
      "",
      "not-a-date",
    ]) {
      expect(() => computeSunCalculation(spot(), bad, nowMs), bad).toThrow(RangeError);
    }
    expect(() => computeSunCalculation(spot(), null as unknown as string, nowMs)).toThrow(RangeError);
  });

  it("rejects invalid time zones with RangeError", () => {
    for (const timezone of ["", "Mars/Olympus", "Not/A_Zone", "Asia/Kolkata ", "IST "]) {
      expect(
        () => computeSunCalculation(spot({ timezone }), "2026-12-20", nowMs),
        JSON.stringify(timezone),
      ).toThrow(RangeError);
    }
  });

  it("rejects non-finite nowMs with RangeError", () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => computeSunCalculation(spot(), "2026-12-20", bad)).toThrow(RangeError);
    }
  });

  const invalidNumericCases: Array<[string, Partial<SunSpotInput>]> = [
    ["latitude > 90", { latitude: 90.0001 }],
    ["latitude < -90", { latitude: -90.0001 }],
    ["latitude NaN", { latitude: Number.NaN }],
    ["latitude Infinity", { latitude: Number.POSITIVE_INFINITY }],
    ["latitude non-number", { latitude: "26.9" as unknown as number }],
    ["longitude > 180", { longitude: 180.0001 }],
    ["longitude < -180", { longitude: -180.0001 }],
    ["longitude NaN", { longitude: Number.NaN }],
    ["longitude -Infinity", { longitude: Number.NEGATIVE_INFINITY }],
    ["facing < 0", { facingAzimuthDeg: -0.001 }],
    ["facing > 360", { facingAzimuthDeg: 360.001 }],
    ["facing NaN", { facingAzimuthDeg: Number.NaN }],
    ["facing Infinity", { facingAzimuthDeg: Number.POSITIVE_INFINITY }],
    ["distance 0", { obstructionDistanceM: 0 }],
    ["distance < 1", { obstructionDistanceM: 0.999 }],
    ["distance > 200", { obstructionDistanceM: 200.001 }],
    ["distance NaN", { obstructionDistanceM: Number.NaN }],
    ["distance Infinity", { obstructionDistanceM: Number.POSITIVE_INFINITY }],
    ["height < 0", { obstructionHeightM: -0.001 }],
    ["height > 200", { obstructionHeightM: 200.001 }],
    ["height NaN", { obstructionHeightM: Number.NaN }],
    ["height Infinity", { obstructionHeightM: Number.POSITIVE_INFINITY }],
  ];

  it.each(invalidNumericCases)("rejects out-of-domain numeric input: %s", (_label, overrides) => {
    expect(() => computeSunCalculation(spot(overrides), "2026-12-20", nowMs)).toThrow(RangeError);
  });

  it("rejects a missing/non-object input with RangeError", () => {
    expect(() =>
      computeSunCalculation(null as unknown as SunSpotInput, "2026-12-20", nowMs),
    ).toThrow(RangeError);
  });

  it("accepts inclusive domain boundaries (poles, antimeridian, facing 360, 200 m limits)", () => {
    const extremes = computeSunCalculation(
      spot({
        latitude: 90,
        longitude: 180,
        facingAzimuthDeg: 360,
        obstructionDistanceM: 200,
        obstructionHeightM: 0,
      }),
      "2026-03-20",
      localMs("2026-03-20", "12:00"),
    );
    expect(extremes.date).toBe("2026-03-20");
    expect(extremes.obstructionElevationDeg).toBe(0);
    expect(Number.isFinite(extremes.totalSunMinutes)).toBe(true);
    expect(extremes.skyPath.length).toBeGreaterThan(0);
    expect(extremes.solarNoon).not.toBeNull();

    const other = computeSunCalculation(
      spot({
        latitude: -90,
        longitude: -180,
        facingAzimuthDeg: 0,
        obstructionDistanceM: 200,
        obstructionHeightM: 200,
      }),
      "2026-12-20",
      nowMs,
    );
    expect(other.date).toBe("2026-12-20");
    expect(other.obstructionElevationDeg).toBeCloseTo(45, 6);
  });

  it("treats facing 360 exactly like facing 0", () => {
    const at360 = computeSunCalculation(spot({ facingAzimuthDeg: 360 }), "2026-12-20", nowMs);
    const at0 = computeSunCalculation(spot({ facingAzimuthDeg: 0 }), "2026-12-20", nowMs);
    expect(at360).toEqual(at0);
    expect(at360.totalSunMinutes).toBe(0); // December: the sun never reaches a north-facing facade in Jaipur
    const at360East = computeSunCalculation(spot({ facingAzimuthDeg: 360 }), "2026-06-21", nowMs);
    const at0East = computeSunCalculation(spot({ facingAzimuthDeg: 0 }), "2026-06-21", nowMs);
    expect(at360East).toEqual(at0East);
  });
});

/* -------------------------------------------------------------------------- */
/* Orientation and obstruction on the winter solstice                          */
/* -------------------------------------------------------------------------- */

describe("Jaipur orientation and obstruction (winter solstice)", () => {
  const date = "2026-12-21";
  const nowMs = localMs(date, "12:00");

  it("south-facing 180° with height 0 gets all daylight", () => {
    const south = computeSunCalculation(
      spot({ facingAzimuthDeg: 180, obstructionHeightM: 0 }),
      date,
      nowMs,
    );
    expect(south.intervals).toHaveLength(1);
    expect(south.totalSunMinutes).toBeCloseTo(south.daylightMinutes, 1);
    expect(Math.abs(south.totalSunMinutes - south.daylightMinutes)).toBeLessThanOrEqual(0.02);
    // Its single window is exactly sunrise → sunset.
    expect(Math.abs(Date.parse(south.intervals[0].start) - Date.parse(south.sunrise!))).toBeLessThanOrEqual(
      1000,
    );
    expect(Math.abs(Date.parse(south.intervals[0].end) - Date.parse(south.sunset!))).toBeLessThanOrEqual(
      1000,
    );
    expect(south.solarNoon).not.toBeNull();
    expect(Date.parse(south.solarNoon!)).toBeGreaterThan(Date.parse(south.sunrise!));
    expect(Date.parse(south.solarNoon!)).toBeLessThan(Date.parse(south.sunset!));
  });

  it("north-facing 0° gets 0 minutes even though the sun is up", () => {
    const north = computeSunCalculation(
      spot({ facingAzimuthDeg: 0, obstructionHeightM: 0 }),
      date,
      nowMs,
    );
    expect(north.intervals).toEqual([]);
    expect(north.totalSunMinutes).toBe(0);
    expect(north.longestWindow).toBeNull();
    expect(north.daylightMinutes).toBeGreaterThan(600);
    expect(north.sunrise).not.toBeNull();
    // At noon the sun is up but behind the north-facing facade: shade, not night.
    expect(north.current).not.toBeNull();
    expect(north.current!.state).toBe("shade");
    expect(north.advice).toMatch(/^No direct sun reaches this spot on Mon, 21 Dec\. /);
    expect(north.current!.message).toBe(north.advice);
  });

  it("east-facing 90° windows end by solar noon; west-facing 270° windows start at/after it", () => {
    const horizonSouth = computeSunCalculation(
      spot({ facingAzimuthDeg: 180, obstructionHeightM: 0 }),
      date,
      nowMs,
    );
    const noonMs = Date.parse(horizonSouth.solarNoon!);
    const east = computeSunCalculation(
      spot({ facingAzimuthDeg: 90, obstructionHeightM: 0 }),
      date,
      nowMs,
    );
    const west = computeSunCalculation(
      spot({ facingAzimuthDeg: 270, obstructionHeightM: 0 }),
      date,
      nowMs,
    );
    expect(east.intervals).toHaveLength(1);
    expect(west.intervals).toHaveLength(1);
    const eastIv = east.intervals[0];
    const westIv = west.intervals[0];
    // Refined crossings land within a few seconds of the meridian transit
    // (max altitude); allow 2 s for the tiny altitude-max vs az=180° offset.
    expect(Date.parse(eastIv.end)).toBeLessThanOrEqual(noonMs + 2000);
    expect(Date.parse(westIv.start)).toBeGreaterThanOrEqual(noonMs - 2000);
    expect(Math.abs(Date.parse(eastIv.end) - noonMs)).toBeLessThanOrEqual(2000);
    expect(Math.abs(Date.parse(westIv.start) - noonMs)).toBeLessThanOrEqual(2000);
    // East starts at sunrise, West runs to sunset.
    expect(Math.abs(Date.parse(eastIv.start) - Date.parse(horizonSouth.sunrise!))).toBeLessThanOrEqual(
      1000,
    );
    expect(Math.abs(Date.parse(westIv.end) - Date.parse(horizonSouth.sunset!))).toBeLessThanOrEqual(
      1000,
    );
    // Each side sees about half of the daylight; together they cover the day.
    for (const total of [east.totalSunMinutes, west.totalSunMinutes]) {
      expect(total).toBeGreaterThan(horizonSouth.daylightMinutes * 0.45);
      expect(total).toBeLessThan(horizonSouth.daylightMinutes * 0.55);
    }
    expect(
      Math.abs(east.totalSunMinutes + west.totalSunMinutes - horizonSouth.daylightMinutes),
    ).toBeLessThanOrEqual(0.2);
  });

  it("east-facing and west-facing windows with the 12 m wall meet at the noon meridian crossing", () => {
    const east = computeSunCalculation(
      spot({ facingAzimuthDeg: 90, obstructionHeightM: 12 }),
      date,
      nowMs,
    );
    const west = computeSunCalculation(
      spot({ facingAzimuthDeg: 270, obstructionHeightM: 12 }),
      date,
      nowMs,
    );
    expect(east.intervals.length).toBeGreaterThan(0);
    expect(west.intervals.length).toBeGreaterThan(0);
    for (const iv of east.intervals) {
      expect(Date.parse(iv.end)).toBeLessThanOrEqual(Date.parse(east.solarNoon!) + 2000);
    }
    for (const iv of west.intervals) {
      expect(Date.parse(iv.start)).toBeGreaterThanOrEqual(Date.parse(west.solarNoon!) - 2000);
    }
    // Same az=180° crossing refined from both sides: identical boundary instant.
    expect(east.intervals[east.intervals.length - 1].end).toBe(west.intervals[0].start);
    expect(Date.parse(east.intervals[0].start)).toBeGreaterThan(Date.parse(east.sunrise!));
    expect(Date.parse(west.intervals[west.intervals.length - 1].end)).toBeLessThan(Date.parse(west.sunset!));
    // The wall is 33.69° high; only higher-altitude noon sun gets over it.
    expect(east.obstructionElevationDeg).toBe(33.69);
    expect(east.totalSunMinutes).toBeLessThan(east.daylightMinutes * 0.3);
  });

  it("southern-hemisphere-style 180° symmetry does not leak: the sun is in front for a south facade all day here", () => {
    // Sanity check that the azimuth formula puts the December noon sun south (180°),
    // so a south facade faces it directly for the entire daylight period.
    const south = computeSunCalculation(
      spot({ facingAzimuthDeg: 180, obstructionHeightM: 0 }),
      date,
      nowMs,
    );
    for (const point of south.skyPath) {
      const azimuth = point.azimuthDeg;
      expect(azimuth).toBeGreaterThan(0);
      expect(azimuth).toBeLessThan(360);
      if (point.state !== "night") {
        // Every daytime sky point's raw azimuth is within the south facade's 180° front.
        const raw = solarPosition(Date.parse(point.at), JAIPUR.latitude, JAIPUR.longitude);
        expect(Math.abs(normalizeDegrees(raw.azimuthDeg - 180))).toBeLessThan(90);
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Structural integrity of intervals, sky path, sunrise/sunset, solar noon     */
/* -------------------------------------------------------------------------- */

/**
 * Asserts every structural invariant the API contract freezes for a chosen
 * calculation (with nowMs at local noon on the selected date) and returns it.
 */
function expectValidCalculation(input: SunSpotInput, date: string): SunCalculation {
  const zone = input.timezone;
  const first = dayStartMs(date, zone);
  const end = dayEndMs(date, zone);
  const nowMs = localMs(date, "12:00", zone);
  const result = computeSunCalculation(input, date, nowMs);

  expect(result.date).toBe(date);
  expect(result.timezone).toBe(zone);
  expect(result.computedAt).toBe(new Date(nowMs).toISOString());
  expect(result.computedAt).toMatch(ISO_UTC);
  expect(result.obstructionElevationDeg).toBe(
    Math.round(obstructionElevationDeg(input.obstructionHeightM, input.obstructionDistanceM) * 1000) / 1000,
  );

  /* ---- current: shape, rounding, next-transition sanity ---- */
  expect(result.current).not.toBeNull();
  const current = result.current!;
  expect(current.at).toBe(new Date(nowMs).toISOString());
  expect(current.at).toMatch(ISO_UTC);
  expect(["sun", "shade", "down"]).toContain(current.state);
  expect(current.message).toBe(result.advice);
  expect(current.message.length).toBeGreaterThan(0);
  expect(current.altitudeDeg).toBe(Math.round(current.altitudeDeg * 1000) / 1000);
  expect(current.azimuthDeg).toBe(Math.round(current.azimuthDeg * 1000) / 1000);
  expect(current.azimuthDeg).toBeGreaterThanOrEqual(0);
  expect(current.azimuthDeg).toBeLessThan(360);
  if (current.nextTransitionAt === null) {
    expect(current.nextTransitionTo).toBeNull();
  } else {
    expect(current.nextTransitionAt).toMatch(ISO_UTC);
    const transitionMs = Date.parse(current.nextTransitionAt);
    expect(transitionMs).toBeGreaterThan(nowMs); // strictly after now
    expect(transitionMs).toBeLessThan(end); // strictly inside the selected local day
    expect(["sun", "shade", "down"]).toContain(current.nextTransitionTo);
  }

  /* ---- intervals: sorted, non-overlapping, in-day, >= 60 s ---- */
  let previousEnd = Number.NEGATIVE_INFINITY;
  let rawSumMinutes = 0;
  for (const iv of result.intervals) {
    expect(iv.start).toMatch(ISO_UTC);
    expect(iv.end).toMatch(ISO_UTC);
    const startMs = Date.parse(iv.start);
    const endMs = Date.parse(iv.end);
    expect(startMs).toBeLessThan(endMs);
    expect(startMs).toBeGreaterThanOrEqual(first);
    expect(endMs).toBeLessThanOrEqual(end);
    expect(startMs).toBeGreaterThanOrEqual(previousEnd); // sorted, non-overlapping
    expect(endMs - startMs).toBeGreaterThanOrEqual(60_000); // no kept interval < 60 s
    expect(iv.durationMinutes).toBeCloseTo((endMs - startMs) / MINUTE_MS, 2);
    expect(iv.durationMinutes).toBeGreaterThanOrEqual(1);
    rawSumMinutes += (endMs - startMs) / MINUTE_MS;
    previousEnd = endMs;
  }
  expect(Math.abs(result.totalSunMinutes - rawSumMinutes)).toBeLessThanOrEqual(0.02);
  expect(result.totalSunMinutes).toBeCloseTo(rawSumMinutes, 1);

  if (result.intervals.length === 0) {
    expect(result.totalSunMinutes).toBe(0);
    expect(result.longestWindow).toBeNull();
  } else {
    const rawDurations = result.intervals.map((iv) => Date.parse(iv.end) - Date.parse(iv.start));
    const maxDuration = Math.max(...rawDurations);
    // Ties go to the earliest interval; indexOf finds the first maximum.
    const expectedBest = result.intervals[rawDurations.indexOf(maxDuration)];
    expect(result.longestWindow).toEqual(expectedBest);
    expect(result.longestWindow).not.toBeNull();
    expect(result.longestWindow!.durationMinutes).toBeCloseTo(maxDuration / MINUTE_MS, 2);
    expect(result.totalSunMinutes).toBeGreaterThanOrEqual(result.longestWindow!.durationMinutes - 0.02);
  }

  /* ---- skyPath: 10-min grid + sunrise/sunset, deduped, chronological, rounded ---- */
  expect(result.skyPath.length).toBeGreaterThan(0);
  const skyInstants = result.skyPath.map((point) => Date.parse(point.at));
  expect(skyInstants[0]).toBe(first); // start inclusive
  const skySet = new Set<number>();
  for (let i = 0; i < result.skyPath.length; i += 1) {
    const point = result.skyPath[i];
    const t = skyInstants[i];
    expect(point.at).toMatch(ISO_UTC);
    expect(t).toBeGreaterThanOrEqual(first);
    expect(t).toBeLessThan(end); // dayEnd exclusive
    if (i > 0) expect(t).toBeGreaterThan(skyInstants[i - 1]); // chronological, deduplicated
    expect(skySet.has(t)).toBe(false);
    skySet.add(t);

    // Angles rounded consistently to 3 decimals and kept in range.
    expect(point.altitudeDeg).toBe(Math.round(point.altitudeDeg * 1000) / 1000);
    expect(point.azimuthDeg).toBe(Math.round(point.azimuthDeg * 1000) / 1000);
    expect(point.altitudeDeg).toBeGreaterThanOrEqual(-90);
    expect(point.altitudeDeg).toBeLessThanOrEqual(90);
    expect(point.azimuthDeg).toBeGreaterThanOrEqual(0);
    expect(point.azimuthDeg).toBeLessThan(360);

    // State matches the analytic classification at that instant.
    expect(point.state).toBe(classifyAt(input, t));
  }

  let gridCount = 0;
  for (let t = first; t < end; t += 600_000) {
    expect(skySet.has(t)).toBe(true); // every 10 min from local midnight
    gridCount += 1;
  }
  let expectedSkyLength = gridCount;
  for (const event of [result.sunrise, result.sunset]) {
    if (event === null) continue;
    const t = Date.parse(event);
    expect(t).toBeGreaterThan(first);
    expect(t).toBeLessThan(end);
    expect(skySet.has(t)).toBe(true); // exact sunrise/sunset instant is present
    if ((t - first) % 600_000 !== 0) expectedSkyLength += 1;
  }
  expect(result.skyPath.length).toBe(expectedSkyLength);
  expect(gridCount).toBeGreaterThanOrEqual(138); // ≥ 23 h local day

  /* ---- sunrise / sunset / daylight ---- */
  if (result.sunrise !== null) {
    expect(result.sunrise).toMatch(ISO_UTC);
    const sunriseMs = Date.parse(result.sunrise);
    expect(sunriseMs).toBeGreaterThan(first);
    expect(sunriseMs).toBeLessThan(end);
    // Refined crossing: 2 s before is night, at the returned instant it is day.
    expect(solarPosition(sunriseMs - 2000, input.latitude, input.longitude).altitudeDeg).toBeLessThanOrEqual(0);
    expect(solarPosition(sunriseMs, input.latitude, input.longitude).altitudeDeg).toBeGreaterThan(0);
  }
  if (result.sunset !== null) {
    expect(result.sunset).toMatch(ISO_UTC);
    const sunsetMs = Date.parse(result.sunset);
    expect(sunsetMs).toBeGreaterThan(first);
    expect(sunsetMs).toBeLessThan(end);
    expect(solarPosition(sunsetMs - 2000, input.latitude, input.longitude).altitudeDeg).toBeGreaterThan(0);
    expect(solarPosition(sunsetMs, input.latitude, input.longitude).altitudeDeg).toBeLessThanOrEqual(0);
  }
  expect(result.daylightMinutes).toBeGreaterThanOrEqual(0);
  expect(result.daylightMinutes).toBeLessThanOrEqual(24 * 60 + 1);
  if (result.sunrise !== null && result.sunset !== null) {
    const sunriseMs = Date.parse(result.sunrise);
    const sunsetMs = Date.parse(result.sunset);
    expect(sunriseMs).toBeLessThan(sunsetMs);
    // One daylight span in all mid-latitude test cases: sunrise → sunset.
    expect(result.daylightMinutes).toBeCloseTo((sunsetMs - sunriseMs) / MINUTE_MS, 1);
  }

  /* ---- solar noon: highest altitude, refined ---- */
  expect(result.solarNoon).not.toBeNull();
  expect(result.solarNoon!).toMatch(ISO_UTC);
  const noonMs = Date.parse(result.solarNoon!);
  expect(noonMs).toBeGreaterThanOrEqual(first);
  expect(noonMs).toBeLessThanOrEqual(end);
  const noonAltitude = solarPosition(noonMs, input.latitude, input.longitude).altitudeDeg;
  for (const delta of [-5000, 5000]) {
    const neighbour = noonMs + delta;
    if (neighbour > first && neighbour < end) {
      expect(
        solarPosition(neighbour, input.latitude, input.longitude).altitudeDeg,
      ).toBeLessThanOrEqual(noonAltitude + 1e-7);
    }
  }

  return result;
}

describe("interval, skyPath, sunrise/sunset and solar-noon integrity", () => {
  const cases: Array<{ label: string; input: SunSpotInput; date: string }> = [
    {
      label: "Jaipur winter solstice, south-facing wall",
      input: spot({ facingAzimuthDeg: 180, obstructionHeightM: 12 }),
      date: "2026-12-21",
    },
    {
      label: "Jaipur winter solstice, east-facing wall",
      input: spot({ facingAzimuthDeg: 90, obstructionHeightM: 12 }),
      date: "2026-12-21",
    },
    {
      label: "Jaipur winter solstice, west-facing wall",
      input: spot({ facingAzimuthDeg: 270, obstructionHeightM: 12 }),
      date: "2026-12-21",
    },
    {
      label: "Jaipur winter solstice, north-facing horizon",
      input: spot({ facingAzimuthDeg: 0, obstructionHeightM: 0 }),
      date: "2026-12-21",
    },
    {
      label: "Jaipur summer solstice, south-facing wall",
      input: spot({ facingAzimuthDeg: 180, obstructionHeightM: 12 }),
      date: "2026-06-21",
    },
    {
      label: "Jaipur summer solstice, east-facing horizon",
      input: spot({ facingAzimuthDeg: 90, obstructionHeightM: 0 }),
      date: "2026-06-21",
    },
    {
      label: "Jaipur equinox, south-facing wall",
      input: spot({ facingAzimuthDeg: 180, obstructionHeightM: 12 }),
      date: "2026-03-20",
    },
    {
      label: "New York June, south-facing wall",
      input: spot({ ...NEW_YORK, facingAzimuthDeg: 180, obstructionHeightM: 8, obstructionDistanceM: 20 }),
      date: "2026-06-15",
    },
    {
      label: "New York December, south-facing wall",
      input: spot({ ...NEW_YORK, facingAzimuthDeg: 180, obstructionHeightM: 8, obstructionDistanceM: 20 }),
      date: "2026-12-15",
    },
    {
      label: "New York spring-forward day, south-facing wall",
      input: spot({ ...NEW_YORK, facingAzimuthDeg: 180, obstructionHeightM: 8, obstructionDistanceM: 20 }),
      date: "2026-03-08",
    },
    {
      label: "New York fall-back day, south-facing wall",
      input: spot({ ...NEW_YORK, facingAzimuthDeg: 180, obstructionHeightM: 8, obstructionDistanceM: 20 }),
      date: "2026-11-01",
    },
    {
      label: "Sydney June, north-facing horizon",
      input: spot({ ...SYDNEY, facingAzimuthDeg: 0, obstructionHeightM: 0 }),
      date: "2026-06-21",
    },
    {
      label: "Sydney December, north-facing wall",
      input: spot({ ...SYDNEY, facingAzimuthDeg: 0, obstructionHeightM: 12 }),
      date: "2026-12-21",
    },
    {
      label: "Mumbai summer, south-facing wall",
      input: spot({ ...MUMBAI, facingAzimuthDeg: 180, obstructionHeightM: 12 }),
      date: "2026-06-21",
    },
  ];

  it.each(cases)("$label", ({ input, date }) => {
    expectValidCalculation(input, date);
  });

  it("refines interval boundaries to within 2 s (east-facing 12 m wall, 2026-12-21)", () => {
    const input = spot({ facingAzimuthDeg: 90, obstructionHeightM: 12 });
    const date = "2026-12-21";
    const result = computeSunCalculation(input, date, localMs(date, "12:00"));
    expect(result.intervals).toHaveLength(1);
    const startMs = Date.parse(result.intervals[0].start);
    const endMs = Date.parse(result.intervals[0].end);

    // Morning window opens when the rising sun clears the 33.69° wall.
    expect(classifyAt(input, startMs)).toBe("sun");
    expect(classifyAt(input, startMs - 2000)).toBe("shade");
    expect(classifyAt(input, startMs + 2000)).toBe("sun");
    // It closes when the sun's azimuth passes 180° (due south) near noon.
    expect(classifyAt(input, endMs - 2000)).toBe("sun");
    expect(classifyAt(input, endMs)).toBe("shade");
    expect(classifyAt(input, endMs + 2000)).toBe("shade");
    // Both boundary brackets are genuinely tight: a 60 s grid would leave a
    // visible gap, but the refined endpoints are inside the true sunny phase.
    expect(startMs).toBeGreaterThan(Date.parse(result.sunrise!));
  });

  it("skyPath includes exact sunrise/sunset even when they are not on the 10-minute grid", () => {
    const date = "2026-12-20";
    const result = computeSunCalculation(spot(), date, localMs(date, "12:00"));
    const instants = result.skyPath.map((point) => Date.parse(point.at));
    const sunrise = Date.parse(result.sunrise!);
    const sunset = Date.parse(result.sunset!);
    const start = dayStartMs(date);
    expect((sunrise - start) % 600_000).not.toBe(0);
    expect((sunset - start) % 600_000).not.toBe(0);
    expect(instants).toContain(sunrise);
    expect(instants).toContain(sunset);
    // 144 ten-minute grid points (00:00 … 23:50) + 2 off-grid events.
    expect(result.skyPath.length).toBe(146);
    // At the sunrise instant the point is no longer "night"; at sunset it is.
    const atSunrise = result.skyPath.find((point) => Date.parse(point.at) === sunrise)!;
    const atSunset = result.skyPath.find((point) => Date.parse(point.at) === sunset)!;
    expect(atSunrise.state).not.toBe("night");
    expect(atSunset.state).toBe("night");
  });
});

/* -------------------------------------------------------------------------- */
/* Obstruction monotonicity and demo scenarios                                 */
/* -------------------------------------------------------------------------- */

describe("obstruction monotonicity and demo spots", () => {
  const date = "2026-12-21";
  const nowMs = localMs(date, "12:00");

  it("fixed distance (18 m): increasing height never increases total sun (south facade)", () => {
    const heights = [0, 2, 5, 10, 12, 14, 20, 40, 80, 200];
    const totals = heights.map(
      (h) =>
        computeSunCalculation(spot({ facingAzimuthDeg: 180, obstructionHeightM: h }), date, nowMs)
          .totalSunMinutes,
    );
    for (let i = 1; i < totals.length; i += 1) {
      expect(totals[i], `height ${heights[i]} vs ${heights[i - 1]}`).toBeLessThanOrEqual(
        totals[i - 1] + 1e-9,
      );
    }
    // Strictly shrinking while the wall top is below the noon sun.
    expect(totals[0]).toBeGreaterThan(totals[1]); // 0 m vs 2 m
    expect(totals[1]).toBeGreaterThan(totals[2]);
    expect(totals[3]).toBeGreaterThan(totals[4]); // 10 m vs 12 m
    expect(totals[4]).toBeGreaterThan(totals[5]); // 12 m vs 14 m
    expect(totals[5]).toBeGreaterThan(totals[6]); // 14 m vs 20 m (tall enough to block noon)
    expect(totals[6]).toBe(0);
    expect(totals[totals.length - 1]).toBe(0);
  });

  it("fixed height (12 m): increasing distance never decreases total sun (south facade)", () => {
    const distances = [1, 2, 5, 10, 18, 40, 100, 200];
    const totals = distances.map(
      (d) =>
        computeSunCalculation(
          spot({ facingAzimuthDeg: 180, obstructionHeightM: 12, obstructionDistanceM: d }),
          date,
          nowMs,
        ).totalSunMinutes,
    );
    for (let i = 1; i < totals.length; i += 1) {
      expect(totals[i], `distance ${distances[i]} vs ${distances[i - 1]}`).toBeGreaterThanOrEqual(
        totals[i - 1] - 1e-9,
      );
    }
    expect(totals[0]).toBe(0); // 12 m wall 1 m away: 85.2°, above the 39.7° noon sun
    expect(totals[4]).toBeGreaterThan(totals[3]); // 18 m beats 10 m
    expect(totals[5]).toBeGreaterThan(totals[4]); // 40 m beats 18 m
    expect(totals[6]).toBeGreaterThan(totals[5]);
    expect(totals[7]).toBeGreaterThan(totals[6]);
  });

  it("obstruction elevation above the maximum altitude yields no intervals", () => {
    const wall = computeSunCalculation(
      spot({ facingAzimuthDeg: 180, obstructionHeightM: 200, obstructionDistanceM: 1 }),
      date,
      nowMs,
    );
    expect(wall.obstructionElevationDeg).toBe(89.714);
    expect(wall.obstructionElevationDeg).toBeGreaterThan(39.9);
    expect(wall.intervals).toEqual([]);
    expect(wall.totalSunMinutes).toBe(0);
    expect(wall.longestWindow).toBeNull();
    expect(wall.sunrise).not.toBeNull();
    expect(wall.sunset).not.toBeNull();
    expect(wall.daylightMinutes).toBeGreaterThan(600);
    expect(wall.current!.state).toBe("shade"); // still daylight; the wall hides the sun
    expect(wall.advice).toBe(
      "No direct sun reaches this spot on Mon, 21 Dec. Try a south- or west-facing spot or lower the obstruction.",
    );
    expect(wall.current!.message).toBe(wall.advice);
  });

  it("height 0 in front gets all daylight (also at the equinox)", () => {
    for (const [day, now] of [
      ["2026-12-21", localMs("2026-12-21", "12:00")],
      ["2026-03-20", localMs("2026-03-20", "12:00")],
    ] as const) {
      const result = computeSunCalculation(
        spot({ facingAzimuthDeg: 180, obstructionHeightM: 0 }),
        day,
        now,
      );
      expect(result.obstructionElevationDeg).toBe(0);
      expect(result.intervals).toHaveLength(1);
      expect(Math.abs(result.totalSunMinutes - result.daylightMinutes)).toBeLessThanOrEqual(0.02);
    }
  });

  it("2026-12-20 demo spots: East balcony has a morning window ending by noon, West an afternoon window from noon", () => {
    const demoDate = "2026-12-20";
    const demoNow = localMs(demoDate, "12:00");
    const [eastDemo, westDemo] = DEMO_SPOTS;
    const east = computeSunCalculation(eastDemo, demoDate, demoNow);
    const west = computeSunCalculation(westDemo, demoDate, demoNow);

    expect(east.obstructionElevationDeg).toBe(33.69);
    expect(west.obstructionElevationDeg).toBe(33.69);
    expect(east.intervals.length).toBeGreaterThan(0);
    expect(west.intervals.length).toBeGreaterThan(0);
    expect(east.totalSunMinutes).toBeGreaterThan(0);
    expect(west.totalSunMinutes).toBeGreaterThan(0);

    // East: every kept window ends at/before the meridian, none starts at night.
    // A kept boundary is inside the sunny phase, so the raw altitude there is
    // strictly above the exact (unrounded) 33.69° wall-top elevation.
    const wallElevation = obstructionElevationDeg(eastDemo.obstructionHeightM, eastDemo.obstructionDistanceM);
    const eastNoon = Date.parse(east.solarNoon!);
    for (const iv of east.intervals) {
      expect(Date.parse(iv.end)).toBeLessThanOrEqual(eastNoon + 2000);
      const rawAtStart = solarPosition(Date.parse(iv.start), JAIPUR.latitude, JAIPUR.longitude);
      expect(rawAtStart.altitudeDeg).toBeGreaterThan(wallElevation);
      expect(rawAtStart.altitudeDeg).toBeLessThan(39.9); // climbing toward noon
    }
    // West: every kept window starts at/after the meridian.
    const westNoon = Date.parse(west.solarNoon!);
    for (const iv of west.intervals) {
      expect(Date.parse(iv.start)).toBeGreaterThanOrEqual(westNoon - 2000);
      const endMs = Date.parse(iv.end);
      // `end` is the first non-sunny instant (refined crossing + <= 250 ms), so
      // sample just inside the window to confirm the sun cleared the wall.
      const rawBeforeEnd = solarPosition(endMs - 2000, JAIPUR.latitude, JAIPUR.longitude);
      expect(rawBeforeEnd.altitudeDeg).toBeGreaterThan(wallElevation);
      expect(rawBeforeEnd.altitudeDeg).toBeLessThan(39.9); // descending after noon
      expect(classifyAt(westDemo, endMs)).not.toBe("sun");
    }
    // Their facing windows are symmetric about the az=180° meridian crossing.
    expect(east.intervals[east.intervals.length - 1].end).toBe(west.intervals[0].start);
    // Absolute times of day are solar morning / afternoon in IST.
    const eastStart = DateTime.fromISO(east.intervals[0].start, { zone: IST });
    const westEnd = DateTime.fromISO(west.intervals[west.intervals.length - 1].end, { zone: IST });
    expect(eastStart.hour).toBe(10);
    expect(westEnd.hour).toBe(14);
  });

  it("raising the 12 m wall to 40 m shrinks the East balcony window and total (2026-12-20)", () => {
    const demoDate = "2026-12-20";
    const demoNow = localMs(demoDate, "12:00");
    const [eastDemo] = DEMO_SPOTS;
    const low = computeSunCalculation(eastDemo, demoDate, demoNow);
    const tall = computeSunCalculation(
      { ...eastDemo, obstructionHeightM: 40 },
      demoDate,
      demoNow,
    );
    expect(low.totalSunMinutes).toBeGreaterThan(0);
    expect(tall.obstructionElevationDeg).toBeCloseTo(65.772, 3);
    expect(tall.totalSunMinutes).toBeLessThan(low.totalSunMinutes);
    expect(tall.intervals.length).toBeLessThan(low.intervals.length);
    // 65.77° is above the ~39.66° noon sun, so at 40 m no direct sun gets over the wall.
    const noonAltitude = solarPosition(Date.parse(low.solarNoon!), JAIPUR.latitude, JAIPUR.longitude).altitudeDeg;
    expect(tall.obstructionElevationDeg).toBeGreaterThan(noonAltitude);
    expect(tall.totalSunMinutes).toBe(0);
    expect(tall.intervals).toEqual([]);
    expect(tall.longestWindow).toBeNull();
    // A 14 m wall is the last integer height that still lets a shorter East window through.
    const mid = computeSunCalculation({ ...eastDemo, obstructionHeightM: 14 }, demoDate, demoNow);
    expect(mid.totalSunMinutes).toBeGreaterThan(0);
    expect(mid.totalSunMinutes).toBeLessThan(low.totalSunMinutes);
    expect(mid.intervals.length).toBeGreaterThan(0);
  });
});

/* -------------------------------------------------------------------------- */
/* Time zones and DST                                                          */
/* -------------------------------------------------------------------------- */

describe("time zones and DST", () => {
  const ny = spot({
    ...NEW_YORK,
    facingAzimuthDeg: 180,
    obstructionHeightM: 0,
    obstructionDistanceM: 18,
  });

  it("America/New_York 2026 DST dates: June 15 is EDT (UTC-4), December 15 is EST (UTC-5)", () => {
    // Independently confirm the 2026 transition dates used below.
    expect(DateTime.fromISO("2026-06-15", { zone: "America/New_York" }).offset).toBe(-240);
    expect(DateTime.fromISO("2026-12-15", { zone: "America/New_York" }).offset).toBe(-300);
    expect(DateTime.fromISO("2026-03-08", { zone: "America/New_York" }).offset).toBe(-300);
    expect(DateTime.fromISO("2026-03-09", { zone: "America/New_York" }).offset).toBe(-240);
    expect(DateTime.fromISO("2026-11-01", { zone: "America/New_York" }).offset).toBe(-240);
    expect(DateTime.fromISO("2026-11-02", { zone: "America/New_York" }).offset).toBe(-300);
  });

  it("June vs December: the local day is midnight-to-midnight in New York, not the UTC day", () => {
    const june = expectValidCalculation(ny, "2026-06-15");
    const december = expectValidCalculation(ny, "2026-12-15");

    // Local midnight is 04:00Z in June (EDT) and 05:00Z in December (EST).
    expect(june.skyPath[0].at).toBe("2026-06-15T04:00:00.000Z");
    expect(december.skyPath[0].at).toBe("2026-12-15T05:00:00.000Z");
    // If the local day were mistakenly taken as the UTC day it would start at 00:00Z.
    expect(june.skyPath[0].at).not.toBe("2026-06-15T00:00:00.000Z");
    expect(december.skyPath[0].at).not.toBe("2026-12-15T00:00:00.000Z");
    // ...and it ends at the next local midnight, 24 h later on both dates.
    expect(june.skyPath[june.skyPath.length - 1].at).toBe("2026-06-16T03:50:00.000Z");
    expect(december.skyPath[december.skyPath.length - 1].at).toBe("2026-12-16T04:50:00.000Z");
    expect(dayEndMs("2026-06-15", "America/New_York") - dayStartMs("2026-06-15", "America/New_York")).toBe(
      24 * 3_600_000,
    );
    expect(dayEndMs("2026-12-15", "America/New_York") - dayStartMs("2026-12-15", "America/New_York")).toBe(
      24 * 3_600_000,
    );

    // A UTC-day interpretation would give identical daylight around 2026-06-15T00:00Z;
    // the local answer is ~15 h in June and ~9 h in December.
    expect(june.daylightMinutes).toBeGreaterThan(880);
    expect(june.daylightMinutes).toBeLessThan(905);
    expect(december.daylightMinutes).toBeGreaterThan(535);
    expect(december.daylightMinutes).toBeLessThan(555);
    expect(june.daylightMinutes - december.daylightMinutes).toBeGreaterThan(300);

    // Solar noon is around 12:56 EDT in June and 11:51 EST in December (wall clock).
    expect(DateTime.fromISO(june.solarNoon!, { zone: "America/New_York" }).hour).toBe(12);
    expect(DateTime.fromISO(december.solarNoon!, { zone: "America/New_York" }).hour).toBe(11);
  });

  it("DST transition days are 23 h (2026-03-08) and 25 h (2026-11-01) long", () => {
    const springDate = "2026-03-08";
    const fallDate = "2026-11-01";
    expect(dayEndMs(springDate, "America/New_York") - dayStartMs(springDate, "America/New_York")).toBe(
      23 * 3_600_000,
    );
    expect(dayEndMs(fallDate, "America/New_York") - dayStartMs(fallDate, "America/New_York")).toBe(
      25 * 3_600_000,
    );

    const spring = expectValidCalculation(ny, springDate);
    // Midnight EST (05:00Z) → next midnight EDT (04:00Z) = 23 h: 138 ten-minute grid points.
    expect(spring.skyPath[0].at).toBe("2026-03-08T05:00:00.000Z");
    expect(spring.skyPath[spring.skyPath.length - 1].at).toBe("2026-03-09T03:50:00.000Z");
    const springFirst = Date.parse(spring.skyPath[0].at);
    const springGrid = spring.skyPath.filter((p) => (Date.parse(p.at) - springFirst) % 600_000 === 0);
    expect(springGrid).toHaveLength(138);
    // Sunrise on March 8 is after the 02:00 jump, so it is ~7:23 AM EDT (not 6:23 AM).
    const springSunrise = DateTime.fromISO(spring.sunrise!, { zone: "America/New_York" });
    expect(springSunrise.hour).toBe(7);
    expect(springSunrise.minute).toBeGreaterThanOrEqual(15);
    expect(springSunrise.minute).toBeLessThanOrEqual(35);

    const fall = expectValidCalculation(ny, fallDate);
    // Midnight EDT (04:00Z) → next midnight EST (05:00Z) = 25 h: 150 ten-minute grid points.
    expect(fall.skyPath[0].at).toBe("2026-11-01T04:00:00.000Z");
    expect(fall.skyPath[fall.skyPath.length - 1].at).toBe("2026-11-02T04:50:00.000Z");
    const fallFirst = Date.parse(fall.skyPath[0].at);
    const fallGrid = fall.skyPath.filter((p) => (Date.parse(p.at) - fallFirst) % 600_000 === 0);
    expect(fallGrid).toHaveLength(150);
    // Sunset on November 1 is after the fall-back, so it is ~4:47 PM EST.
    const fallSunset = DateTime.fromISO(fall.sunset!, { zone: "America/New_York" });
    expect(fallSunset.hour).toBe(16);
    expect(fallSunset.minute).toBeGreaterThanOrEqual(35);
    expect(fallSunset.minute).toBeLessThanOrEqual(55);
  });

  it("advice and status use the spot's timezone, not the server/UTC clock", () => {
    const nowJune = Date.parse("2026-06-15T15:00:00Z"); // 11:00 EDT
    const june = computeSunCalculation(ny, "2026-06-15", nowJune);
    expect(june.current).not.toBeNull();
    expect(june.current!.state).toBe("sun");
    const currentWindow = june.intervals.find(
      (iv) => Date.parse(iv.start) <= nowJune && nowJune < Date.parse(iv.end),
    );
    expect(currentWindow).toBeDefined();
    expect(june.advice).toBe(
      `Sun is on this spot until ${formatLocalTime(Date.parse(currentWindow!.end), "America/New_York")}. Good time to put clothes out.`,
    );
    // That end time is an afternoon wall-clock time in New York, and differs from UTC.
    const endLocal = DateTime.fromISO(currentWindow!.end, { zone: "America/New_York" });
    expect(endLocal.hour).toBeGreaterThanOrEqual(16);
    expect(endLocal.hour).toBeLessThanOrEqual(18);
    expect(formatLocalTime(Date.parse(currentWindow!.end), "America/New_York")).not.toBe(
      formatLocalTime(Date.parse(currentWindow!.end), "UTC"),
    );
    expect(june.current!.message).toBe(june.advice);
  });
});

/* -------------------------------------------------------------------------- */
/* Supported date range                                                        */
/* -------------------------------------------------------------------------- */

describe("supported date range (LIMITS.MIN_DATE..LIMITS.MAX_DATE)", () => {
  it("accepts the inclusive boundaries 2025-01-01 and 2028-12-31", () => {
    expect(LIMITS.MIN_DATE).toBe("2025-01-01");
    expect(LIMITS.MAX_DATE).toBe("2028-12-31");

    const min = computeSunCalculation(spot(), LIMITS.MIN_DATE, Date.parse("2025-01-01T06:00:00Z"));
    expect(min.date).toBe("2025-01-01");
    expect(min.skyPath[0].at).toBe("2024-12-31T18:30:00.000Z"); // local midnight IST
    expect(min.current).not.toBeNull(); // 11:30 IST on the selected day
    expect(min.current!.state).not.toBe("down");

    const max = computeSunCalculation(spot(), LIMITS.MAX_DATE, Date.parse("2028-12-31T06:00:00Z"));
    expect(max.date).toBe("2028-12-31");
    expect(max.skyPath[0].at).toBe("2028-12-30T18:30:00.000Z");
    expect(max.current).not.toBeNull();
    expect(max.intervals.length).toBeGreaterThan(0);
    expect(Number(max.obstructionElevationDeg)).toBe(33.69);
  });

  it("rejects dates just outside the supported range with RangeError", () => {
    expect(() => computeSunCalculation(spot(), "2024-12-31", Date.parse("2026-12-20T06:30:00Z"))).toThrow(
      RangeError,
    );
    expect(() => computeSunCalculation(spot(), "2029-01-01", Date.parse("2026-12-20T06:30:00Z"))).toThrow(
      RangeError,
    );
    // Even with a nowMs that makes the out-of-range date "today", it must throw.
    expect(() => computeSunCalculation(spot(), "2024-12-31", Date.parse("2024-12-31T06:30:00Z"))).toThrow(
      RangeError,
    );
    expect(() => computeSunCalculation(spot(), "2029-01-01", Date.parse("2029-01-01T06:30:00Z"))).toThrow(
      RangeError,
    );
  });
});

/* -------------------------------------------------------------------------- */
/* Determinism                                                                 */
/* -------------------------------------------------------------------------- */

describe("determinism", () => {
  it("identical inputs/date/nowMs yield deep-equal calculations", () => {
    const input = spot();
    const nowMs = localMs("2026-12-20", "11:00");
    const first = computeSunCalculation(input, "2026-12-20", nowMs);
    const second = computeSunCalculation({ ...input }, "2026-12-20", nowMs);
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
  });

  it("moving nowMs within the same local-day state changes only computedAt and current", () => {
    const input = spot();
    const date = "2026-12-20";
    // Both instants are inside the same sunny window, so today's advice text is
    // identical too; only computedAt/current (which depend on nowMs) may differ.
    const nowA = Date.parse("2026-12-20T05:30:00Z"); // 11:00 IST
    const nowB = Date.parse("2026-12-20T06:00:00Z"); // 11:30 IST
    expect(todayInZone(IST, nowA)).toBe(date);
    expect(todayInZone(IST, nowB)).toBe(date);

    const a = computeSunCalculation(input, date, nowA);
    const b = computeSunCalculation(input, date, nowB);
    expect(a.computedAt).toBe("2026-12-20T05:30:00.000Z");
    expect(b.computedAt).toBe("2026-12-20T06:00:00.000Z");
    expect(a.current).not.toBeNull();
    expect(b.current).not.toBeNull();
    expect(a.current!.at).toBe("2026-12-20T05:30:00.000Z");
    expect(b.current!.at).toBe("2026-12-20T06:00:00.000Z");
    expect(a.current!.state).toBe("sun");
    expect(b.current!.state).toBe("sun");
    expect(a.current!.nextTransitionAt).toBe(b.current!.nextTransitionAt);
    expect(a.current!.nextTransitionTo).toBe("shade");
    expect(a.advice).toBe(b.advice);
    expect(a.advice).toBe(a.current!.message);
    expect(b.advice).toBe(b.current!.message);
    expect(b.current).not.toEqual(a.current); // at/altitude/azimuth differ with nowMs
    // Everything except computedAt/current is byte-for-byte identical.
    expect({ ...b, computedAt: a.computedAt, current: a.current }).toEqual(a);
  });

  it("changing nowMs across today's states leaves the day's geometry untouched; advice and current track the current state", () => {
    const input = spot();
    const date = "2026-12-20";
    const nowA = Date.parse("2026-12-20T00:30:00Z"); // 06:00 IST, before sunrise
    const nowB = Date.parse("2026-12-20T09:00:00Z"); // 14:30 IST, after the window
    expect(todayInZone(IST, nowA)).toBe(date);
    expect(todayInZone(IST, nowB)).toBe(date);
    const a = computeSunCalculation(input, date, nowA);
    const b = computeSunCalculation(input, date, nowB);
    expect(a.current!.state).toBe("down"); // 06:00 IST, before sunrise (~07:15)
    expect(b.current!.state).toBe("shade"); // 14:30 IST: window ended ~14:08, sun still up
    expect(a.advice).toBe(a.current!.message);
    expect(b.advice).toBe(b.current!.message);
    expect(a.advice).not.toBe(b.advice);
    // Every day-geometry field is independent of nowMs.
    expect(b.date).toBe(a.date);
    expect(b.timezone).toBe(a.timezone);
    expect(b.sunrise).toBe(a.sunrise);
    expect(b.sunset).toBe(a.sunset);
    expect(b.solarNoon).toBe(a.solarNoon);
    expect(b.daylightMinutes).toBe(a.daylightMinutes);
    expect(b.obstructionElevationDeg).toBe(a.obstructionElevationDeg);
    expect(b.intervals).toEqual(a.intervals);
    expect(b.totalSunMinutes).toBe(a.totalSunMinutes);
    expect(b.longestWindow).toEqual(a.longestWindow);
    expect(b.skyPath).toEqual(a.skyPath);
    expect(b.computedAt).not.toBe(a.computedAt);
  });

  it("changing nowMs for a past/future date changes only computedAt (current stays null)", () => {
    const input = spot();
    const date = "2026-12-21";
    const nowPast = Date.parse("2026-12-20T06:30:00Z");
    const nowFuture = Date.parse("2026-12-22T06:30:00Z");
    const a = computeSunCalculation(input, date, nowPast);
    const b = computeSunCalculation(input, date, nowFuture);
    expect(a.current).toBeNull();
    expect(b.current).toBeNull();
    expect(a.computedAt).toBe("2026-12-20T06:30:00.000Z");
    expect(b.computedAt).toBe("2026-12-22T06:30:00.000Z");
    expect({ ...b, computedAt: a.computedAt }).toEqual(a);
    expect(a.advice).toMatch(/^Best window on Mon, 21 Dec: /);
  });

  it("current flips to null exactly when the spot's calendar day rolls past the selected date", () => {
    const input = spot();
    const date = "2026-12-20";
    const beforeMidnight = Date.parse("2026-12-20T18:20:00Z"); // 23:50 IST Dec 20
    const afterMidnight = Date.parse("2026-12-20T18:40:00Z"); // 00:10 IST Dec 21

    const before = computeSunCalculation(input, date, beforeMidnight);
    const after = computeSunCalculation(input, date, afterMidnight);
    expect(before.current).not.toBeNull();
    expect(before.current!.state).toBe("down");
    expect(before.computedAt).toBe("2026-12-20T18:20:00.000Z");
    expect(after.current).toBeNull();
    expect(after.computedAt).toBe("2026-12-20T18:40:00.000Z");

    // The day's geometry is unchanged; only now-dependent output differs.
    expect(after.intervals).toEqual(before.intervals);
    expect(after.skyPath).toEqual(before.skyPath);
    expect(after.totalSunMinutes).toBe(before.totalSunMinutes);
    expect(after.longestWindow).toEqual(before.longestWindow);
    expect(after.sunrise).toBe(before.sunrise);
    expect(after.sunset).toBe(before.sunset);
    expect(after.solarNoon).toBe(before.solarNoon);
    expect(after.daylightMinutes).toBe(before.daylightMinutes);
    // Today's copy addresses "today"; once the date is past, it names the date.
    expect(before.advice).toBe(
      `Sun is down. Today${CURLY_APOSTROPHE}s best window was ${rangeText(
        Date.parse(before.intervals[0].start),
        Date.parse(before.intervals[0].end),
      )}.`,
    );
    expect(after.advice).toBe(
      `Best window on Sun, 20 Dec: ${rangeText(
        Date.parse(after.intervals[0].start),
        Date.parse(after.intervals[0].end),
      )} (${formatDuration(after.intervals[0].durationMinutes)}).`,
    );
    expect(after.current).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Advice copy and current status for every branch                             */
/* -------------------------------------------------------------------------- */

describe("deterministic advice copy and current status", () => {
  const date = "2026-12-20";
  // South-facing with the 12 m wall at 18 m: one window ~10:39–14:08 IST.
  const input = spot({ facingAzimuthDeg: 180, obstructionHeightM: 12, obstructionDistanceM: 18 });

  function setup(): { probe: SunCalculation; windowStartMs: number; windowEndMs: number } {
    const probe = computeSunCalculation(input, date, localMs(date, "12:00"));
    expect(probe.intervals).toHaveLength(1);
    return {
      probe,
      windowStartMs: Date.parse(probe.intervals[0].start),
      windowEndMs: Date.parse(probe.intervals[0].end),
    };
  }

  it("today, current sun (>= 20 min left): 'Sun is on this spot until {end}. Good time to put clothes out.'", () => {
    const { windowEndMs } = setup();
    const nowMs = localMs(date, "11:00");
    const result = computeSunCalculation(input, date, nowMs);
    expect(result.current).not.toBeNull();
    expect(result.current!.state).toBe("sun");
    expect(result.current!.at).toBe(new Date(nowMs).toISOString());
    expect(result.current!.message).toBe(result.advice);
    expect(result.advice).toBe(
      `Sun is on this spot until ${formatLocalTime(windowEndMs, IST)}. Good time to put clothes out.`,
    );
    expect(result.advice).not.toContain("Only");
    // The window containing now is the end quoted in the copy.
    const containing = result.intervals.find(
      (iv) => Date.parse(iv.start) <= nowMs && nowMs < Date.parse(iv.end),
    );
    expect(containing).toBeDefined();
    expect(formatLocalTime(Date.parse(containing!.end), IST)).toBe(formatLocalTime(windowEndMs, IST));
  });

  it("today, current sun with fewer than 20 minutes left appends 'Only {n} min left.' with n = ceil(remaining)", () => {
    const { windowEndMs } = setup();
    // 10.4 minutes before the end → ceil(10.4) = 11.
    const nowMs = windowEndMs - 10 * MINUTE_MS - 24_000;
    expect(todayInZone(IST, nowMs)).toBe(date);
    const result = computeSunCalculation(input, date, nowMs);
    expect(result.current!.state).toBe("sun");
    expect(result.current!.message).toBe(result.advice);
    expect(result.advice).toBe(
      `Sun is on this spot until ${formatLocalTime(windowEndMs, IST)}. Good time to put clothes out. Only 11 min left.`,
    );
  });

  it("the 'Only … left' suffix is strict: exactly 20 minutes remaining adds nothing, 19.2 adds 'Only 20 min left.'", () => {
    const { windowEndMs } = setup();
    const at20 = computeSunCalculation(input, date, windowEndMs - 20 * MINUTE_MS);
    expect(at20.current!.state).toBe("sun");
    expect(at20.advice).toBe(
      `Sun is on this spot until ${formatLocalTime(windowEndMs, IST)}. Good time to put clothes out.`,
    );
    expect(at20.advice).not.toContain("Only");

    // 19.2 minutes = 1,152,000 ms remaining → ceil(19.2) = 20.
    const at19_2 = computeSunCalculation(input, date, windowEndMs - 1_152_000);
    expect(at19_2.current!.state).toBe("sun");
    expect(at19_2.advice).toBe(
      `Sun is on this spot until ${formatLocalTime(windowEndMs, IST)}. Good time to put clothes out. Only 20 min left.`,
    );
  });

  it("today, shade with a later kept window: 'Shade now. Sun returns at {start} and stays for {duration}.'", () => {
    const { probe, windowStartMs } = setup();
    const nowMs = localMs(date, "08:00");
    const result = computeSunCalculation(input, date, nowMs);
    expect(result.current!.state).toBe("shade");
    expect(result.advice).toBe(
      `Shade now. Sun returns at ${formatLocalTime(windowStartMs, IST)} and stays for ${formatDuration(
        probe.intervals[0].durationMinutes,
      )}.`,
    );
    expect(result.current!.message).toBe(result.advice);
    // The next state change is shade → sun at the window start (still daylight at 08:00).
    expect(result.current!.nextTransitionAt).toBe(result.intervals[0].start);
    expect(result.current!.nextTransitionTo).toBe("sun");
    expect(result.current!.nextTransitionAt).not.toBe(result.sunrise);
  });

  it("today, shade with no later window: 'The sun is blocked for the rest of today. Best window was {start}–{end}.'", () => {
    const { windowStartMs, windowEndMs } = setup();
    const nowMs = windowEndMs + 10 * MINUTE_MS; // ~14:18 IST, before the ~17:34 sunset
    expect(todayInZone(IST, nowMs)).toBe(date);
    const result = computeSunCalculation(input, date, nowMs);
    expect(result.current!.state).toBe("shade");
    expect(result.advice).toBe(
      `The sun is blocked for the rest of today. Best window was ${rangeText(windowStartMs, windowEndMs)}.`,
    );
    expect(result.current!.message).toBe(result.advice);
    // Next transition: sunset → night/down.
    expect(result.current!.nextTransitionAt).toBe(result.sunset);
    expect(result.current!.nextTransitionTo).toBe("down");
  });

  it("today, sun is down before sunrise with a later window: 'Sun is down. First sun window: {start}–{end}.'", () => {
    const { windowStartMs, windowEndMs } = setup();
    const nowMs = localMs(date, "05:00");
    const result = computeSunCalculation(input, date, nowMs);
    expect(result.current!.state).toBe("down");
    expect(result.advice).toBe(
      `Sun is down. First sun window: ${rangeText(windowStartMs, windowEndMs)}.`,
    );
    expect(result.current!.message).toBe(result.advice);
    // Next state change is the geometric sunrise; the sun rises behind the wall (shade).
    expect(result.current!.nextTransitionAt).toBe(result.sunrise);
    expect(result.current!.nextTransitionTo).toBe("shade");
  });

  it("today, sun is down after sunset: 'Sun is down. Today’s best window was {start}–{end}.'", () => {
    const { windowStartMs, windowEndMs } = setup();
    const nowMs = localMs(date, "19:00");
    const result = computeSunCalculation(input, date, nowMs);
    expect(result.current!.state).toBe("down");
    expect(result.advice).toBe(
      `Sun is down. Today${CURLY_APOSTROPHE}s best window was ${rangeText(windowStartMs, windowEndMs)}.`,
    );
    // Exact punctuation: curly apostrophe, en dash.
    expect(result.advice).toContain(`Today${CURLY_APOSTROPHE}s best window was`);
    expect(result.advice).toContain(EN_DASH);
    expect(result.advice).not.toContain("Today's");
    expect(result.current!.message).toBe(result.advice);
    // No further state transition inside the selected day after 19:00.
    expect(result.current!.nextTransitionAt).toBeNull();
    expect(result.current!.nextTransitionTo).toBeNull();
  });

  it("no kept interval on any day: the no-sun copy, for today and for other dates", () => {
    const expectedToday =
      "No direct sun reaches this spot on Sun, 20 Dec. Try a south- or west-facing spot or lower the obstruction.";
    const north = spot({ facingAzimuthDeg: 0, obstructionHeightM: 0 });
    const nowNoon = localMs(date, "12:00");

    const todayNorth = computeSunCalculation(north, date, nowNoon);
    expect(todayNorth.intervals).toEqual([]);
    expect(todayNorth.totalSunMinutes).toBe(0);
    expect(todayNorth.longestWindow).toBeNull();
    expect(todayNorth.advice).toBe(expectedToday);
    expect(todayNorth.current).not.toBeNull();
    // Daylight but behind the facade → state "shade", not "night"/"down".
    expect(todayNorth.current!.state).toBe("shade");
    expect(todayNorth.current!.message).toBe(expectedToday);

    // Totally blocked by an over-tall wall: same no-sun copy, current state also "shade".
    const blocked = computeSunCalculation(
      spot({ facingAzimuthDeg: 180, obstructionHeightM: 200, obstructionDistanceM: 1 }),
      date,
      nowNoon,
    );
    expect(blocked.intervals).toEqual([]);
    expect(blocked.advice).toBe(expectedToday);
    expect(blocked.current!.state).toBe("shade");
    expect(blocked.current!.message).toBe(expectedToday);

    // Non-today no-sun day uses its own weekday label and has no current block.
    const pastNorth = computeSunCalculation(north, "2026-12-19", nowNoon);
    expect(pastNorth.current).toBeNull();
    expect(pastNorth.advice).toBe(
      "No direct sun reaches this spot on Sat, 19 Dec. Try a south- or west-facing spot or lower the obstruction.",
    );
    const futureNorth = computeSunCalculation(north, "2026-12-22", nowNoon);
    expect(futureNorth.current).toBeNull();
    expect(futureNorth.advice).toBe(
      "No direct sun reaches this spot on Tue, 22 Dec. Try a south- or west-facing spot or lower the obstruction.",
    );
  });

  it("future date with windows: 'Best window on {weekday, D Mon}: {start}–{end} ({duration}).' and current null", () => {
    const nowMs = localMs(date, "12:00");
    const future = computeSunCalculation(input, "2026-12-22", nowMs);
    expect(future.current).toBeNull();
    expect(future.intervals.length).toBeGreaterThan(0);
    const best = future.longestWindow!;
    expect(future.advice).toBe(
      `Best window on Tue, 22 Dec: ${rangeText(
        Date.parse(best.start),
        Date.parse(best.end),
      )} (${formatDuration(best.durationMinutes)}).`,
    );
    expect(future.advice).toContain(`(${formatDuration(best.durationMinutes)})`);
  });

  it("past date with windows: 'Best window on {weekday, D Mon}: {start}–{end} ({duration}).' and current null", () => {
    const nowMs = localMs(date, "12:00");
    const past = computeSunCalculation(input, "2026-12-19", nowMs);
    expect(past.current).toBeNull();
    expect(past.intervals.length).toBeGreaterThan(0);
    const best = past.longestWindow!;
    expect(past.advice).toBe(
      `Best window on Sat, 19 Dec: ${rangeText(
        Date.parse(best.start),
        Date.parse(best.end),
      )} (${formatDuration(best.durationMinutes)}).`,
    );
  });

  it("current state mapping: night → 'down', daylight blocked/behind → 'shade', sunny → 'sun'", () => {
    const night = computeSunCalculation(input, date, localMs(date, "02:00"));
    expect(night.current!.state).toBe("down");
    expect(night.advice).toMatch(/^Sun is down\. First sun window: /);

    const blocked = computeSunCalculation(
      spot({ facingAzimuthDeg: 0, obstructionHeightM: 0 }),
      date,
      localMs(date, "12:00"),
    );
    expect(blocked.current!.state).toBe("shade");
    expect(blocked.advice).toMatch(/^No direct sun reaches this spot /);

    const morningShade = computeSunCalculation(input, date, localMs(date, "08:00"));
    expect(morningShade.current!.state).toBe("shade");
    expect(morningShade.advice).toMatch(/^Shade now\. /);

    const sunny = computeSunCalculation(input, date, localMs(date, "11:00"));
    expect(sunny.current!.state).toBe("sun");
    expect(sunny.advice).toMatch(/^Sun is on this spot until /);
  });

  it("current uses the analytic classification even when now is in a tiny (< 60 s) dropped sunny interval; advice falls back to the underlying sunny boundary", () => {
    // Mumbai at the summer solstice: the sun rises NE, passes NORTH of the
    // zenith at noon and sets NW, so the azimuth path is non-monotonic. With a
    // carefully chosen facing, a long late-morning window coexists with a
    // sub-minute sunny sliver just before sunset. That sliver is dropped from
    // `intervals` (under 60 s) but the current status at a sample inside it is
    // still "sun"; the advice must quote the underlying sliver's end (sunset)
    // rather than crash or divide by nothing.
    const tinyDate = "2026-06-21";
    const zone = MUMBAI.timezone;
    const start = dayStartMs(tinyDate, zone);
    const end = dayEndMs(tinyDate, zone);

    const base = computeSunCalculation(
      { ...MUMBAI, facingAzimuthDeg: 180, obstructionDistanceM: 18, obstructionHeightM: 0 },
      tinyDate,
      localMs(tinyDate, "12:00", zone),
    );
    expect(base.sunset).not.toBeNull();
    const sunsetMs = Date.parse(base.sunset!);

    // Last in-day 60 s sample that is still daylight.
    let lastDaylightSample = -1;
    for (let t = start; t < end; t += MINUTE_MS) {
      if (solarPosition(t, MUMBAI.latitude, MUMBAI.longitude).altitudeDeg > 0) lastDaylightSample = t;
    }
    expect(lastDaylightSample).toBeGreaterThan(0);
    const gapMs = sunsetMs - lastDaylightSample;
    expect(gapMs).toBeGreaterThan(0);
    expect(gapMs).toBeLessThan(MINUTE_MS);
    expect(MINUTE_MS - gapMs).toBeGreaterThan(5); // room for a sliver narrower than 60 s

    // Put the front-semicircle entry boundary slightly before the final
    // daylight sample. The sun (azimuth increasing toward sunset) enters the
    // facing window there and sets epsilon + gap milliseconds later, so the
    // sliver contains exactly that one sample and lasts < 60 s.
    const epsilonMs = Math.max(1, Math.floor((MINUTE_MS - gapMs - 2) / 2));
    const enterMs = lastDaylightSample - epsilonMs;
    const enterAzimuth = solarPosition(enterMs, MUMBAI.latitude, MUMBAI.longitude).azimuthDeg;
    // In-front semicircle is (facing - 90, facing + 90), so entering at
    // `enterAzimuth` in the late afternoon means facing = enterAzimuth + 90 - 360.
    const facingAzimuthDeg = (((enterAzimuth - 270) % 360) + 360) % 360;
    const tinyInput: SunSpotInput = {
      ...MUMBAI,
      facingAzimuthDeg,
      obstructionDistanceM: 18,
      obstructionHeightM: 0,
    };
    const nowMs = lastDaylightSample;

    // Preconditions: now is sunny analytically; the earlier window is kept.
    expect(classifyAt(tinyInput, nowMs)).toBe("sun");
    const result = computeSunCalculation(tinyInput, tinyDate, nowMs);
    expect(result.intervals.length).toBeGreaterThan(0);
    // No kept interval contains now — it lives only in the dropped sliver.
    expect(
      result.intervals.some(
        (iv) => Date.parse(iv.start) <= nowMs && nowMs < Date.parse(iv.end),
      ),
    ).toBe(false);
    expect(result.intervals.every((iv) => Date.parse(iv.end) <= nowMs)).toBe(true);
    // The kept morning/midday window ends before now, so the "shade" branches
    // cannot apply; the current state is still "sun" by analytic classification.
    expect(result.current).not.toBeNull();
    expect(result.current!.state).toBe("sun");
    // Fallback used the underlying sunny segment (ending at sunset), and the
    // sub-minute remainder is reported as "Only 1 min left.".
    expect(gapMs).toBeLessThan(MINUTE_MS);
    expect(result.advice).toBe(
      `Sun is on this spot until ${formatLocalTime(sunsetMs, zone)}. Good time to put clothes out. Only 1 min left.`,
    );
    expect(result.current!.message).toBe(result.advice);
    // The next transition after now is the sunset → down.
    expect(result.current!.nextTransitionAt).toBe(result.sunset);
    expect(result.current!.nextTransitionTo).toBe("down");
  });
});

describe("adversarial edge cases", () => {
  it("high-latitude day beginning in daylight keeps its early sunset before the later sunrise", () => {
    const tromso: SunSpotInput = {
      latitude: 69.6492,
      longitude: 18.9553,
      timezone: "Europe/Oslo",
      // North-facing sees the midnight sun around local midnight, so the early
      // daylight span is sunny; this also gives the first interval a clear end.
      facingAzimuthDeg: 0,
      obstructionDistanceM: 18,
      obstructionHeightM: 0,
    };
    const date = "2026-07-22";
    const zone = tromso.timezone;
    const result = computeSunCalculation(tromso, date, Date.parse("2026-07-22T12:00:00Z"));

    expect(result.sunrise).not.toBeNull();
    expect(result.sunset).not.toBeNull();
    const rise = Date.parse(result.sunrise!);
    const set = Date.parse(result.sunset!);
    // The local day starts in daylight, sets at ~00:38, rises at ~01:04, then
    // stays up past the next midnight. Both crossings must be reported.
    expect(set).toBeLessThan(rise);
    expect(set).toBeGreaterThan(dayStartMs(date, zone));
    expect(rise).toBeLessThan(dayEndMs(date, zone));
    expect(result.daylightMinutes).toBeGreaterThan(23 * 60);
    expect(result.daylightMinutes).toBeLessThan(24 * 60);
    // Exact sunrise & sunset instants are included in the sky path.
    expect(result.skyPath.some((point) => point.at === result.sunset)).toBe(true);
    expect(result.skyPath.some((point) => point.at === result.sunrise)).toBe(true);
    // The first sunny span covers the early daylight and ends at the early
    // sunset; the next starts at the day's later sunrise.
    expect(result.intervals.length).toBeGreaterThanOrEqual(2);
    expect(result.intervals[0].start).toBe(new Date(dayStartMs(date, zone)).toISOString());
    expect(result.intervals[0].end).toBe(result.sunset);
    expect(result.intervals[1].start).toBe(result.sunrise);
  });

  it("a dropped sub-60 s sunny sliver while today keeps current.state and advice consistent", () => {
    // Jaipur south-facing, 200 m away, wall top tuned so the only sunny span
    // on 2026-12-20 is ~54 s around local noon; it is dropped as < 60 s.
    const sliver: SunSpotInput = {
      ...JAIPUR,
      facingAzimuthDeg: 180,
      obstructionDistanceM: 200,
      obstructionHeightM: 165.8041,
    };
    const date = "2026-12-20";
    const nowMs = Date.parse("2026-12-20T06:54:06.000Z"); // 12:24:06 IST, inside the sliver
    const result = computeSunCalculation(sliver, date, nowMs);

    expect(result.date).toBe(date);
    expect(result.intervals).toEqual([]);
    expect(result.totalSunMinutes).toBe(0);
    expect(result.longestWindow).toBeNull();
    // The analytic current state is sun inside the dropped sliver.
    expect(classifyAt(sliver, nowMs)).toBe("sun");
    expect(result.current).not.toBeNull();
    expect(result.current!.state).toBe("sun");
    expect(result.advice).toMatch(/^Sun is on this spot until /);
    expect(result.advice).toMatch(/Good time to put clothes out\. Only 1 min left\.$/);
    expect(result.advice).not.toMatch(/No direct sun/);
    expect(result.current!.message).toBe(result.advice);
    expect(result.current!.nextTransitionTo).toBe("shade");
    expect(result.current!.nextTransitionAt).not.toBeNull();
    expect(Date.parse(result.current!.nextTransitionAt!)).toBeGreaterThan(nowMs);
  });

  it("nextTransitionTo always names a state different from the analytic current state", () => {
    // East balcony 12 m wall at 18 m passes due-south/azimuth-180 at about
    // 06:54:19.67Z; refinement can land up to 250 ms later. Sample immediately
    // before and across that crossing: just after the true crossing the state
    // is already shade, so the next transition must not be another "shade".
    const east = { ...DEMO_SPOTS[0] } as SunSpotInput;
    const base = Date.parse("2026-12-20T06:54:19.660Z");
    let sawShade = false;
    for (let offset = 0; offset <= 30; offset += 1) {
      const nowMs = base + offset;
      const result = computeSunCalculation(east, "2026-12-20", nowMs);
      const current = result.current!;
      if (current.state === "shade") sawShade = true;
      if (current.nextTransitionTo !== null) {
        expect(current.nextTransitionTo).not.toBe(current.state);
        expect(Date.parse(current.nextTransitionAt!)).toBeGreaterThan(nowMs);
      }
    }
    expect(sawShade).toBe(true);
    // After the crossing the next boundary is sunset → down.
    const after = computeSunCalculation(east, "2026-12-20", base + 20);
    expect(after.current!.state).toBe("shade");
    expect(after.current!.nextTransitionTo).toBe("down");
    expect(after.current!.nextTransitionAt).toBe(after.sunset);
  });
});
