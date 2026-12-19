/** "Sun windows" card: local-day timeline (00:00–24:00) + every kept sun interval. */
import { DateTime } from "luxon";
import type { Spot, SunCalculation } from "../../shared/types";
import {
  formatDayLabelWithYear,
  formatDuration,
  formatIntervalLine,
  formatIntervalRange,
  formatLocalTime,
  timezoneShort,
  windowCountLabel,
} from "../lib/format";
import { clampNumber, useElementWidth, useSvgId } from "../lib/hooks";
import { ClockIcon, SunIcon, SunriseIcon, SunsetIcon } from "./Icons";

function instantMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const dt = DateTime.fromISO(iso, { zone: "utc" });
  return dt.isValid ? dt.toMillis() : null;
}

function hhmm(hour: number): string {
  if (hour === 0 || hour === 24) return "12am";
  if (hour === 12) return "12pm";
  return hour < 12 ? `${hour}am` : `${hour - 12}pm`;
}

function describeTimeline(spot: Spot, calc: SunCalculation, tzShortLabel: string): string {
  const parts: string[] = [];
  parts.push(
    `Local-day timeline for ${spot.name} on ${formatDayLabelWithYear(calc.date)}, midnight to midnight ${tzShortLabel} time.`,
  );
  const rise = calc.sunrise ? formatLocalTime(calc.sunrise, calc.timezone) : null;
  const set = calc.sunset ? formatLocalTime(calc.sunset, calc.timezone) : null;
  if (rise || set) {
    parts.push(`Daylight runs from ${rise ?? "the start of the day"} to ${set ?? "the end of the day"}.`);
  } else {
    parts.push("There is no ordinary sunrise and sunset on this date at this location.");
  }
  if (calc.intervals.length > 0) {
    parts.push(
      `Direct sun: ${calc.intervals
        .map((interval) => `${formatIntervalRange(interval, calc.timezone)} (${formatDuration(interval.durationMinutes)})`)
        .join("; ")}.`,
    );
  } else {
    parts.push("No direct sun windows on this date.");
  }
  if (calc.current) {
    parts.push(`A vertical marker shows the current time, ${formatLocalTime(calc.current.at, calc.timezone)}.`);
  }
  return parts.join(" ");
}

