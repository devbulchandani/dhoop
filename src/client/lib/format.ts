/** Formatting, time-zone, and orientation helpers shared by Dhoop components. */
import { DateTime } from "luxon";
import { LIMITS } from "../../shared/constants";
import type { CurrentState, SunCalculation, SunInterval } from "../../shared/types";

const EN = "en-US";

function safeZone(timezone: string | null | undefined): string {
  const zone = (timezone ?? "").trim();
  if (!zone) return "UTC";
  try {
    const resolved = new Intl.DateTimeFormat(EN, { timeZone: zone }).resolvedOptions().timeZone;
    return resolved || "UTC";
  } catch {
    return "UTC";
  }
}

function clampIsoDate(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value < LIMITS.MIN_DATE) return LIMITS.MIN_DATE;
  if (value > LIMITS.MAX_DATE) return LIMITS.MAX_DATE;
  return value;
}

/** Today's calendar date in a spot's time zone, clamped to the supported range. */
export function todayInZone(timezone?: string | null): string {
  const iso = DateTime.now().setZone(safeZone(timezone)).toISODate();
  return clampIsoDate(iso) ?? LIMITS.MIN_DATE;
}

export function isValidDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = DateTime.fromISO(value, { zone: "utc" });
  return parsed.isValid && parsed.toISODate() === value && value >= LIMITS.MIN_DATE && value <= LIMITS.MAX_DATE;
}

export function clampDate(value: string): string {
  return clampIsoDate(value) ?? LIMITS.MIN_DATE;
}

/** Zone-independent ±days arithmetic on YYYY-MM-DD, clamped to the supported range. */
export function addDays(date: string, days: number): string {
  const base = DateTime.fromISO(date, { zone: "utc" });
  const next = base.isValid ? base.plus({ days }).toISODate() : null;
  return clampDate(next ?? date);
}

export function formatDayLabel(date: string): string {
  return DateTime.fromISO(date, { zone: "utc" }).setLocale(EN).toFormat("ccc, d LLL");
}

export function formatDayLabelWithYear(date: string): string {
  return DateTime.fromISO(date, { zone: "utc" }).setLocale(EN).toFormat("ccc, d LLL yyyy");
}

export function formatDateFull(date: string): string {
  return DateTime.fromISO(date, { zone: "utc" }).setLocale(EN).toFormat("cccc, d LLLL yyyy");
}

/** "10:20 AM" in the spot's own time zone. */
export function formatLocalTime(iso: string, timezone: string): string {
  return DateTime.fromISO(iso, { zone: "utc" }).setZone(safeZone(timezone)).setLocale(EN).toFormat("h:mm a");
}

/** "10:20 AM – 12:20 PM" (en dash, spot-local 12-hour times). */
export function formatIntervalRange(interval: Pick<SunInterval, "start" | "end">, timezone: string): string {
  return `${formatLocalTime(interval.start, timezone)} – ${formatLocalTime(interval.end, timezone)}`;
}

/**
 * Mirrors the server's formatDuration: "45 min" (or "0 min") under an hour,
 * otherwise "2 h 00 min" with zero-padded minutes.
 */
