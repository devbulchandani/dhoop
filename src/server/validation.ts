/**
 * Request validation for the Dhoop API.
 *
 * Everything the browser can send is validated here with strict zod schemas:
 * unknown keys are rejected, numbers must be finite JSON numbers (never coerced
 * from strings or null), and strings are trimmed and length-capped.
 * `src/shared/constants.ts` (LIMITS) is the single source of numeric bounds.
 */
import { z } from "zod";
import { LIMITS } from "../shared/constants";
import type { SpotInput, SunSpotInput } from "../shared/types";
import { isValidDateString, isValidIanaZone } from "./solar";

/** Facing azimuth is accepted in [0, 360] and stored in [0, 360). `-0` becomes `0`. */
export function normalizeFacingAzimuth(value: number): number {
  const normalized = ((value % 360) + 360) % 360;
  return normalized === 0 ? 0 : normalized;
}

/**
 * Validate a calendar date string against the frozen format/range.
 * Returns a human-readable message when invalid, or `null` when valid.
 * Range is inclusive: LIMITS.MIN_DATE..LIMITS.MAX_DATE (2025-01-01..2028-12-31).
 */
export function validateDateString(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return "date must use the YYYY-MM-DD format (for example, 2026-12-20).";
  }
  if (!isValidDateString(value)) {
    return "date must be a real calendar date (for example, 2026-12-20).";
  }
  if (value < LIMITS.MIN_DATE || value > LIMITS.MAX_DATE) {
    return `date must be between ${LIMITS.MIN_DATE} and ${LIMITS.MAX_DATE}.`;
  }
  return null;
}

/** Finite JSON number in [min, max]; strings, null, NaN and Infinity are rejected. */
function boundedNumber(label: string, min: number, max: number) {
  return z
    .number({
      required_error: `${label} is required.`,
      invalid_type_error: `${label} must be a finite number.`,
    })
    .finite(`${label} must be a finite number.`)
    .min(min, `${label} must be at least ${min}.`)
    .max(max, `${label} must be at most ${max}.`);
}

/**
 * Display-label string: reject absurdly long raw input cheaply (body limit is
 * also capped in app.ts), then enforce the real limits after trimming so
 * `"  East balcony  "` is accepted as `"East balcony"`.
 */
function trimmedCappedString(label: string, min: number, max: number) {
  return z
    .string({
      required_error: `${label} is required.`,
      invalid_type_error: `${label} must be a string.`,
    })
    .max(500, `${label} must be at most ${max} characters.`)
    .trim()
    .min(min, min <= 1 ? `${label} must not be empty.` : `${label} must be at least ${min} characters.`)
    .max(max, `${label} must be at most ${max} characters.`);
}

const nameField = trimmedCappedString("name", LIMITS.NAME_MIN, LIMITS.NAME_MAX);

const cityLabelField = z
  .string({ invalid_type_error: "cityLabel must be a string." })
  .max(500, `cityLabel must be at most ${LIMITS.CITY_LABEL_MAX} characters.`)
  .trim()
  .max(LIMITS.CITY_LABEL_MAX, `cityLabel must be at most ${LIMITS.CITY_LABEL_MAX} characters.`)
  .optional()
  .transform((value) => (value === undefined || value === "" ? undefined : value));

const latitudeField = boundedNumber("latitude", LIMITS.LATITUDE_MIN, LIMITS.LATITUDE_MAX);
const longitudeField = boundedNumber("longitude", LIMITS.LONGITUDE_MIN, LIMITS.LONGITUDE_MAX);

const timezoneField = z
  .string({
    required_error: "timezone is required.",
    invalid_type_error: "timezone must be a string such as Asia/Kolkata.",
  })
  .max(100, "timezone must be at most 100 characters.")
  .refine((value) => isValidIanaZone(value), {
    message: "timezone must be a valid IANA time zone name (for example, Asia/Kolkata).",
  });

const facingAzimuthField = boundedNumber("facingAzimuthDeg", LIMITS.FACING_MIN, LIMITS.FACING_MAX).transform(
  normalizeFacingAzimuth,
);
const obstructionDistanceField = boundedNumber(
  "obstructionDistanceM",
  LIMITS.DISTANCE_MIN,
  LIMITS.DISTANCE_MAX,
);
const obstructionHeightField = boundedNumber("obstructionHeightM", LIMITS.HEIGHT_MIN, LIMITS.HEIGHT_MAX);

/** Shared numeric/orientation fields for a spot (everything except display-only fields). */
function spotCoreShape() {
  return {
    latitude: latitudeField,
    longitude: longitudeField,
    timezone: timezoneField,
    facingAzimuthDeg: facingAzimuthField,
    obstructionDistanceM: obstructionDistanceField,
    obstructionHeightM: obstructionHeightField,
  };
}

