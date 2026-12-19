/** Selected-spot status surface: live today state or a neutral dated summary. */
import type { Spot, SunCalculation } from "../../shared/types";
import {
  calcHasSun,
  formatDayLabelWithYear,
  formatDuration,
  formatIntervalRange,
  timezoneShort,
} from "../lib/format";
import {
  CalendarIcon,
  ClockIcon,
  CompassIcon,
  MoonIcon,
  ShadeIcon,
  StatusRings,
  SunIcon,
} from "./Icons";

export interface StatusBandProps {
  spot: Spot;
  calc: SunCalculation;
}

type Variant = "sun" | "shade" | "night" | "date" | "date-none";

function bandState(calc: SunCalculation): {
  variant: Variant;
  heading: string;
  eyebrow: string;
} {
  if (calc.current) {
    if (calc.current.state === "sun") {
      return { variant: "sun", heading: "Sun is on this spot now", eyebrow: "Right now" };
    }
    if (calc.current.state === "shade") {
      return { variant: "shade", heading: "Shade right now", eyebrow: "Right now" };
    }
    return { variant: "night", heading: "Sun is down", eyebrow: "Right now" };
  }
  if (calcHasSun(calc)) {
    return { variant: "date", heading: "Sun on this date", eyebrow: "On this date" };
  }
  return { variant: "date-none", heading: "No direct sun on this date", eyebrow: "On this date" };
}

export function StatusBand({ spot, calc }: StatusBandProps) {
  const { variant, heading, eyebrow } = bandState(calc);
  const advice = calc.current?.message || calc.advice;
  const longest = calc.longestWindow;
  const timezone = calc.timezone;
  const tzShort = timezoneShort(timezone, calc.date);
  const spotContext = spot.cityLabel ? `${spot.name} · ${spot.cityLabel}` : spot.name;

  let StateIcon = CalendarIcon;
  if (variant === "sun" || variant === "date") StateIcon = SunIcon;
  else if (variant === "shade" || variant === "date-none") StateIcon = ShadeIcon;
  else if (variant === "night") StateIcon = MoonIcon;

  return (
    <section
      className={`status-band is-${variant}`}
      data-testid="status-band"
      data-state={variant}
      aria-labelledby="status-heading"
    >
      <div className="status-decor" aria-hidden="true">
        <StatusRings className="status-rings" />
      </div>

      <div className="status-main">
        <div className="status-topline">
          <span className="status-live">
            <span className="status-state-icon" aria-hidden="true">
              <StateIcon size={17} />
            </span>
            <span>{eyebrow}</span>
          </span>
          <span className="status-spot">
            <CompassIcon size={14} />
            <span>{spotContext}</span>
          </span>
        </div>

        <h2 id="status-heading" className="status-heading" data-testid="status-heading">
          {heading}
        </h2>

        <p className="status-advice" data-testid="advice-text">
          {advice}
        </p>

        <div className="status-chips">
          <span className="status-chip status-chip-total">
            <SunIcon size={15} />
            <span data-testid="total-sun">{formatDuration(calc.totalSunMinutes)} of direct sun</span>
          </span>
          <span className="status-chip">
            <ClockIcon size={15} />
            <span data-testid="longest-window">
              {longest
                ? `Longest window ${formatIntervalRange(longest, timezone)} · ${formatDuration(longest.durationMinutes)}`
                : "No sun window"}
            </span>
          </span>
          <span className="status-context">
            <CalendarIcon size={14} />
            <span>{formatDayLabelWithYear(calc.date)}</span>
            <span className="dot-sep" aria-hidden="true">
              ·
            </span>
            <span>
              {tzShort}
              <span className="status-tz-iana"> ({timezone})</span>
            </span>
          </span>
        </div>
      </div>
    </section>
  );
}
