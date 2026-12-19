/**
 * Real-data sky path chart: azimuth (0–360°, north at both ends) against
 * geometric altitude (0–90°). Drawn responsively with a measured viewBox so
 * labels stay at a legible pixel size on phones as well as desktops.
 */
import type { SunCalculation, SunSkyPoint, Spot } from "../../shared/types";
import {
  calcHasSun,
  facingChip,
  facingName,
  formatAngle,
  formatAzimuth,
  formatDayLabelWithYear,
  formatDuration,
  formatIntervalRange,
  formatLocalTime,
  normalizeFacing,
  timezoneShort,
} from "../lib/format";
import { clampNumber, useElementWidth, useSvgId } from "../lib/hooks";
import { CompassIcon } from "./Icons";

interface SkySegment {
  state: "sun" | "shade";
  points: Array<{ az: number; alt: number }>;
}

/** Split the day path at horizon crossings, state changes and azimuth wraparound. */
function buildPathSegments(points: SunSkyPoint[]): SkySegment[] {
  const segments: SkySegment[] = [];
  let current: SkySegment | null = null;
  let last: { az: number; alt: number } | null = null;

  for (const point of points) {
    if (!Number.isFinite(point.altitudeDeg) || !Number.isFinite(point.azimuthDeg) || point.altitudeDeg < 0) {
      current = null;
      last = null;
      continue;
    }
    const next = { az: point.azimuthDeg, alt: point.altitudeDeg };
    const state: "sun" | "shade" = point.state === "sun" ? "sun" : "shade";
    const wraps = last !== null && Math.abs(next.az - last.az) > 180;

    if (!current || wraps) {
      current = { state, points: [next] };
      segments.push(current);
    } else if (current.state !== state) {
      // Join at the boundary sample so the line never breaks visibly, while the
      // two halves keep their distinct stroke styles.
      current = { state, points: [last!, next] };
      segments.push(current);
    } else {
      current.points.push(next);
    }
    last = next;
  }
  return segments;
}

/** Azimuth intervals (degrees, non-wrapping) for the half-space facing ± 90°. */
function frontSegments(facing: number): Array<{ a: number; b: number }> {
  const f = normalizeFacing(facing);
  const rawStart = f - 90;
  const rawEnd = f + 90;
  if (rawStart < 0) {
    return [
      { a: rawStart + 360, b: 360 },
      { a: 0, b: rawEnd },
    ];
  }
  if (rawEnd > 360) {
    return [
      { a: rawStart, b: 360 },
      { a: 0, b: rawEnd - 360 },
    ];
  }
  return [{ a: rawStart, b: rawEnd }];
}

function pathData(segment: SkySegment, x: (az: number) => number, y: (alt: number) => number): string {
  return segment.points
    .map((point, index) => `${index === 0 ? "M" : "L"}${x(point.az).toFixed(1)} ${y(point.alt).toFixed(1)}`)
    .join(" ");
}

function xLabelAnchor(xPx: number, left: number, right: number): "start" | "middle" | "end" {
  if (xPx < left + 70) return "start";
  if (xPx > right - 70) return "end";
  return "middle";
}

function describeChart(spot: Spot, calc: SunCalculation): string {
  const parts: string[] = [];
  const facing = `${facingName(spot.facingAzimuthDeg)} ${formatAzimuth(spot.facingAzimuthDeg)} degrees`;
  parts.push(`Sky path for ${spot.name} on ${formatDayLabelWithYear(calc.date)}.`);
  parts.push(`The spot faces ${facing}.`);
  parts.push(
    "Azimuth runs along the bottom from north on the left, through east, south and west, back to north on the right. Altitude above the horizon runs up the left from 0 to 90 degrees.",
  );
  parts.push(
    `A pale band marks the half-space in front of the spot. A dark line marks the top of the opposite wall, which blocks the sun below ${formatAngle(calc.obstructionElevationDeg)} across that band.`,
  );

  if (calc.sunrise || calc.sunset) {
    const rise = calc.sunrise ? formatLocalTime(calc.sunrise, calc.timezone) : "no sunrise";
    const set = calc.sunset ? formatLocalTime(calc.sunset, calc.timezone) : "no sunset";
    parts.push(`Sunrise is at ${rise} and sunset is at ${set} local time.`);
  } else {
    parts.push("The sun does not rise or set on this date at this location.");
  }

  if (calc.intervals.length > 0) {
    parts.push(
      `Solid amber line segments show direct sun; dashed slate portions are daylight blocked by the wall or outside the half-space in front. Direct sun windows: ${calc.intervals
        .map((interval) => formatIntervalRange(interval, calc.timezone))
        .join("; ")}.`,
    );
  } else {
    parts.push("There is no direct sun on this date, so no amber segment appears.");
  }

  if (calc.current) {
    if (calc.current.state === "down") {
      parts.push("At the current time the sun is below the horizon.");
    } else {
      parts.push(
        `At the current time the sun is ${Math.round(calc.current.altitudeDeg)} degrees above the horizon at ${Math.round(
          normalizeFacing(calc.current.azimuthDeg),
        )} degrees azimuth, ${calc.current.state === "sun" ? "in direct sun" : "blocked by the opposite wall"}.`,
      );
    }
  }
  return parts.join(" ");
}

