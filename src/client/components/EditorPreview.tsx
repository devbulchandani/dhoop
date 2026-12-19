/** Compact live-preview panel for the spot editor. Purely presentational. */
import type { PreviewState } from "../lib/useSunPreview";
import {
  formatDayLabelWithYear,
  formatDuration,
  formatIntervalRange,
  timezoneShort,
  windowCountLabel,
} from "../lib/format";
import { AlertIcon, InfoIcon, SunIcon } from "./Icons";

export interface EditorPreviewPanelProps {
  /** The date selected in the header (the preview is always computed for it). */
  date: string;
  /** False while the draft's location/geometry isn't valid enough to compute. */
  enabled: boolean;
  preview: PreviewState;
  onRetry(): void;
}

export function EditorPreviewPanel({ date, enabled, preview, onRetry }: EditorPreviewPanelProps) {
  const { status, calc, error } = preview;
  const loading = status === "loading";
  const hasCalc = calc !== null;
  const initialLoading = enabled && !hasCalc && (status === "idle" || loading);
  const dateLabel = formatDayLabelWithYear(date);

  let announce = "";
  if (!enabled) {
    announce = "Live preview paused until the location and geometry fields are valid.";
  } else if (initialLoading) {
    announce = "Calculating live preview.";
  } else if (loading) {
    announce = "Updating live preview.";
  } else if (status === "error") {
    announce = "Live preview could not refresh.";
  } else if (calc) {
    announce = `Preview for ${dateLabel}: ${formatDuration(calc.totalSunMinutes)} of direct sun.`;
  }

  let pill = "";
  if (hasCalc && loading) pill = "Updating…";
  else if (hasCalc && status === "ready") pill = "Live";
  else if (error && !loading) pill = "Paused";

  return (
    <aside
      className="editor-preview"
      data-testid="editor-preview"
      aria-label="Live preview"
      aria-busy={loading || undefined}
    >
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announce}
      </p>

      <header className="preview-head">
        <div className="preview-head-text">
          <p className="preview-eyebrow">Live preview</p>
          <p className="preview-date tnum">
            {hasCalc && calc ? `${formatDayLabelWithYear(calc.date)} · ${timezoneShort(calc.timezone, calc.date)}` : dateLabel}
          </p>
        </div>
        {pill ? (
          <span className={`preview-pill${hasCalc && status === "ready" ? " is-live" : ""}`} aria-hidden="true">
            {pill}
          </span>
        ) : null}
      </header>

      {!enabled ? (
        <div className="preview-hint">
          <span className="preview-hint-icon" aria-hidden="true">
            <InfoIcon size={18} />
          </span>
          <p>Add valid coordinates, a time zone and wall geometry to see a live preview.</p>
        </div>
      ) : initialLoading ? (
        <div className="preview-waiting">
          <div className="preview-skeleton" aria-hidden="true">
            <span className="skeleton sk-line sk-line-xl" style={{ width: "64%" }} />
            <span className="skeleton sk-line" style={{ width: "86%" }} />
            <span className="skeleton sk-line" style={{ width: "72%" }} />
            <span className="skeleton sk-line" style={{ width: "48%" }} />
          </div>
          <p className="preview-wait">Calculating preview…</p>
        </div>
      ) : !hasCalc ? (
        <div className="preview-error" role="alert">
          <span className="preview-error-icon" aria-hidden="true">
            <AlertIcon size={18} />
          </span>
          <div>
            <p className="preview-error-title">Live preview isn’t available right now.</p>
            <p className="preview-error-note">Your entries are safe. Check your connection and try again.</p>
            <button type="button" className="btn btn-quiet btn-sm" onClick={onRetry}>
              Try preview again
            </button>
          </div>
        </div>
      ) : calc ? (
        <div className={`preview-body${loading ? " is-refreshing" : ""}`}>
          {status === "error" ? (
            <div className="preview-stale" role="status">
              <span>Showing the last preview — couldn’t refresh.</span>
              <button type="button" className="preview-retry-link" onClick={onRetry}>
                Try again
              </button>
            </div>
          ) : null}

          <p className="preview-total-line">
            <span className="preview-total-number tnum" data-testid="editor-preview-total">
              {formatDuration(calc.totalSunMinutes)}
            </span>{" "}
            <span className="preview-total-suffix">of direct sun</span>
          </p>

          {calc.intervals.length > 0 ? (
            <ul className="preview-windows" aria-label="Preview sun windows">
              {calc.intervals.map((interval, index) => (
                <li key={`${interval.start}-${index}`} className="preview-window-row">
                  <SunIcon size={13} />
                  <span className="preview-window-text tnum">
                    {formatIntervalRange(interval, calc.timezone)}
                    <span className="preview-window-dur"> · {formatDuration(interval.durationMinutes)}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="preview-empty" data-testid="editor-preview-empty">
              No direct sun on this date.
            </p>
          )}

          <dl className="preview-facts">
            <div>
              <dt>Opposite wall</dt>
              <dd className="tnum">{calc.obstructionElevationDeg.toFixed(1)}° above horizon</dd>
            </div>
            <div>
              <dt>Longest window</dt>
              <dd className="tnum">
                {calc.longestWindow ? formatDuration(calc.longestWindow.durationMinutes) : "No sun window"}
              </dd>
            </div>
            <div>
              <dt>Windows</dt>
              <dd className="tnum">{windowCountLabel(calc.intervals.length)}</dd>
            </div>
          </dl>

          <p className="preview-foot">
            Preview only — your draft isn’t saved yet. Uses the date selected in the header.
          </p>
        </div>
      ) : null}
    </aside>
  );
}
