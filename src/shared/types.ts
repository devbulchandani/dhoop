/** Frozen API and domain contracts for Dhoop. Shared by server and browser. */

export interface SpotInput {
  /** Nickname only (never a street address). Trimmed 1..50 chars. */
  name: string;
  /** Optional display label, trimmed max 40 chars. */
  cityLabel?: string;
  latitude: number;
  longitude: number;
  /** IANA time zone name, e.g. Asia/Kolkata. */
  timezone: string;
  /** Outward-facing direction, clockwise from true north (0=N, 90=E, 180=S, 270=W). Normalized to [0, 360). */
  facingAzimuthDeg: number;
  /** Horizontal distance to the opposite building, 1..200 m. */
  obstructionDistanceM: number;
  /** Opposite building top above this spot's floor, 0..200 m. */
  obstructionHeightM: number;
}

export interface Spot extends SpotInput {
  spotId: string;
  createdAt: string;
  updatedAt: string;
}

/** Fields needed to compute sun at a spot (SpotInput minus name/cityLabel, plus optional label). */
export type SunSpotInput = Pick<
  SpotInput,
  | "latitude"
  | "longitude"
  | "timezone"
  | "facingAzimuthDeg"
  | "obstructionDistanceM"
  | "obstructionHeightM"
>;

export type SkyState = "sun" | "shade" | "night";
export type CurrentState = "sun" | "shade" | "down";

export interface SunInterval {
  /** ISO-8601 UTC instant. */
  start: string;
  /** ISO-8601 UTC instant. */
  end: string;
  durationMinutes: number;
}

export interface SunSkyPoint {
  at: string;
  altitudeDeg: number;
  azimuthDeg: number;
  state: SkyState;
}

export interface SunCurrent {
  at: string;
  state: CurrentState;
  altitudeDeg: number;
  azimuthDeg: number;
  nextTransitionAt: string | null;
  nextTransitionTo: "sun" | "shade" | "down" | null;
  message: string;
}

export interface SunCalculation {
  date: string;
  timezone: string;
  computedAt: string;
  sunrise: string | null;
  sunset: string | null;
  solarNoon: string | null;
  daylightMinutes: number;
  obstructionElevationDeg: number;
  intervals: SunInterval[];
  totalSunMinutes: number;
  longestWindow: SunInterval | null;
  advice: string;
  skyPath: SunSkyPoint[];
  current: SunCurrent | null;
}

export interface ApiError {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
  };
}

export interface CityPreset {
  label: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

export type DemoSpot = SpotInput;
