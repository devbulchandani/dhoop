/**
 * Client-side mirror of the server's spot rules. The server remains the source
 * of truth; every server field error is mapped onto these same keys.
 */
import { CITIES, DATE_PATTERN, DEFAULT_CITY, LIMITS } from "../../shared/constants";
import type { CityPreset, Spot, SpotInput, SunSpotInput } from "../../shared/types";

export type FieldKey =
  | "name"
  | "cityLabel"
  | "latitude"
  | "longitude"
  | "timezone"
  | "facingAzimuthDeg"
  | "obstructionDistanceM"
  | "obstructionHeightM";

export type FieldErrors = Partial<Record<FieldKey, string>>;

export const ALL_FIELD_KEYS: readonly FieldKey[] = [
  "name",
  "cityLabel",
  "latitude",
  "longitude",
  "timezone",
  "facingAzimuthDeg",
  "obstructionDistanceM",
  "obstructionHeightM",
];

export const SUN_FIELD_KEYS: readonly FieldKey[] = [
  "latitude",
  "longitude",
  "timezone",
  "facingAzimuthDeg",
  "obstructionDistanceM",
  "obstructionHeightM",
];

/** Editor draft. Numbers stay as strings so partial typing never becomes NaN silently. */
export interface SpotFormState {
  name: string;
  /** Preset label or "custom". */
  cityKey: string;
  cityLabel: string;
  latitude: string;
  longitude: string;
  timezone: string;
  facing: string;
  distance: string;
  height: string;
}

export const CUSTOM_CITY_KEY = "custom";

export function emptySpotForm(): SpotFormState {
  return {
    name: "",
    cityKey: DEFAULT_CITY.label,
    cityLabel: DEFAULT_CITY.label,
    latitude: String(DEFAULT_CITY.latitude),
    longitude: String(DEFAULT_CITY.longitude),
    timezone: DEFAULT_CITY.timezone,
    facing: "180",
    distance: "18",
    height: "12",
  };
}

export function matchCityPreset(latitude: number, longitude: number, timezone: string): CityPreset | null {
  for (const preset of CITIES) {
    if (
      Math.abs(preset.latitude - latitude) < 1e-4 &&
      Math.abs(preset.longitude - longitude) < 1e-4 &&
      preset.timezone === timezone.trim()
    ) {
      return preset;
    }
  }
  return null;
}

export function formFromSpot(spot: Spot): SpotFormState {
  return {
    name: spot.name,
    cityKey: matchCityPreset(spot.latitude, spot.longitude, spot.timezone)?.label ?? CUSTOM_CITY_KEY,
    cityLabel: spot.cityLabel ?? "",
    latitude: String(spot.latitude),
    longitude: String(spot.longitude),
    timezone: spot.timezone,
    facing: String(spot.facingAzimuthDeg),
    distance: String(spot.obstructionDistanceM),
    height: String(spot.obstructionHeightM),
  };
}