export function formatDuration(minutes: number): string {
  const safe = Number.isFinite(minutes) && minutes > 0 ? minutes : 0;
  // Match the server exactly: round to one decimal first, then to whole minutes.
  const totalMinutes = Math.round(Math.round(safe * 10) / 10);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours} h ${String(mins).padStart(2, "0")} min`;
}

export function formatIntervalLine(interval: Pick<SunInterval, "start" | "end" | "durationMinutes">, timezone: string): string {
  return `${formatIntervalRange(interval, timezone)} · ${formatDuration(interval.durationMinutes)}`;
}

/** Friendly zone abbreviation: IST for India, otherwise the date's short offset name. */
export function timezoneShort(timezone: string, date: string): string {
  if (timezone === "Asia/Kolkata" || timezone === "Asia/Calcutta" || timezone === "Asia/Calcutta") return "IST";
  const dt = DateTime.fromISO(date, { zone: safeZone(timezone) }).setLocale(EN);
  return dt.offsetNameShort || timezone;
}

export function timezoneLabel(timezone: string, date: string): string {
  return `${timezoneShort(timezone, date)} · ${timezone}`;
}

/** Normalize any facing to [0, 360). */
export function normalizeFacing(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const normalized = ((deg % 360) + 360) % 360;
  return Math.abs(normalized - 360) < 1e-9 || Math.abs(normalized) < 1e-9 ? 0 : normalized;
}

const FACING_NAMES = [
  "North",
  "North-east",
  "East",
  "South-east",
  "South",
  "South-west",
  "West",
  "North-west",
] as const;

export function facingName(deg: number): string {
  const index = Math.round(normalizeFacing(deg) / 45) % 8;
  return FACING_NAMES[index];
}

/** Whole degrees when possible, otherwise one decimal; never a trailing ".0". */
export function formatAzimuth(deg: number): string {
  const normalized = normalizeFacing(deg);
  const rounded = Math.round(normalized * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** "East · 90°" */
export function facingChip(deg: number): string {
  return `${facingName(deg)} · ${formatAzimuth(deg)}°`;
}

/** One decimal place with a degree sign: "33.7°". */
export function formatAngle(deg: number): string {
  return `${deg.toFixed(1)}°`;
}

/** Client-side geometric readout for the editor (atan2(height, distance)), null when not computable. */
export function obstructionAngleFor(heightM: number | null, distanceM: number | null): number | null {
  if (heightM === null || distanceM === null) return null;
  if (!Number.isFinite(heightM) || !Number.isFinite(distanceM)) return null;
  if (heightM < 0 || distanceM <= 0) return null;
  return (Math.atan2(heightM, distanceM) * 180) / Math.PI;
}

export function localDayBounds(date: string, timezone: string): { startMs: number; endMs: number } {
  const start = DateTime.fromISO(date, { zone: safeZone(timezone) }).startOf("day");
  // `.startOf("day")` matters on the rare zones whose DST jump is at 00:00:
  // the next local day then begins at 01:00 wall time, not 24 elapsed hours later.
  return {
    startMs: start.toMillis(),
    endMs: start.plus({ days: 1 }).startOf("day").toMillis(),
  };
}

/** Fraction (0..1) of the local calendar day at which an instant falls. */
export function localDayFraction(instantMs: number, date: string, timezone: string): number {
  const { startMs, endMs } = localDayBounds(date, timezone);
  const span = endMs - startMs;
  if (!Number.isFinite(instantMs) || span <= 0) return 0;
  return Math.min(1, Math.max(0, (instantMs - startMs) / span));
}

export function calcHasSun(calc: SunCalculation): boolean {
  return calc.totalSunMinutes > 0 || calc.intervals.length > 0;
}

export function currentHeading(state: CurrentState): string {
  if (state === "sun") return "Sun is on this spot now";
  if (state === "shade") return "Shade right now";
  return "Sun is down";
}

export function neutralDateHeading(hasSun: boolean): string {
  return hasSun ? "Sun on this date" : "No direct sun on this date";
}

/**
 * Server-driven status phrase for today (from calculation.current) or a neutral
 * date phrase. Never uses "now" wording when the server returned no `current`.
 */
export function calcStatusPhrase(calc: SunCalculation): string {
  if (calc.current) return currentHeading(calc.current.state);
  return neutralDateHeading(calcHasSun(calc));
}

export function hasSunTime(totalMinutes: number, intervals: SunInterval[]): boolean {
  return totalMinutes > 0 || intervals.length > 0;
}

/** "2 h 20 min" style duration with a readable secondary count. */
export function windowCountLabel(count: number): string {
  return count === 1 ? "1 window" : `${count} windows`;
}

/** SVG-safe id for gradients/clip paths derived from React's useId (handled in hooks). */
export function uniqueSvgKey(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, "");
}
