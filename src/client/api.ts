/**
 * Dhoop browser API client. Every call is a same-origin relative `/api/...`
 * request; nothing here invents sun values or falls back to sample data.
 */
import type {
  ApiError as ApiErrorBody,
  Spot,
  SpotInput,
  SunCalculation,
  SunSpotInput,
} from "../shared/types";

const NETWORK_MESSAGE = "Couldn’t reach the server. Check your connection and try again.";
const UNEXPECTED_MESSAGE = "The server sent an unexpected response. Please try again.";
const ABORT_MESSAGE = "The request was cancelled.";

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Record<string, string>;

  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.fields = fields;
    Object.setPrototypeOf(this, ApiRequestError.prototype);
  }
}

export interface PreviewRequestBody extends SunSpotInput {
  cityLabel?: string;
  date?: string;
}

export function isAbortError(error: unknown): boolean {
  if (typeof DOMException !== "undefined" && error instanceof DOMException && error.name === "AbortError") {
    return true;
  }
  return typeof error === "object" && error !== null && (error as { name?: unknown }).name === "AbortError";
}

export function toApiError(error: unknown): ApiRequestError {
  if (error instanceof ApiRequestError) return error;
  if (isAbortError(error)) return new ApiRequestError(0, "ABORTED", ABORT_MESSAGE);
  return new ApiRequestError(0, "UNKNOWN", "Something went wrong. Please try again.");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function defaultMessageFor(status: number): string {
  if (status === 400) return "That request couldn’t be completed. Check the details and try again.";
  if (status === 404) return "That spot was not found. It may have been removed.";
  if (status === 409) return "That change conflicted with another update. Refresh and try again.";
  if (status === 413) return "That request was too large.";
  if (status >= 500) return "The server had a problem. Please try again in a moment.";
  return "Something went wrong. Please try again.";
}

function toRequestError(status: number, body: unknown): ApiRequestError {
  const raw = isRecord(body) ? (body as Partial<ApiErrorBody>) : null;
  const error = raw && isRecord(raw.error) ? raw.error : null;
  if (error && typeof error.message === "string" && error.message.trim() !== "") {
    const code = typeof error.code === "string" && error.code ? error.code : `HTTP_${status}`;
    const fields =
      error.fields && isRecord(error.fields)
        ? Object.fromEntries(
            Object.entries(error.fields).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
          )
        : undefined;
    return new ApiRequestError(status, code, error.message, fields);
  }
  return new ApiRequestError(status, `HTTP_${status}`, defaultMessageFor(status));
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  let payload: string | undefined;
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? "GET",
      headers,
      body: payload,
      signal: options.signal,
      cache: "no-store",
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new ApiRequestError(0, "NETWORK", NETWORK_MESSAGE);
  }

  let body: unknown = null;
  try {
    const text = await response.text();
    if (text) {
      try {
        body = JSON.parse(text) as unknown;
      } catch {
        body = null;
      }
    }
  } catch (error) {
    if (isAbortError(error)) throw error;
    body = null;
  }

  if (!response.ok) throw toRequestError(response.status, body);
  if (body === null) throw new ApiRequestError(response.status, "BAD_RESPONSE", UNEXPECTED_MESSAGE);
  return body as T;
}

function badResponse(): ApiRequestError {
  return new ApiRequestError(200, "BAD_RESPONSE", UNEXPECTED_MESSAGE);
}

function readSpot(data: unknown): Spot {
  if (!isRecord(data) || !isRecord(data.spot) || typeof data.spot.spotId !== "string") throw badResponse();
  return data.spot as unknown as Spot;
}

function readCalculation(data: unknown): SunCalculation {
  if (
    !isRecord(data) ||
    typeof data.date !== "string" ||
    typeof data.timezone !== "string" ||
    !Array.isArray(data.intervals) ||
    !Array.isArray(data.skyPath)
  ) {
    throw badResponse();
  }
  return data as unknown as SunCalculation;
}

export async function listSpots(signal?: AbortSignal): Promise<Spot[]> {
  const data = await request<unknown>("/api/spots", { signal });
  if (!isRecord(data) || !Array.isArray(data.spots)) throw badResponse();
  return data.spots as Spot[];
}

export async function createSpot(input: SpotInput, signal?: AbortSignal): Promise<Spot> {
  const data = await request<unknown>("/api/spots", { method: "POST", body: input, signal });
  return readSpot(data);
}

export async function updateSpot(spotId: string, input: SpotInput, signal?: AbortSignal): Promise<Spot> {
  const data = await request<unknown>(`/api/spots/${encodeURIComponent(spotId)}`, {
    method: "PUT",
    body: input,
    signal,
  });
  return readSpot(data);
}

export async function deleteSpot(spotId: string, signal?: AbortSignal): Promise<void> {
  await request<unknown>(`/api/spots/${encodeURIComponent(spotId)}`, { method: "DELETE", signal });
}

export async function getSun(spotId: string, date: string, signal?: AbortSignal): Promise<SunCalculation> {
  const query = `?date=${encodeURIComponent(date)}`;
  const data = await request<unknown>(`/api/spots/${encodeURIComponent(spotId)}/sun${query}`, { signal });
  return readCalculation(data);
}

export async function previewSun(body: PreviewRequestBody, signal?: AbortSignal): Promise<SunCalculation> {
  const data = await request<unknown>("/api/sun/preview", { method: "POST", body, signal });
  if (!isRecord(data) || !isRecord(data.calculation)) throw badResponse();
  return readCalculation(data.calculation);
}