export function isValidIanaZone(value: string): boolean {
  const zone = value.trim();
  if (!zone) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Strict decimal number parsing: rejects "", "0x10", "Infinity", "12abc". */
export function toFiniteNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function numberFieldError(
  raw: string,
  min: number,
  max: number,
  requiredMessage: string,
  rangeMessage: string,
): string | null {
  const parsed = toFiniteNumber(raw);
  if (parsed === null) return requiredMessage;
  if (parsed < min || parsed > max) return rangeMessage;
  return null;
}

export function validateSpotForm(form: SpotFormState): FieldErrors {
  const errors: FieldErrors = {};

  const trimmedName = form.name.trim();
  if (trimmedName.length === 0) {
    errors.name = "Add a name for this spot.";
  } else if (trimmedName.length > LIMITS.NAME_MAX || form.name.length > 500) {
    errors.name = `Keep the name to ${LIMITS.NAME_MAX} characters or fewer.`;
  }

  const trimmedLabel = form.cityLabel.trim();
  if (trimmedLabel.length > LIMITS.CITY_LABEL_MAX || form.cityLabel.length > 500) {
    errors.cityLabel = `Keep the label to ${LIMITS.CITY_LABEL_MAX} characters or fewer.`;
  }

  const latError = numberFieldError(
    form.latitude,
    LIMITS.LATITUDE_MIN,
    LIMITS.LATITUDE_MAX,
    "Enter a latitude between −90 and 90.",
    "Latitude must be between −90 and 90.",
  );
  if (latError) errors.latitude = latError;

  const lonError = numberFieldError(
    form.longitude,
    LIMITS.LONGITUDE_MIN,
    LIMITS.LONGITUDE_MAX,
    "Enter a longitude between −180 and 180.",
    "Longitude must be between −180 and 180.",
  );
  if (lonError) errors.longitude = lonError;

  if (form.timezone.trim().length === 0) {
    errors.timezone = "Enter an IANA time zone, like Asia/Kolkata.";
  } else if (!isValidIanaZone(form.timezone)) {
    errors.timezone = "Use a valid IANA time zone, like Asia/Kolkata.";
  }

  const facingError = numberFieldError(
    form.facing,
    LIMITS.FACING_MIN,
    LIMITS.FACING_MAX,
    "Enter a facing direction from 0 to 360.",
    "Facing must be between 0 and 360 degrees.",
  );
  if (facingError) errors.facingAzimuthDeg = facingError;

  const distanceError = numberFieldError(
    form.distance,
    LIMITS.DISTANCE_MIN,
    LIMITS.DISTANCE_MAX,
    "Enter a wall distance from 1 to 200 m.",
    "Distance must be between 1 and 200 m.",
  );
  if (distanceError) errors.obstructionDistanceM = distanceError;

  const heightError = numberFieldError(
    form.height,
    LIMITS.HEIGHT_MIN,
    LIMITS.HEIGHT_MAX,
    "Enter a wall height from 0 to 200 m.",
    "Height must be between 0 and 200 m.",
  );
  if (heightError) errors.obstructionHeightM = heightError;

  return errors;
}

/** Only the fields required for a live preview (name is not required). */
export function validateSunFields(form: SpotFormState): FieldErrors {
  const all = validateSpotForm(form);
  const sun: FieldErrors = {};
  for (const key of SUN_FIELD_KEYS) {
    const message = all[key];
    if (message) sun[key] = message;
  }
  return sun;
}

export function firstErrorKey(errors: FieldErrors): FieldKey | null {
  for (const key of ALL_FIELD_KEYS) {
    if (errors[key]) return key;
  }
  return null;
}

export function buildSpotInput(form: SpotFormState): SpotInput {
  const cityLabel = form.cityLabel.trim();
  return {
    name: form.name.trim(),
    ...(cityLabel ? { cityLabel } : {}),
    latitude: toFiniteNumber(form.latitude) ?? NaN,
    longitude: toFiniteNumber(form.longitude) ?? NaN,
    timezone: form.timezone.trim(),
    facingAzimuthDeg: toFiniteNumber(form.facing) ?? NaN,
    obstructionDistanceM: toFiniteNumber(form.distance) ?? NaN,
    obstructionHeightM: toFiniteNumber(form.height) ?? NaN,
  };
}

export type PreviewPayload = SunSpotInput & { cityLabel?: string };

/** Sun-only payload for POST /api/sun/preview; null while the draft isn't valid enough. */
export function buildPreviewPayload(form: SpotFormState): PreviewPayload | null {
  if (Object.keys(validateSunFields(form)).length > 0) return null;
  const cityLabel = form.cityLabel.trim();
  return {
    latitude: toFiniteNumber(form.latitude) ?? NaN,
    longitude: toFiniteNumber(form.longitude) ?? NaN,
    timezone: form.timezone.trim(),
    facingAzimuthDeg: toFiniteNumber(form.facing) ?? NaN,
    obstructionDistanceM: toFiniteNumber(form.distance) ?? NaN,
    obstructionHeightM: toFiniteNumber(form.height) ?? NaN,
    ...(cityLabel && cityLabel.length <= LIMITS.CITY_LABEL_MAX ? { cityLabel } : {}),
  };
}

/** Stable string key for the current valid preview payload, or null when invalid. */
export function previewGateKey(form: SpotFormState): string | null {
  const payload = buildPreviewPayload(form);
  return payload ? JSON.stringify(payload) : null;
}

const SERVER_FIELD_ALIASES: Record<string, FieldKey> = {
  name: "name",
  cityLabel: "cityLabel",
  city: "cityLabel",
  latitude: "latitude",
  longitude: "longitude",
  timezone: "timezone",
  facingAzimuthDeg: "facingAzimuthDeg",
  facing: "facingAzimuthDeg",
  obstructionDistanceM: "obstructionDistanceM",
  distance: "obstructionDistanceM",
  obstructionHeightM: "obstructionHeightM",
  height: "obstructionHeightM",
};

/** Translate a server `fields` map into editor errors plus any leftover messages. */
export function mapServerFieldErrors(fields: Record<string, string> | undefined): {
  mapped: FieldErrors;
  unmapped: string[];
} {
  const mapped: FieldErrors = {};
  const unmapped: string[] = [];
  if (!fields) return { mapped, unmapped };
  for (const [rawKey, message] of Object.entries(fields)) {
    const key = SERVER_FIELD_ALIASES[rawKey];
    if (key) {
      if (!mapped[key]) mapped[key] = message;
    } else {
      unmapped.push(message);
    }
  }
  return { mapped, unmapped };
}

/** Is this a plausible user-supplied date string (regardless of the supported range)? */
export function looksLikeDate(value: string): boolean {
  return DATE_PATTERN.test(value);
}
