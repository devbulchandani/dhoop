/** Side-by-side comparison of two spots on the selected date. */
import { useEffect, useState } from "react";
import type { Spot, SunCalculation } from "../../shared/types";
import type { CalcEntry } from "../lib/useSunCalcs";
import { calcStateFor } from "../lib/useSunCalcs";
import {
  calcHasSun,
  calcStatusPhrase,
  facingChip,
  facingName,
  formatAngle,
  formatAzimuth,
  formatDayLabelWithYear,
  formatDuration,
  formatIntervalRange,
  formatLocalTime,
  normalizeFacing,
} from "../lib/format";
import { ChevronDownIcon, ClockIcon, CompassIcon, MoonIcon, ShadeIcon, SunIcon } from "./Icons";
import { InlineNote } from "./States";

export interface CompareSectionProps {
  spots: Spot[];
  date: string;
  entries: Record<string, CalcEntry>;
  onRetry(spot: Spot): void;
  onAdd(): void;
}

interface Pair {
  a: string | null;
  b: string | null;
}

/** Defaults: East balcony vs West balcony when both exist, otherwise the first two spots. */
function reconcilePair(spots: Spot[], prev: Pair | null): Pair {
  if (spots.length === 0) return { a: null, b: null };
  if (spots.length === 1) return { a: spots[0].spotId, b: null };

  const prevA = prev && spots.some((spot) => spot.spotId === prev.a) ? prev.a : null;
  const prevB = prev && spots.some((spot) => spot.spotId === prev.b) ? prev.b : null;

  let a = prevA;
  let b = prevB;

  if (!a) a = spots.find((spot) => spot.name === "East balcony")?.spotId ?? spots[0].spotId;
  if (!b) {
    const west = spots.find((spot) => spot.name === "West balcony");
    b = west && west.spotId !== a ? west.spotId : spots.find((spot) => spot.spotId !== a)?.spotId ?? a;
  }
  if (!prevA && a === b) {
    b = spots.find((spot) => spot.spotId !== a)?.spotId ?? b;
  }
  return { a, b };
}