export function SkyChart({ spot, calc }: { spot: Spot; calc: SunCalculation }) {
  const baseId = useSvgId("sky");
  const [wrapRef, measuredWidth] = useElementWidth<HTMLDivElement>(640);

  const W = Math.max(280, Math.min(960, Math.round(measuredWidth)));
  const compact = W < 470;
  const H = Math.round(clampNumber(W * (compact ? 0.72 : 0.55), 240, 348));
  const margin = compact ? { top: 22, right: 12, bottom: 32, left: 36 } : { top: 26, right: 18, bottom: 38, left: 46 };
  const plotW = W - margin.left - margin.right;
  const plotH = H - margin.top - margin.bottom;
  const left = margin.left;
  const right = left + plotW;
  const top = margin.top;
  const bottom = top + plotH;

  const x = (az: number) => left + (clampNumber(az, 0, 360) / 360) * plotW;
  const y = (alt: number) => top + (1 - clampNumber(alt, 0, 90) / 90) * plotH;

  const wallAlt = clampNumber(calc.obstructionElevationDeg, 0, 89.5);
  const wallY = y(wallAlt);
  const wallLabelBelow = wallAlt > 72;
  const wallLabelY = wallLabelBelow ? wallY + 16 : wallY - 9;
  const showBandCaption = wallAlt <= 72;

  const bands = frontSegments(spot.facingAzimuthDeg);
  const widestBand = bands.reduce((best, band) => (band.b - band.a > best.b - best.a ? band : best), bands[0]);
  const bandCenterAz = (widestBand.a + widestBand.b) / 2;
  const bandCenterX = x(bandCenterAz);
  const wallLabelAnchor = xLabelAnchor(bandCenterX, left, right);
  const wallLabelX = clampNumber(bandCenterX, left + 8, right - 8);

  const segments = buildPathSegments(calc.skyPath);
  const descText = describeChart(spot, calc);
  const dateLabel = formatDayLabelWithYear(calc.date);
  const tz = calc.timezone;
  const tzShort = timezoneShort(tz, calc.date);
  const hasSun = calcHasSun(calc);

  const current = calc.current;
  const marker =
    current && current.state !== "down" && current.altitudeDeg > 0
      ? {
          cx: x(normalizeFacing(current.azimuthDeg)),
          cy: y(clampNumber(current.altitudeDeg, 0, 90)),
        }
      : null;

  let markerLabelX = 0;
  let markerLabelY = 0;
  let markerLabelAnchor: "start" | "end" = "start";
  if (marker) {
    markerLabelAnchor = marker.cx > right - 86 ? "end" : "start";
    markerLabelX = marker.cx + (markerLabelAnchor === "start" ? 13 : -13);
    markerLabelY = marker.cy < top + 40 ? marker.cy + 22 : marker.cy - 11;
    markerLabelX = clampNumber(markerLabelX, left + 6, right - 6);
    markerLabelY = clampNumber(markerLabelY, top + 12, bottom - 6);
  }

  const intervalText =
    calc.intervals.length > 0
      ? calc.intervals.map((interval) => formatIntervalRange(interval, tz)).join("; ")
      : "None on this date";

  return (
    <section className="card chart-card" data-testid="sky-chart-card" aria-labelledby={`${baseId}-heading`}>
      <header className="card-head">
        <div>
          <p className="eyebrow">Sky path</p>
          <h3 id={`${baseId}-heading`} className="card-title">
            Where the sun travels
          </h3>
        </div>
        <span className="chip chip-facing">
          <CompassIcon size={14} />
          Facing {facingChip(spot.facingAzimuthDeg)}
        </span>
      </header>

      <ul className="chart-legend" aria-label="Chart legend">
        <li>
          <span className="swatch swatch-band" aria-hidden="true" />
          In front of this spot
        </li>
        <li>
          <span className="swatch swatch-sun" aria-hidden="true" />
          Direct sun
        </li>
        <li>
          <span className="swatch swatch-shade" aria-hidden="true" />
          Daylight, blocked
        </li>
        <li>
          <span className="swatch swatch-wall" aria-hidden="true" />
          Opposite wall
        </li>
      </ul>

      <div className="sky-chart-canvas" ref={wrapRef}>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-labelledby={`${baseId}-title ${baseId}-desc`}
          data-testid="sky-chart"
          className="sky-svg"
          style={{ width: "100%", height: "auto", display: "block" }}
        >
          <title id={`${baseId}-title`}>{`Sky path for ${spot.name} on ${dateLabel}`}</title>
          <desc id={`${baseId}-desc`}>{descText}</desc>

          {/* In-front half-space band + the part of it hidden below the wall top */}
          {bands.map((band) => (
            <g key={`band-${band.a}-${band.b}`}>
              <rect
                x={x(band.a)}
                y={top}
                width={Math.max(0, x(band.b) - x(band.a))}
                height={plotH}
                fill="var(--chart-band)"
              />
              <rect
                x={x(band.a)}
                y={wallY}
                width={Math.max(0, x(band.b) - x(band.a))}
                height={Math.max(0, bottom - wallY)}
                fill="var(--chart-band-blocked)"
              />
            </g>
          ))}

          {/* Altitude grid + labels */}
          {[0, 30, 60, 90].map((alt) => (
            <g key={`alt-${alt}`}>
              <line
                x1={left}
                x2={right}
                y1={y(alt)}
                y2={y(alt)}
                stroke="var(--chart-grid)"
                strokeWidth={alt === 0 ? 1.2 : 1}
                strokeDasharray={alt === 0 ? undefined : "3 5"}
              />
              <text
                x={left - 8}
                y={y(alt)}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize={12}
                fontWeight={alt === 0 || alt === 90 ? 600 : 500}
                fill="var(--chart-axis-text)"
                className="tnum"
              >
                {alt}°
              </text>
            </g>
          ))}

          {/* Azimuth grid + cardinal labels (N at 0 and 360) */}
          {[90, 180, 270].map((az) => (
            <line
              key={`az-${az}`}
              x1={x(az)}
              x2={x(az)}
              y1={top}
              y2={bottom}
              stroke="var(--chart-grid)"
              strokeWidth={1}
              strokeDasharray="3 5"
            />
          ))}
          {(
            [
              [0, "N"],
              [90, "E"],
              [180, "S"],
              [270, "W"],
              [360, "N"],
            ] as Array<[number, string]>
          ).map(([az, label], index) => (
            <g key={`cardinal-${label}-${index}`}>
              <line
                x1={x(az)}
                x2={x(az)}
                y1={bottom}
                y2={bottom + 5}
                stroke="var(--chart-axis-line)"
                strokeWidth={1.4}
                strokeLinecap="round"
              />
              <text
                x={x(az)}
                y={bottom + (compact ? 20 : 22)}
                textAnchor="middle"
                fontSize={12.5}
                fontWeight={700}
                fill="var(--chart-cardinal)"
              >
                {label}
              </text>
            </g>
          ))}

          {/* Plot frame */}
          <rect x={left} y={top} width={plotW} height={plotH} fill="none" stroke="var(--chart-frame)" strokeWidth={1.2} />

          {/* Band caption (only when it cannot collide with the wall annotation) */}
          {showBandCaption ? (
            <text
              x={clampNumber(bandCenterX, left + 8, right - 8)}
              y={top + 15}
              textAnchor={wallLabelAnchor}
              fontSize={12}
              fontWeight={600}
              fill="var(--chart-band-caption)"
            >
              In front of this spot
            </text>
          ) : null}

          {/* Opposite wall line across the in-front band(s) + annotation */}
          {bands.map((band) => (
            <line
              key={`wall-${band.a}-${band.b}`}
              x1={x(band.a)}
              x2={x(band.b)}
              y1={wallY}
              y2={wallY}
              stroke="var(--chart-wall)"
              strokeWidth={1.9}
              strokeLinecap="round"
            />
          ))}
          <text
            x={wallLabelX}
            y={wallLabelY}
            textAnchor={wallLabelAnchor}
            fontSize={12}
            fontWeight={700}
            fill="var(--chart-wall-label)"
            className="chart-halo-label"
          >
            {`Opposite wall · ${Math.round(calc.obstructionElevationDeg)}°`}
          </text>

          {/* Sun path: wide pale underlay + solid amber for sun, dotted slate for blocked day */}
          {segments.map((segment, index) => {
            if (segment.points.length === 1) {
              const only = segment.points[0];
              return (
                <circle
                  key={`p-${index}`}
                  cx={x(only.az)}
                  cy={y(only.alt)}
                  r={segment.state === "sun" ? 2.6 : 1.8}
                  fill={segment.state === "sun" ? "var(--chart-sun)" : "var(--chart-shade)"}
                />
              );
            }
            const d = pathData(segment, x, y);
            if (segment.state === "sun") {
              return (
                <g key={`p-${index}`}>
                  <path
                    d={d}
                    fill="none"
                    stroke="var(--chart-sun-halo)"
                    strokeWidth={11}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeOpacity={0.55}
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke="var(--chart-sun)"
                    strokeWidth={3.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              );
            }
            return (
              <path
                key={`p-${index}`}
                d={d}
                fill="none"
                stroke="var(--chart-shade)"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="1.5 6.5"
              />
            );
          })}

          {/* Current sun marker: only when the server returned a live `current` and the sun is up */}
          {marker ? (
            <g data-testid="chart-sun-marker" className="chart-sun-marker">
              <circle className="sun-halo" cx={marker.cx} cy={marker.cy} r={11} fill="var(--chart-sun-halo)" />
              <circle cx={marker.cx} cy={marker.cy} r={5.8} fill="var(--chart-sun)" stroke="#FBF8F1" strokeWidth={2} />
              <circle cx={marker.cx} cy={marker.cy} r={1.8} fill="#FFF7E6" />
              <text
                x={markerLabelX}
                y={markerLabelY}
                textAnchor={markerLabelAnchor}
                fontSize={12}
                fontWeight={700}
                fill="var(--chart-now-label)"
                className="chart-halo-label"
              >
                Sun now
              </text>
            </g>
          ) : null}
        </svg>
      </div>

      <p className="chart-note">
        Clear-sky geometry (not a weather forecast): direct sun only, modelled as a flat facade facing the opposite
        wall.
      </p>

      <details className="chart-text">
        <summary>Chart details in text</summary>
        <dl className="chart-facts">
          <div>
            <dt>Sunrise</dt>
            <dd className="tnum">{calc.sunrise ? formatLocalTime(calc.sunrise, tz) : "No sunrise on this date"}</dd>
          </div>
          <div>
            <dt>Sunset</dt>
            <dd className="tnum">{calc.sunset ? formatLocalTime(calc.sunset, tz) : "No sunset on this date"}</dd>
          </div>
          <div>
            <dt>Sun windows</dt>
            <dd className="tnum">{hasSun ? intervalText : "No direct sun windows on this date"}</dd>
          </div>
          <div>
            <dt>Opposite wall</dt>
            <dd className="tnum">
              Blocks the sun below {formatAngle(calc.obstructionElevationDeg)} above the horizon across the half-space
              in front ({facingName(spot.facingAzimuthDeg)}, {formatAzimuth(spot.facingAzimuthDeg)}° facing)
            </dd>
          </div>
          {current ? (
            <div>
              <dt>Now</dt>
              <dd className="tnum">
                {current.state === "down"
                  ? "Sun below the horizon"
                  : `${current.state === "sun" ? "In direct sun" : "In shade"} — ${Math.round(
                      current.altitudeDeg,
                    )}° above the horizon at ${Math.round(normalizeFacing(current.azimuthDeg))}° azimuth`}
              </dd>
            </div>
          ) : null}
          <div>
            <dt>Total direct sun</dt>
            <dd className="tnum">
              {formatDuration(calc.totalSunMinutes)} · {dateLabel} · {tzShort} ({tz})
            </dd>
          </div>
        </dl>
      </details>
    </section>
  );
}
