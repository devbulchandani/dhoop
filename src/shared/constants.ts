import type { CityPreset, DemoSpot } from "./types";

export const APP_NAME = "dhoop";
export const APP_TITLE = "Dhoop — When winter sun finds your spot";
export const APP_VERSION = "1.0.0";

export const LIMITS = {
  MAX_SPOTS: 50,
  MIN_DATE: "2025-01-01",
  MAX_DATE: "2028-12-31",
  NAME_MIN: 1,
  NAME_MAX: 50,
  CITY_LABEL_MAX: 40,
  LATITUDE_MIN: -90,
  LATITUDE_MAX: 90,
  LONGITUDE_MIN: -180,
  LONGITUDE_MAX: 180,
  FACING_MIN: 0,
  FACING_MAX: 360,
  DISTANCE_MIN: 1,
  DISTANCE_MAX: 200,
  HEIGHT_MIN: 0,
  HEIGHT_MAX: 200,
} as const;

/** Preset list shown in the editor. Jaipur is the default. */
export const CITIES: readonly CityPreset[] = [
  { label: "Jaipur", latitude: 26.9124, longitude: 75.7873, timezone: "Asia/Kolkata" },
  { label: "Delhi", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" },
  { label: "Mumbai", latitude: 19.076, longitude: 72.8777, timezone: "Asia/Kolkata" },
  { label: "Bengaluru", latitude: 12.9716, longitude: 77.5946, timezone: "Asia/Kolkata" },
  { label: "Srinagar", latitude: 34.0837, longitude: 74.7973, timezone: "Asia/Kolkata" },
  { label: "Leh", latitude: 34.1526, longitude: 77.5771, timezone: "Asia/Kolkata" },
] as const;

export const DEFAULT_CITY: CityPreset = CITIES[0];

/**
 * Illustrative seeded demo spots. Both are in Jaipur, 18 m from a 12 m-high
 * opposite wall relative to the spot floor; only orientation differs.
 */
export const DEMO_SPOTS: readonly DemoSpot[] = [
  {
    name: "East balcony",
    cityLabel: "Jaipur",
    latitude: 26.9124,
    longitude: 75.7873,
    timezone: "Asia/Kolkata",
    facingAzimuthDeg: 90,
    obstructionDistanceM: 18,
    obstructionHeightM: 12,
  },
  {
    name: "West balcony",
    cityLabel: "Jaipur",
    latitude: 26.9124,
    longitude: 75.7873,
    timezone: "Asia/Kolkata",
    facingAzimuthDeg: 270,
    obstructionDistanceM: 18,
    obstructionHeightM: 12,
  },
] as const;

export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
