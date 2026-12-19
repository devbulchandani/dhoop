/**
 * Accessible add/edit dialog. Rendered in a portal so it can sit above the app
 * while the app shell is made inert. One document-level key handler owns
 * Escape and focus trapping for both the editor and its nested confirm step.
 */
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { CITIES, LIMITS } from "../../shared/constants";
import type { Spot } from "../../shared/types";
import { createSpot, deleteSpot, isAbortError, toApiError, updateSpot } from "../api";
import { formatAngle, formatDayLabelWithYear, normalizeFacing, obstructionAngleFor } from "../lib/format";
import { clampNumber, getFocusable } from "../lib/hooks";
import { useSunPreview, type PreviewState } from "../lib/useSunPreview";
import {
  ALL_FIELD_KEYS,
  CUSTOM_CITY_KEY,
  buildSpotInput,
  emptySpotForm,
  firstErrorKey,
  formFromSpot,
  mapServerFieldErrors,
  matchCityPreset,
  previewGateKey,
  toFiniteNumber,
  validateSpotForm,
  type FieldErrors,
  type FieldKey,
  type SpotFormState,
} from "../lib/validation";
import { EditorPreviewPanel } from "./EditorPreview";
import {
  AlertIcon,
  ChevronDownIcon,
  CloseIcon,
  CompassDial,
  GlobeIcon,
  TrashIcon,
  WallAngleIcon,
} from "./Icons";

export interface SpotEditorProps {
  mode: "create" | "edit";
  /** Existing spot in edit mode; null in create mode. */
  spot: Spot | null;
  /** The currently selected date (previews are always computed for it). */
  date: string;
  onClose(): void;
  onSaved(spot: Spot, mode: "create" | "edit"): void;
  onDeleted(spotId: string, name: string): void;
}

const FORM_ID = "spot-editor-form";
const ADVANCED_FIELD_KEYS: readonly FieldKey[] = ["latitude", "longitude", "timezone"];
const ADVANCED_QUERY_KEYS: ReadonlySet<FieldKey> = new Set(ADVANCED_FIELD_KEYS);

const FIELD_INPUT_IDS: Record<FieldKey, string> = {
  name: "editor-name",
  cityLabel: "editor-cityLabel",
  latitude: "editor-latitude",
  longitude: "editor-longitude",
  timezone: "editor-timezone",
  facingAzimuthDeg: "editor-facing",
  obstructionDistanceM: "editor-distance",
  obstructionHeightM: "editor-height",
};

const COMPASS_POINTS = [
  { short: "N", name: "North", deg: 0 },
  { short: "E", name: "East", deg: 90 },
  { short: "S", name: "South", deg: 180 },
  { short: "W", name: "West", deg: 270 },
] as const;

function rangeStyle(min: number, max: number, value: number): CSSProperties {
  const pct = max > min ? clampNumber((value - min) / (max - min), 0, 1) * 100 : 0;
  return { "--fill": `${pct.toFixed(2)}%` } as CSSProperties;
}

function describedBy(field: FieldKey, errors: FieldErrors, ...extra: string[]): string | undefined {
  const ids = [...extra, ...(errors[field] ? [`editor-error-${field}`] : [])];
  return ids.length > 0 ? ids.join(" ") : undefined;
}

function FieldError({ field, errors }: { field: FieldKey; errors: FieldErrors }) {
  const message = errors[field];
  if (!message) return null;
  return (
    <p className="field-error" id={`editor-error-${field}`} data-testid={`editor-error-${field}`}>
      <AlertIcon size={13} />
      <span>{message}</span>
    </p>
  );
}

