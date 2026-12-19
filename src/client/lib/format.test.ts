import { describe, expect, it } from "vitest";
import { DateTime } from "luxon";
import {
  facingChip,
  formatDuration,
  localDayBounds,
  localDayFraction,
  obstructionAngleFor,
} from "./format";

describe("format helpers", () => {
  it("formats durations the same way as the server (0.1 min pre-round, then whole minutes)", () => {
    expect(formatDuration(0)).toBe("0 min");
    expect(formatDuration(0.44)).toBe("0 min");
    expect(formatDuration(0.49)).toBe("1 min"); // 0.49 → 0.5 → 1
    expect(formatDuration(44.6)).toBe("45 min");
    expect(formatDuration(56)).toBe("56 min");
    // 104.49 and 104.5 are the real East/West totals on 20 Dec 2026; both show 1 h 45 min.
    expect(formatDuration(104.49)).toBe("1 h 45 min");
    expect(formatDuration(104.5)).toBe("1 h 45 min");
    expect(formatDuration(120)).toBe("2 h 00 min");
    expect(formatDuration(-5)).toBe("0 min");
    expect(formatDuration(Number.NaN)).toBe("0 min");
  });

  it("derives obstruction elevation and facing chips", () => {
    expect(obstructionAngleFor(12, 18)).toBeCloseTo(33.6900675, 6);
    expect(obstructionAngleFor(40, 18)).toBeCloseTo(65.7722547, 6);
    expect(obstructionAngleFor(5, 10)).toBeCloseTo(26.565051, 5);
    expect(obstructionAngleFor(0, 18)).toBe(0);
    expect(obstructionAngleFor(12, 0)).toBeNull();
    expect(facingChip(90)).toBe("East · 90°");
    expect(facingChip(270)).toBe("West · 270°");
    expect(facingChip(0)).toBe("North · 0°");
  });

  it("handles 23-hour and 25-hour DST local days in New York", () => {
    const spring = localDayBounds("2026-03-08", "America/New_York");
    const fall = localDayBounds("2026-11-01", "America/New_York");
    expect((spring.endMs - spring.startMs) / 3_600_000).toBe(23);
    expect((fall.endMs - fall.startMs) / 3_600_000).toBe(25);
    expect(DateTime.fromMillis(spring.endMs, { zone: "America/New_York" }).toISO()).toBe(
      "2026-03-09T00:00:00.000-04:00",
    );
    expect(DateTime.fromMillis(fall.endMs, { zone: "America/New_York" }).toISO()).toBe(
      "2026-11-02T00:00:00.000-05:00",
    );
  });

  it("handles a DST day whose local midnight is skipped (America/Santiago, 2026-09-06)", () => {
    const zone = "America/Santiago";
    const bounds = localDayBounds("2026-09-06", zone);
    // The local day starts at 01:00 (-03) and ends at the next day's 00:00 (-03):
    // 23 real hours, not 24. The server computes the same bounds.
    expect(DateTime.fromMillis(bounds.startMs, { zone }).toISO()).toBe("2026-09-06T01:00:00.000-03:00");
    expect(DateTime.fromMillis(bounds.endMs, { zone }).toISO()).toBe("2026-09-07T00:00:00.000-03:00");
    expect((bounds.endMs - bounds.startMs) / 3_600_000).toBe(23);
    // 16:00Z is 13:00 local; 12 elapsed hours into a 23-hour day = 12/23.
    expect(localDayFraction(Date.parse("2026-09-06T16:00:00Z"), "2026-09-06", zone)).toBeCloseTo(12 / 23, 8);
    expect(localDayFraction(bounds.startMs, "2026-09-06", zone)).toBe(0);
    expect(localDayFraction(bounds.endMs, "2026-09-06", zone)).toBe(1);
  });

  it("handles a 23.5-hour DST day (Australia/Lord_Howe, 2026-10-04)", () => {
    const bounds = localDayBounds("2026-10-04", "Australia/Lord_Howe");
    expect((bounds.endMs - bounds.startMs) / 3_600_000).toBe(23.5);
    expect(DateTime.fromMillis(bounds.endMs, { zone: "Australia/Lord_Howe" }).toISO()).toBe(
      "2026-10-05T00:00:00.000+11:00",
    );
  });
});