/** Full spot creation/replacement body. Strict: spotId/createdAt/updatedAt are rejected. */
export const spotInputSchema = z
  .object({
    name: nameField,
    cityLabel: cityLabelField,
    ...spotCoreShape(),
  })
  .strict();

/** Optional strict `YYYY-MM-DD` date within the supported range. */
export const dateStringSchema = z
  .string({ invalid_type_error: "date must be a string in YYYY-MM-DD format." })
  .superRefine((value, ctx) => {
    const message = validateDateString(value);
    if (message) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    }
  });

/**
 * Preview body: SpotInput minus the display-only `name`, plus an optional
 * `date` (defaults to today in `timezone`). `cityLabel` is accepted and
 * validated like a spot's label so a client sending "SpotInput minus name"
 * works, but it is ignored for the calculation. Unknown keys are still rejected.
 */
export const previewInputSchema = z
  .object({
    cityLabel: cityLabelField,
    ...spotCoreShape(),
    date: dateStringSchema.optional(),
  })
  .strict();

export type SpotInputData = z.infer<typeof spotInputSchema>;
export type PreviewInputData = z.infer<typeof previewInputSchema>;

/** Convert zod issues into a readable `{ field: message }` map for API error bodies. */
export function zodIssuesToFields(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    if (issue.code === z.ZodIssueCode.unrecognized_keys) {
      const prefix = issue.path.length > 0 ? `${issue.path.map(String).join(".")}.` : "";
      for (const key of issue.keys) {
        const field = `${prefix}${key}`;
        if (!(field in fields)) {
          fields[field] = "Unknown field. Remove it from the request.";
        }
      }
      continue;
    }
    const field = issue.path.length > 0 ? issue.path.map(String).join(".") : "body";
    if (!(field in fields)) {
      fields[field] = issue.message || "Invalid value.";
    }
  }
  return fields;
}

export type ValidationResult<T> = { ok: true; data: T } | { ok: false; fields: Record<string, string> };

export function validateSpotInput(value: unknown): ValidationResult<SpotInputData> {
  const parsed = spotInputSchema.safeParse(value);
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, fields: zodIssuesToFields(parsed.error) };
}

export function validatePreviewInput(value: unknown): ValidationResult<PreviewInputData> {
  const parsed = previewInputSchema.safeParse(value);
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, fields: zodIssuesToFields(parsed.error) };
}

export type DateQueryResult = { ok: true; date: string | undefined } | { ok: false; message: string };

/**
 * Validate the `date` query parameter for GET sun.
 * - absent -> { ok: true, date: undefined }
 * - repeated (`?date=a&date=b`) -> error
 * - malformed/impossible/out-of-range -> error
 */
export function parseDateQuery(values: string[] | undefined): DateQueryResult {
  if (values === undefined) return { ok: true, date: undefined };
  if (values.length !== 1) {
    return { ok: false, message: "date must be provided exactly once." };
  }
  const value = values[0] as string;
  const message = validateDateString(value);
  if (message) return { ok: false, message };
  return { ok: true, date: value };
}

/** Keep only the solar-relevant fields of a validated preview body. */
export function toSunSpotInput(input: PreviewInputData): SunSpotInput {
  return {
    latitude: input.latitude,
    longitude: input.longitude,
    timezone: input.timezone,
    facingAzimuthDeg: input.facingAzimuthDeg,
    obstructionDistanceM: input.obstructionDistanceM,
    obstructionHeightM: input.obstructionHeightM,
  };
}

/** Keep only the allowed SpotInput fields (never spotId/timestamps) from a validated body. */
export function toSpotInput(input: SpotInputData): SpotInput {
  return {
    name: input.name,
    ...(input.cityLabel !== undefined ? { cityLabel: input.cityLabel } : {}),
    latitude: input.latitude,
    longitude: input.longitude,
    timezone: input.timezone,
    facingAzimuthDeg: input.facingAzimuthDeg,
    obstructionDistanceM: input.obstructionDistanceM,
    obstructionHeightM: input.obstructionHeightM,
  };
}

/** Extract the solar inputs from a stored Spot (ignores spotId/name/timestamps). */
export function spotToSunSpotInput(spot: SpotInput): SunSpotInput {
  return {
    latitude: spot.latitude,
    longitude: spot.longitude,
    timezone: spot.timezone,
    facingAzimuthDeg: spot.facingAzimuthDeg,
    obstructionDistanceM: spot.obstructionDistanceM,
    obstructionHeightM: spot.obstructionHeightM,
  };
}