export function SpotEditor({ mode, spot, date, onClose, onSaved, onDeleted }: SpotEditorProps) {
  const editingSpot = mode === "edit" ? spot : null;

  const [form, setForm] = useState<SpotFormState>(() => (editingSpot ? formFromSpot(editingSpot) : emptySpotForm()));
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(() => {
    if (!editingSpot) return false;
    return matchCityPreset(editingSpot.latitude, editingSpot.longitude, editingSpot.timezone) === null;
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const errorsActiveRef = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Live preview: debounced 160 ms in the hook; name is not required.
  const gateKey = previewGateKey(form);
  const preview = useSunPreview(gateKey, date);
  const previewForPanel: PreviewState =
    preview.calc && preview.calc.date !== date
      ? { status: preview.status === "ready" ? "loading" : preview.status, calc: null, error: preview.error }
      : { status: preview.status, calc: preview.calc, error: preview.error };

  // Refs for focus management and inert toggling.
  const panelRef = useRef<HTMLElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const confirmRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const deleteBtnRef = useRef<HTMLButtonElement>(null);
  const confirmCancelRef = useRef<HTMLButtonElement>(null);
  const previousConfirmRef = useRef(false);

  // Focus the name field on open (or the dialog panel when there is nothing to edit).
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const input = nameRef.current;
      if (input) {
        input.focus({ preventScroll: true });
        const end = input.value.length;
        try {
          input.setSelectionRange(end, end);
        } catch {
          /* Some input states cannot hold a selection; focus is enough. */
        }
      } else {
        panelRef.current?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(id);
  }, []);

  // While the confirm step is open, everything behind it is inert and focus sits
  // on Cancel. Closing the confirm returns focus to the Delete spot trigger.
  useEffect(() => {
    mainRef.current?.toggleAttribute("inert", confirmOpen);
    footerRef.current?.toggleAttribute("inert", confirmOpen);
    let frame = 0;
    if (confirmOpen) {
      frame = requestAnimationFrame(() => confirmCancelRef.current?.focus({ preventScroll: true }));
    } else if (previousConfirmRef.current) {
      frame = requestAnimationFrame(() => {
        if (deleteBtnRef.current?.isConnected) deleteBtnRef.current.focus({ preventScroll: true });
      });
    }
    previousConfirmRef.current = confirmOpen;
    return () => cancelAnimationFrame(frame);
  }, [confirmOpen]);

  // Escape + Tab trapping for the editor dialog and its nested alertdialog.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (confirmOpen) {
          if (deleting) return;
          event.preventDefault();
          event.stopPropagation();
          setConfirmOpen(false);
          return;
        }
        if (saving || deleting) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;

      const root = confirmOpen ? confirmRef.current : panelRef.current;
      if (!root) return;
      const stops = getFocusable(root);
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;

      if (stops.length === 0) {
        event.preventDefault();
        root.focus({ preventScroll: true });
        return;
      }
      const first = stops[0];
      const last = stops[stops.length - 1];

      if (!active || !root.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [confirmOpen, saving, deleting, onClose]);

  const busy = saving || deleting;

  function updateForm(patch: Partial<SpotFormState>) {
    const next: SpotFormState = { ...form, ...patch };
    setForm(next);
    if (errorsActiveRef.current) setErrors(validateSpotForm(next));
    if (formError !== null) setFormError(null);
  }

  function handleCityChange(value: string) {
    if (value === CUSTOM_CITY_KEY) {
      updateForm({ cityKey: CUSTOM_CITY_KEY });
      setAdvancedOpen(true);
      return;
    }
    const preset = CITIES.find((city) => city.label === value);
    if (!preset) return;
    const previousPreset = CITIES.find((city) => city.label === form.cityKey);
    const labelWasAuto = form.cityLabel.trim() === "" || (previousPreset !== undefined && form.cityLabel === previousPreset.label);
    updateForm({
      cityKey: preset.label,
      latitude: String(preset.latitude),
      longitude: String(preset.longitude),
      timezone: preset.timezone,
      cityLabel: labelWasAuto ? preset.label : form.cityLabel,
    });
  }

  function focusField(field: FieldKey) {
    const id = FIELD_INPUT_IDS[field];
    requestAnimationFrame(() => {
      const element = document.getElementById(id);
      if (element instanceof HTMLElement) {
        element.focus({ preventScroll: true });
        if (typeof element.scrollIntoView === "function") element.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    });
  }

  function requestClose() {
    if (busy) return;
    onClose();
  }

  function openConfirm() {
    if (busy || !editingSpot) return;
    setDeleteError(null);
    setConfirmOpen(true);
  }

  function closeConfirm() {
    if (deleting) return;
    setConfirmOpen(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const validation = validateSpotForm(form);
    errorsActiveRef.current = true;
    setErrors(validation);
    const firstKey = firstErrorKey(validation);
    if (firstKey) {
      setFormError(null);
      // A client-side error inside collapsed Advanced fields must reveal the
      // section, otherwise focus lands on an invisible input and the user gets
      // no visible feedback. (The server-error branch below does the same.)
      if (ADVANCED_QUERY_KEYS.has(firstKey)) setAdvancedOpen(true);
      focusField(firstKey);
      return;
    }

    setFormError(null);
    const input = buildSpotInput(form);
    setSaving(true);
    try {
      const saved = editingSpot ? await updateSpot(editingSpot.spotId, input) : await createSpot(input);
      onSaved(saved, mode);
    } catch (error) {
      if (isAbortError(error)) return;
      const err = toApiError(error);

      if (err.status === 404 && mode === "edit") {
        setFormError(
          "This spot was not found — it may have been removed from the shared workspace. Close the editor and reload the list.",
        );
        return;
      }

      const { mapped, unmapped } = mapServerFieldErrors(err.fields);
      const keys = ALL_FIELD_KEYS.filter((key) => mapped[key]);
      if (keys.length > 0) {
        errorsActiveRef.current = true;
        setErrors(mapped);
        if (keys.some((key) => ADVANCED_QUERY_KEYS.has(key))) setAdvancedOpen(true);
        setFormError(unmapped.length > 0 ? unmapped.join(" ") : null);
        focusField(keys[0]);
      } else {
        errorsActiveRef.current = false;
        setErrors({});
        setFormError(err.message || "We couldn’t save this spot. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (deleting || !editingSpot) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteSpot(editingSpot.spotId);
      onDeleted(editingSpot.spotId, editingSpot.name);
    } catch (error) {
      if (isAbortError(error)) return;
      const err = toApiError(error);
      if (err.status === 404) {
        // Already gone: the outcome the user wanted. Refresh the list through the parent.
        onDeleted(editingSpot.spotId, editingSpot.name);
        return;
      }
      if (err.code === "NETWORK") {
        setDeleteError("Couldn’t reach the server. Check your connection and try again.");
      } else if (err.status >= 500) {
        setDeleteError("The server couldn’t delete this spot right now. Please try again.");
      } else {
        setDeleteError(err.message || "We couldn’t delete this spot. Please try again.");
      }
    } finally {
      setDeleting(false);
    }
  }

  // Derived, live values used by the form and its readouts.
  const nameLength = form.name.trim().length;
  const parsedFacing = toFiniteNumber(form.facing);
  const parsedDistance = toFiniteNumber(form.distance);
  const parsedHeight = toFiniteNumber(form.height);
  const facingForSlider = clampNumber(parsedFacing ?? 180, LIMITS.FACING_MIN, LIMITS.FACING_MAX);
  const distanceForSlider = clampNumber(parsedDistance ?? 18, LIMITS.DISTANCE_MIN, LIMITS.DISTANCE_MAX);
  const heightForSlider = clampNumber(parsedHeight ?? 12, LIMITS.HEIGHT_MIN, LIMITS.HEIGHT_MAX);
  const facingNorm = parsedFacing === null ? null : normalizeFacing(parsedFacing);
  const derivedAngle = obstructionAngleFor(parsedHeight, parsedDistance);
  const derivedText = derivedAngle === null ? "—" : `${formatAngle(derivedAngle)} above horizon`;

  if (typeof document === "undefined") return null;

  // Defensive fallback: the edit target vanished while the dialog was open.
  if (mode === "edit" && !editingSpot) {
    return createPortal(
      <div className="editor-overlay">
        <section
          className="editor-panel editor-panel-fallback"
          role="dialog"
          aria-modal="true"
          aria-labelledby="editor-title"
          data-testid="spot-editor"
          ref={panelRef}
          tabIndex={-1}
        >
          <header className="editor-head">
            <div>
              <p className="eyebrow">Your spot</p>
              <h2 id="editor-title" className="editor-title" data-testid="editor-title">
                Spot unavailable
              </h2>
            </div>
            <button
              type="button"
              className="icon-button editor-close"
              aria-label="Close editor"
              data-testid="editor-close"
              onClick={requestClose}
            >
              <CloseIcon size={18} />
            </button>
          </header>
          <p className="editor-fallback-copy">
            This spot is no longer in your list. Close the editor and reload the page to see the spots that are still
            here.
          </p>
          <footer className="editor-footer">
            <div />
            <div className="editor-footer-right">
              <button type="button" className="btn btn-primary" data-testid="editor-cancel" onClick={requestClose}>
                Close
              </button>
            </div>
          </footer>
        </section>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div
      className="editor-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <section
        className="editor-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="editor-title"
        data-testid="spot-editor"
        ref={panelRef}
        tabIndex={-1}
      >
        <div className="editor-main" ref={mainRef}>
          <header className="editor-head">
            <div>
              <p className="eyebrow">{mode === "edit" ? "Refine your spot" : "A new spot"}</p>
              <h2 id="editor-title" className="editor-title" data-testid="editor-title">
                {editingSpot ? `Edit ${editingSpot.name}` : "Add a spot"}
              </h2>
            </div>
            <button
              type="button"
              className="icon-button editor-close"
              aria-label="Close editor"
              onClick={requestClose}
              disabled={busy}
              data-testid="editor-close"
            >
              <CloseIcon size={18} />
            </button>
          </header>

          {formError ? (
            <div className="form-alert editor-alert" role="alert" data-testid="editor-form-error">
              <AlertIcon size={16} />
              <p>{formError}</p>
            </div>
          ) : null}

          <div className="editor-body">
            <form
              id={FORM_ID}
              className="editor-form"
              onSubmit={handleSubmit}
              noValidate
              aria-label={mode === "edit" ? "Edit spot" : "Add a spot"}
            >
              <div className="form-section">
                <div className="field">
                  <label className="field-label" htmlFor="editor-name">
                    Spot name
                  </label>
                  <input
                    ref={nameRef}
                    id="editor-name"
                    name="name"
                    type="text"
                    className="text-input"
                    data-testid="editor-name"
                    value={form.name}
                    placeholder="e.g. East balcony"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    aria-required="true"
                    aria-invalid={errors.name ? true : undefined}
                    aria-describedby={describedBy("name", errors, "editor-help-name")}
                    onChange={(event) => updateForm({ name: event.target.value })}
                  />
                  <div className="field-meta">
                    <p id="editor-help-name" className="field-help">
                      A nickname only — please don’t enter a street address.
                    </p>
                    <span
                      className={`field-counter tnum${nameLength > LIMITS.NAME_MAX ? " is-over" : ""}`}
                      aria-hidden="true"
                    >
                      {nameLength} / {LIMITS.NAME_MAX}
                    </span>
                  </div>
                  <FieldError field="name" errors={errors} />
                </div>

                <div className="field-grid-2">
                  <div className="field">
                    <label className="field-label" htmlFor="editor-city">
                      City
                    </label>
                    <div className="select-wrap">
                      <select
                        id="editor-city"
                        name="city"
                        className="select"
                        data-testid="editor-city"
                        value={form.cityKey}
                        aria-describedby="editor-help-city"
                        onChange={(event) => handleCityChange(event.target.value)}
                      >
                        {CITIES.map((city) => (
                          <option key={city.label} value={city.label}>
                            {city.label}
                          </option>
                        ))}
                        <option value={CUSTOM_CITY_KEY}>Custom location</option>
                      </select>
                      <ChevronDownIcon size={17} className="select-chevron" />
                    </div>
                    <p id="editor-help-city" className="field-help">
                      A preset fills its coordinates; choose Custom to set your own.
                    </p>
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="editor-cityLabel">
                      Area label <span className="field-optional">optional</span>
                    </label>
                    <input
                      id="editor-cityLabel"
                      name="cityLabel"
                      type="text"
                      className="text-input"
                      data-testid="editor-cityLabel"
                      value={form.cityLabel}
                      placeholder="e.g. Jaipur"
                      autoComplete="off"
                      aria-invalid={errors.cityLabel ? true : undefined}
                      aria-describedby={describedBy("cityLabel", errors, "editor-help-cityLabel")}
                      onChange={(event) => updateForm({ cityLabel: event.target.value })}
                    />
                    <p id="editor-help-cityLabel" className="field-help">
                      Shown on cards and in comparisons. Up to {LIMITS.CITY_LABEL_MAX} characters.
                    </p>
                    <FieldError field="cityLabel" errors={errors} />
                  </div>
                </div>

                <div className="advanced">
                  <button
                    type="button"
                    className="advanced-toggle"
                    data-testid="editor-advanced-toggle"
                    aria-expanded={advancedOpen}
                    aria-controls="editor-advanced"
                    onClick={() => setAdvancedOpen((open) => !open)}
                  >
                    <GlobeIcon size={17} />
                    <span className="advanced-toggle-title">Advanced coordinates</span>
                    <span className="advanced-toggle-hint tnum">
                      {advancedOpen
                        ? "Latitude, longitude, time zone"
                        : `${form.latitude || "—"}, ${form.longitude || "—"} · ${form.timezone || "—"}`}
                    </span>
                    <ChevronDownIcon size={17} className={`advanced-chevron${advancedOpen ? " is-open" : ""}`} />
                  </button>

                  <div id="editor-advanced" className="advanced-fields" hidden={!advancedOpen}>
                    <div className="field-grid-2">
                      <div className="field">
                        <label className="field-label" htmlFor="editor-latitude">
                          Latitude
                        </label>
                        <div className="num-input-wrap">
                          <input
                            id="editor-latitude"
                            name="latitude"
                            type="number"
                            inputMode="decimal"
                            step="any"
                            className="num-input tnum"
                            data-testid="editor-latitude"
                            value={form.latitude}
                            aria-required="true"
                            aria-invalid={errors.latitude ? true : undefined}
                            aria-describedby={describedBy("latitude", errors, "editor-help-latitude")}
                            onChange={(event) => updateForm({ latitude: event.target.value })}
                          />
                          <span className="num-suffix" aria-hidden="true">
                            °
                          </span>
                        </div>
                        <p id="editor-help-latitude" className="field-help">
                          −90 to 90; negative is south.
                        </p>
                        <FieldError field="latitude" errors={errors} />
                      </div>

                      <div className="field">
                        <label className="field-label" htmlFor="editor-longitude">
                          Longitude
                        </label>
                        <div className="num-input-wrap">
                          <input
                            id="editor-longitude"
                            name="longitude"
                            type="number"
                            inputMode="decimal"
                            step="any"
                            className="num-input tnum"
                            data-testid="editor-longitude"
                            value={form.longitude}
                            aria-required="true"
                            aria-invalid={errors.longitude ? true : undefined}
                            aria-describedby={describedBy("longitude", errors, "editor-help-longitude")}
                            onChange={(event) => updateForm({ longitude: event.target.value })}
                          />
                          <span className="num-suffix" aria-hidden="true">
                            °
                          </span>
                        </div>
                        <p id="editor-help-longitude" className="field-help">
                          −180 to 180; negative is west.
                        </p>
                        <FieldError field="longitude" errors={errors} />
                      </div>
                    </div>

                    <div className="field">
                      <label className="field-label" htmlFor="editor-timezone">
                        IANA time zone
                      </label>
                      <input
                        id="editor-timezone"
                        name="timezone"
                        type="text"
                        className="text-input tnum"
                        data-testid="editor-timezone"
                        value={form.timezone}
                        placeholder="e.g. Asia/Kolkata"
                        autoComplete="off"
                        autoCapitalize="off"
                        autoCorrect="off"
                        spellCheck={false}
                        aria-required="true"
                        aria-invalid={errors.timezone ? true : undefined}
                        aria-describedby={describedBy("timezone", errors, "editor-help-timezone")}
                        onChange={(event) => updateForm({ timezone: event.target.value })}
                      />
                      <p id="editor-help-timezone" className="field-help">
                        The zone the local day and clock times are measured in — for example Asia/Kolkata or
                        Europe/London.
                      </p>
                      <FieldError field="timezone" errors={errors} />
                    </div>
                  </div>
                </div>
              </div>

              <fieldset className="form-section form-fieldset">
                <legend className="form-legend">How the sun sees this spot</legend>

                <div className="slider-field">
                  <div className="slider-head">
                    <div className="slider-label-wrap">
                      <label className="field-label" htmlFor="editor-facing">
                        Facing direction
                      </label>
                      <p id="editor-help-facingAzimuthDeg" className="field-help">
                        Clockwise from true north — 0° N, 90° E, 180° S, 270° W.
                      </p>
                    </div>
                    <div className="num-input-wrap num-input-compact">
                      <input
                        id="editor-facing"
                        name="facingAzimuthDeg"
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min={LIMITS.FACING_MIN}
                        max={LIMITS.FACING_MAX}
                        className="num-input tnum"
                        data-testid="editor-facing"
                        value={form.facing}
                        aria-required="true"
                        aria-invalid={errors.facingAzimuthDeg ? true : undefined}
                        aria-describedby={describedBy("facingAzimuthDeg", errors, "editor-help-facingAzimuthDeg")}
                        onChange={(event) => updateForm({ facing: event.target.value })}
                      />
                      <span className="num-suffix" aria-hidden="true">
                        °
                      </span>
                    </div>
                  </div>

                  <input
                    type="range"
                    className="range"
                    min={LIMITS.FACING_MIN}
                    max={LIMITS.FACING_MAX}
                    step={1}
                    value={facingForSlider}
                    data-testid="editor-facing-slider"
                    aria-label="Facing direction slider"
                    aria-describedby={describedBy("facingAzimuthDeg", errors, "editor-help-facingAzimuthDeg")}
                    style={rangeStyle(LIMITS.FACING_MIN, LIMITS.FACING_MAX, facingForSlider)}
                    onChange={(event) => updateForm({ facing: event.target.value })}
                  />

                  <div className="compass-row" data-testid="editor-compass">
                    <CompassDial facing={facingForSlider} size={64} />
                    <div className="compass-buttons" role="group" aria-label="Quick facing directions">
                      {COMPASS_POINTS.map((point) => {
                        const pressed = facingNorm !== null && Math.abs(facingNorm - (point.deg % 360)) < 0.01;
                        return (
                          <button
                            key={point.short}
                            type="button"
                            className={`compass-button${pressed ? " is-active" : ""}`}
                            aria-pressed={pressed}
                            aria-label={`Face ${point.name} (${point.deg}° from north)`}
                            onClick={() => updateForm({ facing: String(point.deg) })}
                          >
                            <span className="compass-button-dir">{point.short}</span>
                            <span className="compass-button-deg tnum">{point.deg}°</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <FieldError field="facingAzimuthDeg" errors={errors} />
                </div>

                <div className="slider-field">
                  <div className="slider-head">
                    <div className="slider-label-wrap">
                      <label className="field-label" htmlFor="editor-distance">
                        Distance to the opposite wall
                      </label>
                      <p id="editor-help-obstructionDistanceM" className="field-help">
                        Horizontal gap from this spot to the wall — 1 to 200 m.
                      </p>
                    </div>
                    <div className="num-input-wrap num-input-compact">
                      <input
                        id="editor-distance"
                        name="obstructionDistanceM"
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min={LIMITS.DISTANCE_MIN}
                        max={LIMITS.DISTANCE_MAX}
                        className="num-input tnum"
                        data-testid="editor-distance"
                        value={form.distance}
                        aria-required="true"
                        aria-invalid={errors.obstructionDistanceM ? true : undefined}
                        aria-describedby={describedBy(
                          "obstructionDistanceM",
                          errors,
                          "editor-help-obstructionDistanceM",
                        )}
                        onChange={(event) => updateForm({ distance: event.target.value })}
                      />
                      <span className="num-suffix" aria-hidden="true">
                        m
                      </span>
                    </div>
                  </div>

                  <input
                    type="range"
                    className="range"
                    min={LIMITS.DISTANCE_MIN}
                    max={LIMITS.DISTANCE_MAX}
                    step={1}
                    value={distanceForSlider}
                    data-testid="editor-distance-slider"
                    aria-label="Distance to the opposite wall slider"
                    aria-describedby={describedBy(
                      "obstructionDistanceM",
                      errors,
                      "editor-help-obstructionDistanceM",
                    )}
                    style={rangeStyle(LIMITS.DISTANCE_MIN, LIMITS.DISTANCE_MAX, distanceForSlider)}
                    onChange={(event) => updateForm({ distance: event.target.value })}
                  />

                  <FieldError field="obstructionDistanceM" errors={errors} />
                </div>

                <div className="slider-field">
                  <div className="slider-head">
                    <div className="slider-label-wrap">
                      <label className="field-label" htmlFor="editor-height">
                        Opposite wall height
                      </label>
                      <p id="editor-help-obstructionHeightM" className="field-help">
                        How far the top of that wall sits above this floor — 0 to 200 m.
                      </p>
                    </div>
                    <div className="num-input-wrap num-input-compact">
                      <input
                        id="editor-height"
                        name="obstructionHeightM"
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min={LIMITS.HEIGHT_MIN}
                        max={LIMITS.HEIGHT_MAX}
                        className="num-input tnum"
                        data-testid="editor-height"
                        value={form.height}
                        aria-required="true"
                        aria-invalid={errors.obstructionHeightM ? true : undefined}
                        aria-describedby={describedBy("obstructionHeightM", errors, "editor-help-obstructionHeightM")}
                        onChange={(event) => updateForm({ height: event.target.value })}
                      />
                      <span className="num-suffix" aria-hidden="true">
                        m
                      </span>
                    </div>
                  </div>

                  <input
                    type="range"
                    className="range"
                    min={LIMITS.HEIGHT_MIN}
                    max={LIMITS.HEIGHT_MAX}
                    step={1}
                    value={heightForSlider}
                    data-testid="editor-height-slider"
                    aria-label="Opposite wall height slider"
                    aria-describedby={describedBy("obstructionHeightM", errors, "editor-help-obstructionHeightM")}
                    style={rangeStyle(LIMITS.HEIGHT_MIN, LIMITS.HEIGHT_MAX, heightForSlider)}
                    onChange={(event) => updateForm({ height: event.target.value })}
                  />

                  <FieldError field="obstructionHeightM" errors={errors} />
                </div>

                <div className="wall-readout">
                  <WallAngleIcon size={38} />
                  <div className="wall-readout-text">
                    <p className="wall-readout-label">Opposite wall blocks the sun below</p>
                    <p className="wall-readout-value tnum" data-testid="editor-obstruction-angle">
                      {derivedText}
                    </p>
                  </div>
                  <p className="wall-readout-formula" aria-hidden="true">
                    atan(height ÷ distance)
                  </p>
                </div>
              </fieldset>
            </form>

            <EditorPreviewPanel
              date={date}
              enabled={gateKey !== null}
              preview={previewForPanel}
              onRetry={preview.retry}
            />
          </div>
        </div>

        <footer className="editor-footer" ref={footerRef}>
          <div className="editor-footer-left">
            {editingSpot ? (
              <button
                type="button"
                className="btn btn-danger-ghost"
                data-testid="editor-delete"
                ref={deleteBtnRef}
                onClick={openConfirm}
                disabled={busy}
              >
                <TrashIcon size={16} />
                Delete spot
              </button>
            ) : null}
          </div>
          <div className="editor-footer-right">
            <button
              type="button"
              className="btn btn-quiet"
              data-testid="editor-cancel"
              onClick={requestClose}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="submit"
              form={FORM_ID}
              className="btn btn-primary"
              data-testid="editor-save"
              disabled={busy}
              aria-busy={saving || undefined}
            >
              {saving ? (
                <>
                  <span className="spinner spinner-sm" aria-hidden="true" />
                  Saving…
                </>
              ) : mode === "edit" ? (
                "Save changes"
              ) : (
                "Save spot"
              )}
            </button>
          </div>
        </footer>

        {confirmOpen && editingSpot ? (
          <div className="confirm-layer" data-testid="confirm-layer">
            <div
              className="confirm-panel"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="confirm-title"
              aria-describedby="confirm-desc"
              data-testid="confirm-dialog"
              ref={confirmRef}
              tabIndex={-1}
            >
              <span className="confirm-icon" aria-hidden="true">
                <TrashIcon size={20} />
              </span>
              <h3 id="confirm-title" className="confirm-title">
                Delete “{editingSpot.name}”?
              </h3>
              <p id="confirm-desc" className="confirm-copy">
                This removes the spot from the shared workspace for everyone using it. It can’t be undone.
              </p>
              {deleteError ? (
                <p className="confirm-error" role="alert">
                  {deleteError}
                </p>
              ) : null}
              <div className="confirm-actions">
                <button
                  type="button"
                  className="btn btn-quiet"
                  data-testid="confirm-cancel"
                  ref={confirmCancelRef}
                  onClick={closeConfirm}
                  disabled={deleting}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  data-testid="confirm-delete"
                  onClick={handleConfirmDelete}
                  disabled={deleting}
                  aria-busy={deleting || undefined}
                >
                  {deleting ? (
                    <>
                      <span className="spinner spinner-sm" aria-hidden="true" />
                      Deleting…
                    </>
                  ) : (
                    "Delete spot"
                  )}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </div>,
    document.body,
  );
}

export default SpotEditor;