export function SunWindowsCard({ spot, calc }: { spot: Spot; calc: SunCalculation }) {
  const baseId = useSvgId("timeline");
  const [wrapRef, measuredWidth] = useElementWidth<HTMLDivElement>(520);

  const W = Math.max(280, Math.min(900, Math.round(measuredWidth)));
  const H = 84;
  const pad = 2;
  const barTop = 27;
  const barH = 22;
  const barW = W - pad * 2;
  const tz = calc.timezone;
  const tzShort = timezoneShort(tz, calc.date);

  // Local-day bounds come from Luxon so DST days (23 or 25 h) still map correctly.
  const dayStart = DateTime.fromISO(calc.date, { zone: tz }).startOf("day");
  const dayEnd = dayStart.plus({ days: 1 }).startOf("day");
  const startMs = dayStart.isValid ? dayStart.toMillis() : 0;
  const endMs = dayEnd.isValid ? dayEnd.toMillis() : startMs + 24 * 60 * 60 * 1000;
  const spanMs = Math.max(1, endMs - startMs);

  const fracFromMs = (ms: number | null): number | null =>
    ms === null ? null : clampNumber((ms - startMs) / spanMs, 0, 1);
  const xAt = (frac: number) => pad + frac * barW;

  const riseMs = instantMs(calc.sunrise);
  const setMs = instantMs(calc.sunset);
  let dayStartFrac = fracFromMs(riseMs);
  let dayEndFrac = fracFromMs(setMs);
  // Polar day/night edge cases: the server gives null sunrise/sunset.
  if (riseMs === null && setMs === null) {
    if (calc.daylightMinutes >= 24 * 60 - 1) {
      dayStartFrac = 0;
      dayEndFrac = 1;
    } else {
      dayStartFrac = null;
      dayEndFrac = null;
    }
  } else if (riseMs === null && setMs !== null) {
    dayStartFrac = 0;
  } else if (riseMs !== null && setMs === null) {
    dayEndFrac = 1;
  }

  const daylightRect =
    dayStartFrac !== null && dayEndFrac !== null && dayEndFrac > dayStartFrac
      ? { x: xAt(dayStartFrac), w: Math.max(0, (dayEndFrac - dayStartFrac) * barW) }
      : null;

  const sunRects = calc.intervals
    .map((interval, index) => {
      const from = fracFromMs(instantMs(interval.start));
      const to = fracFromMs(instantMs(interval.end));
      if (from === null || to === null || to <= from) return null;
      const rawW = (to - from) * barW;
      return {
        key: `${interval.start}-${index}`,
        x: xAt(from),
        w: rawW > 0 ? Math.max(rawW, 2) : 0,
      };
    })
    .filter((rect): rect is { key: string; x: number; w: number } => rect !== null);

  const nowMs = calc.current ? instantMs(calc.current.at) : null;
  const nowFrac = fracFromMs(nowMs);
  const currentX = nowFrac === null ? null : clampNumber(xAt(nowFrac), pad + 6, W - pad - 6);
  const currentAnchor: "start" | "middle" | "end" =
    nowFrac === null ? "middle" : nowFrac > 0.86 ? "end" : nowFrac < 0.1 ? "start" : "middle";

  const minutesReadable = (minutes: number) => formatDuration(minutes);
  const hasWindows = calc.intervals.length > 0;

  return (
    <section className="card windows-card" data-testid="windows-card" aria-labelledby={`${baseId}-heading`}>
      <header className="card-head">
        <div>
          <p className="eyebrow">Local day</p>
          <h3 id={`${baseId}-heading`} className="card-title">
            Sun windows
          </h3>
        </div>
        <span className="chip chip-count">
          <ClockIcon size={14} />
          {windowCountLabel(calc.intervals.length)}
        </span>
      </header>

      <p className="day-extremes">
        <span className="day-extreme">
          <SunriseIcon size={15} />
          Sunrise
          <strong className="tnum">{calc.sunrise ? formatLocalTime(calc.sunrise, tz) : "—"}</strong>
        </span>
        <span className="day-extreme">
          <SunsetIcon size={15} />
          Sunset
          <strong className="tnum">{calc.sunset ? formatLocalTime(calc.sunset, tz) : "—"}</strong>
        </span>
      </p>

      <div className="timeline-block">
        <div className="timeline-topline">
          <span className="timeline-span-label">00:00–24:00 local</span>
          <span className="timeline-tz">
            {tzShort} · {tz}
          </span>
        </div>

        <div className="timeline-canvas" ref={wrapRef}>
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width={W}
            height={H}
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-labelledby={`${baseId}-title ${baseId}-desc`}
            data-testid="day-timeline"
            className="timeline-svg"
            style={{ width: "100%", height: "auto", display: "block" }}
          >
            <title id={`${baseId}-title`}>{`Local day timeline for ${spot.name} on ${formatDayLabelWithYear(calc.date)}`}</title>
            <desc id={`${baseId}-desc`}>{describeTimeline(spot, calc, tzShort)}</desc>

            <defs>
              <clipPath id={`${baseId}-clip`}>
                <rect x={pad} y={barTop} width={barW} height={barH} rx={7} />
              </clipPath>
            </defs>

            {/* Night base, blocked daylight, then direct-sun windows */}
            <rect x={pad} y={barTop} width={barW} height={barH} rx={7} fill="var(--timeline-night)" />
            <g clipPath={`url(#${baseId}-clip)`}>
              {daylightRect ? (
                <rect
                  x={daylightRect.x}
                  y={barTop}
                  width={daylightRect.w}
                  height={barH}
                  fill="var(--timeline-day)"
                />
              ) : null}
              {sunRects.map((rect) => (
                <rect
                  key={rect.key}
                  x={rect.x}
                  y={barTop}
                  width={rect.w}
                  height={barH}
                  rx={Math.min(3, rect.w / 2)}
                  fill="var(--timeline-sun)"
                />
              ))}
            </g>
            <rect
              x={pad}
              y={barTop}
              width={barW}
              height={barH}
              rx={7}
              fill="none"
              stroke="var(--timeline-frame)"
              strokeWidth={1}
            />

            {/* Hour ticks: minor every 3 h, labelled every 6 h */}
            {Array.from({ length: 9 }, (_, index) => index * 3).map((hour) => {
              const frac = hour / 24;
              const xPos = xAt(frac);
              const isMajor = hour % 6 === 0;
              const anchor = hour === 0 ? "start" : hour === 24 ? "end" : "middle";
              return (
                <g key={`hour-${hour}`}>
                  <line
                    x1={xPos}
                    x2={xPos}
                    y1={barTop + barH + 3}
                    y2={barTop + barH + (isMajor || hour === 3 || hour === 21 ? 8 : 6)}
                    stroke="var(--timeline-tick)"
                    strokeWidth={isMajor ? 1.2 : 1}
                    strokeLinecap="round"
                  />
                  {isMajor ? (
                    <text
                      x={xPos}
                      y={barTop + barH + 22}
                      textAnchor={anchor}
                      fontSize={11}
                      fontWeight={500}
                      fill="var(--timeline-label)"
                      className="tnum"
                    >
                      {hhmm(hour)}
                    </text>
                  ) : null}
                </g>
              );
            })}

            {/* Current-time marker: only when the server returned a live `current` */}
            {currentX !== null ? (
              <g data-testid="current-marker" className="timeline-now">
                <text
                  x={currentX}
                  y={11}
                  textAnchor={currentAnchor}
                  fontSize={11.5}
                  fontWeight={700}
                  fill="var(--timeline-now-label)"
                >
                  Now
                </text>
                <line
                  x1={currentX}
                  x2={currentX}
                  y1={15}
                  y2={barTop - 7}
                  stroke="#FBF8F1"
                  strokeWidth={4.5}
                  strokeOpacity={0.92}
                  strokeLinecap="round"
                />
                <line
                  x1={currentX}
                  x2={currentX}
                  y1={15}
                  y2={barTop - 7}
                  stroke="var(--timeline-now)"
                  strokeWidth={1.6}
                  strokeLinecap="round"
                />
                <path
                  d={`M${currentX - 4} ${barTop - 7} L${currentX + 4} ${barTop - 7} L${currentX} ${barTop - 1} Z`}
                  fill="var(--timeline-now)"
                  stroke="#FBF8F1"
                  strokeWidth={1}
                  strokeLinejoin="round"
                />
              </g>
            ) : null}
          </svg>
        </div>

        <ul className="timeline-legend" aria-label="Timeline legend">
          <li>
            <span className="t-swatch t-sun" aria-hidden="true" />
            Direct sun
          </li>
          <li>
            <span className="t-swatch t-day" aria-hidden="true" />
            Daylight, behind the wall
          </li>
          <li>
            <span className="t-swatch t-night" aria-hidden="true" />
            Night
          </li>
        </ul>
      </div>

      <div className="windows" data-testid="sun-windows">
        {hasWindows ? (
          <ol className="window-list" aria-label="Sun windows on this date">
            {calc.intervals.map((interval, index) => (
              <li key={`${interval.start}-${index}`} className="window-row" data-testid="sun-window-row">
                <span className="window-icon" aria-hidden="true">
                  <SunIcon size={15} />
                </span>
                <span className="window-text">
                  <span className="window-range tnum">{formatIntervalRange(interval, tz)}</span>{" "}
                  <span className="window-dot" aria-hidden="true">
                    ·
                  </span>{" "}
                  <span className="window-duration tnum">{formatDuration(interval.durationMinutes)}</span>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <div className="windows-empty">
            <p className="windows-empty-title">No direct sun windows on this date.</p>
            <p className="windows-empty-note">
              The sun stays below the horizon, or this spot’s facing and the wall opposite keep direct sun off it all
              day. The dashed parts of the sky path show that daylight.
            </p>
          </div>
        )}
      </div>

      <p className="windows-summary">
        <span className="windows-summary-label">Total</span>
        <strong className="tnum">{minutesReadable(calc.totalSunMinutes)}</strong>
        <span>of direct sun</span>
        <span className="dot-sep" aria-hidden="true">
          ·
        </span>
        <span>{windowCountLabel(calc.intervals.length)}</span>
      </p>
    </section>
  );
}
