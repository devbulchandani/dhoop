/** Compact editorial masthead with the date controls. */
import { LIMITS } from "../../shared/constants";
import { formatDateFull, isValidDateString } from "../lib/format";
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, LogoMark } from "./Icons";

export interface HeaderProps {
  date: string;
  dateIsToday: boolean;
  onPrev(): void;
  onNext(): void;
  onDateChange(next: string): void;
  onToday(): void;
}

export function Header({ date, dateIsToday, onPrev, onNext, onDateChange, onToday }: HeaderProps) {
  const prevDisabled = date <= LIMITS.MIN_DATE;
  const nextDisabled = date >= LIMITS.MAX_DATE;

  return (
    <header className="site-header" data-testid="header">
      <div className="header-inner">
        <div className="brand">
          <span className="brand-mark">
            <LogoMark size={38} />
          </span>
          <h1 className="wordmark">
            dhoop<span className="wordmark-dot">.</span>
          </h1>
          <span className="brand-rule" aria-hidden="true" />
          <p className="tagline">When winter sun finds your spot</p>
        </div>

        <div className="header-controls">
          <div className="date-group" role="group" aria-label="Choose a date">
            <button
              type="button"
              className="icon-button date-step"
              data-testid="date-prev"
              aria-label="Previous day"
              onClick={onPrev}
              disabled={prevDisabled}
            >
              <ChevronLeftIcon size={19} />
            </button>

            <div className="date-field">
              <CalendarIcon size={16} className="date-field-icon" />
              <label className="sr-only" htmlFor="date-input">
                Date to calculate
              </label>
              <input
                id="date-input"
                name="date"
                type="date"
                className="date-input tnum"
                data-testid="date-input"
                min={LIMITS.MIN_DATE}
                max={LIMITS.MAX_DATE}
                value={date}
                aria-label={`Date to calculate: ${formatDateFull(date)}`}
                aria-describedby="date-input-range"
                onChange={(event) => {
                  const next = event.currentTarget.value;
                  if (isValidDateString(next)) {
                    onDateChange(next);
                  } else if (next !== "") {
                    // Out-of-range or malformed: keep showing the active date.
                    event.currentTarget.value = date;
                  }
                }}
                onBlur={(event) => {
                  if (event.currentTarget.value === "") event.currentTarget.value = date;
                }}
              />
            </div>

            <button
              type="button"
              className="icon-button date-step"
              data-testid="date-next"
              aria-label="Next day"
              onClick={onNext}
              disabled={nextDisabled}
            >
              <ChevronRightIcon size={19} />
            </button>

            <button
              type="button"
              className={`btn today-button${dateIsToday ? " is-today" : ""}`}
              data-testid="today-button"
              data-current-date={dateIsToday ? "true" : "false"}
              onClick={onToday}
              title={dateIsToday ? "Recalculate today's sun" : "Jump to today in this spot's time zone"}
            >
              Today
            </button>
          </div>

          <span className="sky-badge" title="Geometry only — not a weather forecast">
            <span className="sky-badge-dot" aria-hidden="true" />
            Clear-sky estimate
          </span>
        </div>

        <span id="date-input-range" className="sr-only">
          Supported dates are 1 January 2025 to 31 December 2028.
        </span>
      </div>
    </header>
  );
}