function measure(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

type Tone = "sun" | "shade" | "night" | "date" | "date-none";

function statusTone(calc: SunCalculation): Tone {
  if (calc.current) {
    if (calc.current.state === "sun") return "sun";
    if (calc.current.state === "shade") return "shade";
    return "night";
  }
  return calcHasSun(calc) ? "date" : "date-none";
}

function ToneIcon({ tone }: { tone: Tone }) {
  if (tone === "night") return <MoonIcon size={16} />;
  if (tone === "shade" || tone === "date-none") return <ShadeIcon size={16} />;
  return <SunIcon size={16} />;
}

export function CompareSection({ spots, date, entries, onRetry, onAdd }: CompareSectionProps) {
  const [pair, setPair] = useState<Pair>(() => reconcilePair(spots, null));

  useEffect(() => {
    setPair((prev) => {
      const next = reconcilePair(spots, prev);
      return next.a === prev.a && next.b === prev.b ? prev : next;
    });
  }, [spots]);

  // Reconcile during render too, so a just-added or just-removed spot never
  // flashes an empty select or a missing card for one frame.
  const effective = reconcilePair(spots, pair);

  const dateLabel = formatDayLabelWithYear(date);
  const spotA = effective.a ? spots.find((spot) => spot.spotId === effective.a) ?? null : null;
  const spotB = effective.b ? spots.find((spot) => spot.spotId === effective.b) ?? null : null;
  const stateA = calcStateFor(spotA ? entries[spotA.spotId] : undefined, date);
  const stateB = calcStateFor(spotB ? entries[spotB.spotId] : undefined, date);
  const maxTotal = Math.max(stateA.calc?.totalSunMinutes ?? 0, stateB.calc?.totalSunMinutes ?? 0);

  return (
    <section className="compare-section" data-testid="compare-section" aria-labelledby="compare-heading">
      <header className="section-head">
        <div>
          <p className="eyebrow">Side by side</p>
          <h2 id="compare-heading" className="section-title">
            Compare two spots
          </h2>
        </div>
        <p className="section-sub">
          Same date, same wall rules — on <strong className="tnum">{dateLabel}</strong>.
        </p>
      </header>

      {spots.length < 2 ? (
        <div className="compare-hint card" data-testid="compare-hint">
          <span className="compare-hint-icon" aria-hidden="true">
            <CompassIcon size={22} />
          </span>
          <div>
            <h3 className="compare-hint-title">Two spots make a comparison</h3>
            <p className="compare-hint-copy">
              {spots.length === 0
                ? "Save two spots and Dhoop will line them up here on the same date."
                : "Add a second spot to see two orientations — such as an east and a west balcony — measured against the same wall rules, side by side."}
            </p>
          </div>
          {spots.length === 1 ? (
            <button type="button" className="btn btn-quiet compare-hint-action" onClick={onAdd}>
              Add a spot
            </button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="compare-controls">
            <div className="compare-select-field">
              <label htmlFor="compare-a-select" className="compare-select-label">
                Spot A
              </label>
              <div className="select-wrap">
                <select
                  id="compare-a-select"
                  data-testid="spot-a-select"
                  className="select"
                  value={effective.a ?? ""}
                  onChange={(event) => setPair({ a: event.target.value, b: effective.b })}
                >
                  {spots.map((spot) => (
                    <option key={spot.spotId} value={spot.spotId}>
                      {spot.name}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon size={17} className="select-chevron" />
              </div>
            </div>

            <span className="compare-vs" aria-hidden="true">
              vs
            </span>

            <div className="compare-select-field">
              <label htmlFor="compare-b-select" className="compare-select-label">
                Spot B
              </label>
              <div className="select-wrap">
                <select
                  id="compare-b-select"
                  data-testid="spot-b-select"
                  className="select"
                  value={effective.b ?? ""}
                  onChange={(event) => setPair({ a: effective.a, b: event.target.value })}
                >
                  {spots.map((spot) => (
                    <option key={spot.spotId} value={spot.spotId}>
                      {spot.name}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon size={17} className="select-chevron" />
              </div>
            </div>
          </div>

          {effective.a !== null && effective.a === effective.b ? (
            <InlineNote>
              Spot A and Spot B are the same spot. Pick a different spot on one side to compare two orientations.
            </InlineNote>
          ) : null}

          <div className="compare-grid">
            {spotA ? (
              <CompareCard side="a" spot={spotA} date={date} entry={entries[spotA.spotId]} scaleMax={maxTotal} onRetry={onRetry} />
            ) : null}
            {spotB ? (
              <CompareCard side="b" spot={spotB} date={date} entry={entries[spotB.spotId]} scaleMax={maxTotal} onRetry={onRetry} />
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}

interface CompareCardProps {
  side: "a" | "b";
  spot: Spot;
  date: string;
  entry: CalcEntry | undefined;
  scaleMax: number;
  onRetry(spot: Spot): void;
}

function CompareCard({ side, spot, date, entry, scaleMax, onRetry }: CompareCardProps) {
  const state = calcStateFor(entry, date);
  const sideLabel = side === "a" ? "Spot A" : "Spot B";
  const testId = side === "a" ? "compare-a" : "compare-b";
  const city = spot.cityLabel || "Custom location";

  return (
    <article
      className="compare-card"
      data-testid={testId}
      aria-label={`${sideLabel}: ${spot.name}`}
      aria-busy={state.status === "loading" || undefined}
    >
      <header className="compare-card-head">
        <div className="compare-card-identity">
          <p className="compare-side-label">{sideLabel}</p>
          <h3 className="compare-name">{spot.name}</h3>
          <p className="compare-meta">
            {city} · Facing {facingName(spot.facingAzimuthDeg)} ({formatAzimuth(spot.facingAzimuthDeg)}°)
          </p>
        </div>
        <span className="compare-glyph" aria-hidden="true">
          {/* orientation needle SVG */}
          <svg
            width="46"
            height="46"
            viewBox="0 0 46 46"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <circle cx="23" cy="23" r="21" fill="#FBF8F1" stroke="#DDD4C4" strokeWidth="1" />
            <g stroke="#1F2933" strokeOpacity="0.42" strokeWidth="1.2" strokeLinecap="round">
              <path d="M23 3v3.4" />
              <path d="M43 23h-3.4" />
              <path d="M23 43v-3.4" />
              <path d="M3 23h3.4" />
            </g>
            <g transform={`rotate(${normalizeFacing(spot.facingAzimuthDeg)} 23 23)`}>
              <path d="M23 8.2L28.1 25.6L23 22.6L17.9 25.6L23 8.2Z" fill="#D97706" />
              <circle cx="23" cy="23" r="2.3" fill="#24313A" />
            </g>
          </svg>
        </span>
      </header>

      {state.status === "loading" ? (
        <div className="compare-loading">
          <span className="sr-only" role="status">
            Calculating sun for {spot.name}…
          </span>
          <span className="skeleton sk-line" style={{ width: "44%", height: 22 }} aria-hidden="true" />
          <span className="skeleton sk-line" style={{ width: "72%" }} aria-hidden="true" />
          <span className="skeleton sk-bar" aria-hidden="true" />
          <span className="skeleton sk-line" style={{ width: "82%" }} aria-hidden="true" />
          <span className="skeleton sk-line" style={{ width: "60%" }} aria-hidden="true" />
        </div>
      ) : null}

      {state.status === "error" ? (
        <div className="compare-error" role="alert">
          <span className="compare-error-icon" aria-hidden="true">
            <ShadeIcon size={18} />
          </span>
          <div>
            <p className="compare-error-title">
              {state.error?.status === 404
                ? "This spot is no longer available."
                : "We couldn’t calculate the sun for this spot."}
            </p>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => onRetry(spot)}>
              Try again
            </button>
          </div>
        </div>
      ) : null}

      {state.status === "ready" && state.calc ? (
        <CompareBody calc={state.calc} spot={spot} scaleMax={scaleMax} />
      ) : null}
    </article>
  );
}

function CompareBody({ calc, spot, scaleMax }: { calc: SunCalculation; spot: Spot; scaleMax: number }) {
  const tone = statusTone(calc);
  const tz = calc.timezone;
  const total = calc.totalSunMinutes;
  const pct = scaleMax > 0 ? Math.min(100, Math.max(0, (total / scaleMax) * 100)) : 0;
  const pctRounded = Math.round(pct);
  const longest = calc.longestWindow;
  const statusPhrase = calcStatusPhrase(calc);
  const safeScale = scaleMax > 0 ? scaleMax : 0;

  return (
    <>
      <p className={`compare-status tone-${tone}`}>
        <span className="compare-status-icon" aria-hidden="true">
          <ToneIcon tone={tone} />
        </span>
        <span data-testid="compare-status">{statusPhrase}</span>
      </p>

      <div className="compare-total-block">
        <p className="compare-total" data-testid="compare-total">
          <strong className="compare-total-number tnum">{formatDuration(total)}</strong>{" "}
          <span className="compare-total-suffix">of direct sun</span>
        </p>

        <div className="compare-bar-block">
          <div className="compare-bar-labels">
            <span>Direct sun</span>
            <span className="tnum">
              {safeScale > 0 ? `${pctRounded}% of the larger total` : "0 min on this date"}
            </span>
          </div>
          <div
            className="compare-bar-track"
            role="img"
            aria-label={`${spot.name}: ${formatDuration(total)} of direct sun, ${pctRounded} percent of the larger total`}
          >
            <div
              className="compare-bar-fill"
              data-testid="compare-bar"
              data-minutes={total}
              data-scale-max={safeScale}
              style={{ width: `${pct.toFixed(2)}%` }}
            />
          </div>
        </div>
      </div>

      <dl className="compare-facts">
        <div className="compare-fact">
          <dt>Longest window</dt>
          <dd className="tnum" data-testid="compare-longest">
            {longest
              ? `${formatIntervalRange(longest, tz)} · ${formatDuration(longest.durationMinutes)}`
              : "No sun window"}
          </dd>
        </div>
        <div className="compare-fact">
          <dt>Opposite wall</dt>
          <dd>
            <span className="tnum">{formatAngle(calc.obstructionElevationDeg)} above horizon</span>
            <span className="compare-fact-sub tnum">
              {measure(spot.obstructionDistanceM)} m away · {measure(spot.obstructionHeightM)} m high
            </span>
          </dd>
        </div>
        <div className="compare-fact">
          <dt>Sunrise · sunset</dt>
          <dd className="tnum">
            {calc.sunrise ? formatLocalTime(calc.sunrise, tz) : "—"} · {calc.sunset ? formatLocalTime(calc.sunset, tz) : "—"}
          </dd>
        </div>
      </dl>

      <div className="compare-windows-block">
        <h4 className="compare-subhead">
          All sun windows
          <span className="compare-window-count tnum">
            <ClockIcon size={13} />
            {calc.intervals.length}
          </span>
        </h4>
        {calc.intervals.length > 0 ? (
          <ul className="compare-window-list" data-testid="compare-windows" aria-label={`Sun windows for ${spot.name}`}>
            {calc.intervals.map((interval, index) => (
              <li key={`${interval.start}-${index}`} className="compare-window-row">
                <span className="compare-window-sun" aria-hidden="true">
                  <SunIcon size={14} />
                </span>
                <span className="compare-window-text tnum">
                  {formatIntervalRange(interval, tz)}{" "}
                  <span className="window-dot" aria-hidden="true">
                    ·
                  </span>{" "}
                  {formatDuration(interval.durationMinutes)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="compare-windows-empty" data-testid="compare-windows">
            No direct sun windows on this date.
          </p>
        )}
      </div>
    </>
  );
}

export default CompareSection;
