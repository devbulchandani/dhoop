/**
 * Dhoop HTTP application (Hono).
 *
 * Serves the JSON API under /api/* and the single-file SPA HTML for every other
 * GET. The same app is used by the local Node dev server (src/server/dev.ts)
 * and bundled into the Lambda entry (src/server/lambda.ts).
 */
import { Hono } from "hono";
import type { Context } from "hono";
import { LIMITS } from "../shared/constants";
import type { Spot, SpotInput } from "../shared/types";
import { sortAndCapSpots, type SpotRepository } from "./repository";
import { computeSunCalculation, todayInZone } from "./solar";
import {
  parseDateQuery,
  spotToSunSpotInput,
  toSpotInput,
  toSunSpotInput,
  validatePreviewInput,
  validateSpotInput,
  type ValidationResult,
} from "./validation";

const HEALTH_BODY = { status: "ok", service: "dhoop", version: "1.0.0" } as const;

/** API request bodies are tiny (a spot or a preview). Anything larger is rejected before parsing. */
export const MAX_BODY_BYTES = 32 * 1024;
/** Generated ids are UUIDs; anything far longer is rejected before DynamoDB or logging. */
export const MAX_SPOT_ID_CHARS = 64;
/** Keep request/error log lines bounded even if a client sends an enormous path. */
const MAX_LOGGED_PATH_CHARS = 200;

function isPlausibleSpotId(spotId: string | undefined): spotId is string {
  return typeof spotId === "string" && spotId.length > 0 && spotId.length <= MAX_SPOT_ID_CHARS;
}

function loggablePath(path: string): string {
  return path.length > MAX_LOGGED_PATH_CHARS ? `${path.slice(0, MAX_LOGGED_PATH_CHARS)}\u2026` : path;
}

export type LogFn = (line: string, meta?: Record<string, unknown>) => void;

export interface AppDeps {
  repo: SpotRepository;
  /** Injected clock in epoch milliseconds; defaults to Date.now. */
  now?: () => number;
  /** Returns the SPA HTML served for non-API GET requests. */
  getHtml: () => string;
  /** Structured logger: receives short event names plus metadata only (never bodies). */
  log?: LogFn;
}

type ErrorStatus = 400 | 404 | 409 | 500;
type ErrorCode = "VALIDATION_ERROR" | "NOT_FOUND" | "SPOT_LIMIT_REACHED" | "INTERNAL_ERROR";

function isApiPath(path: string): boolean {
  return path === "/api" || path.startsWith("/api/");
}

function errorBody(code: ErrorCode, message: string, fields?: Record<string, string>) {
  return { error: fields ? { code, message, fields } : { code, message } };
}

function errorResponse(
  c: Context,
  status: ErrorStatus,
  code: ErrorCode,
  message: string,
  fields?: Record<string, string>,
) {
  return c.json(errorBody(code, message, fields), status);
}

function validationErrorResponse(c: Context, fields: Record<string, string>) {
  return errorResponse(
    c,
    400,
    "VALIDATION_ERROR",
    "Request validation failed. Check the fields and try again.",
    fields,
  );
}

function spotNotFound(c: Context) {
  return errorResponse(c, 404, "NOT_FOUND", "Spot not found.");
}

function spotLimitReached(c: Context) {
  return errorResponse(
    c,
    409,
    "SPOT_LIMIT_REACHED",
    `You can save at most ${LIMITS.MAX_SPOTS} spots. Delete an existing spot before adding another.`,
  );
}

function isRangeError(error: unknown): error is Error {
  return error instanceof RangeError || (typeof error === "object" && error !== null && (error as { name?: unknown }).name === "RangeError");
}

/** Readable, capped 400 message for solar RangeErrors (invalid date/range/timezone). */
function rangeErrorMessage(error: Error): string {
  const message = typeof error.message === "string" ? error.message.trim() : "";
  return message ? message.slice(0, 240) : "The requested date is outside the supported range.";
}

type JsonBodyResult = { ok: true; value: unknown } | { ok: false; message: string };

/**
 * Read and JSON-parse a request body with a hard byte cap. Malformed JSON is a
 * client error (VALIDATION_ERROR), never a 500. We read the stream ourselves so
 * an oversized body is cut off rather than buffered in full.
 */
async function readJsonBody(c: Context): Promise<JsonBodyResult> {
  const contentLengthHeader = c.req.header("content-length");
  if (contentLengthHeader !== undefined) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      return { ok: false, message: "Request body is too large." };
    }
  }

  const request = c.req.raw;
  let text = "";
  if (request.body) {
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          bytes += value.byteLength;
          if (bytes > MAX_BODY_BYTES) {
            try {
              await reader.cancel();
            } catch {
              /* the stream may already be closed */
            }
            return { ok: false, message: "Request body is too large." };
          }
          text += decoder.decode(value, { stream: true });
        }
      }
      text += decoder.decode();
    } catch {
      return { ok: false, message: "Request body could not be read." };
    }
  }

  if (text.trim() === "") {
    return { ok: false, message: "Request body must be valid JSON." };
  }
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, message: "Request body must be valid JSON." };
  }
}

/** Validate a parsed body against a schema; on failure returns the field map. */
function validateBody<T>(
  value: unknown,
  validate: (input: unknown) => ValidationResult<T>,
): { ok: true; data: T } | { ok: false; fields: Record<string, string> } {
  return validate(value);
}

function newTimestamp(nowMs: number): string {
  return new Date(nowMs).toISOString();
}

/** Full replacement spot: new body fields + timestamps, with identity and createdAt preserved. */
function mergeSpot(existing: Spot, input: SpotInput, nowMs: number): Spot {
  const merged: Spot = {
    spotId: existing.spotId,
    name: input.name,
    latitude: input.latitude,
    longitude: input.longitude,
    timezone: input.timezone,
    facingAzimuthDeg: input.facingAzimuthDeg,
    obstructionDistanceM: input.obstructionDistanceM,
    obstructionHeightM: input.obstructionHeightM,
    createdAt: existing.createdAt,
    updatedAt: newTimestamp(nowMs),
  };
  if (input.cityLabel !== undefined) merged.cityLabel = input.cityLabel;
  return merged;
}

export function createApp(deps: AppDeps): Hono {
  const { repo, getHtml } = deps;
  const now: () => number = deps.now ?? (() => Date.now());
  const log: LogFn = deps.log ?? (() => undefined);
  const app = new Hono();

  // ---- Cross-cutting middleware: security/cache headers + one log line per request.
  app.use("*", async (c, next) => {
    const started = performance.now();
    const method = c.req.method;
    const rawPath = c.req.path;
    const api = isApiPath(rawPath);
    const path = loggablePath(rawPath);
    // Set headers before the handler runs so error/not-found responses inherit them too.
    c.header("X-Content-Type-Options", "nosniff");
    if (api) c.header("Cache-Control", "no-store");
    try {
      await next();
    } finally {
      const status = c.res ? c.res.status : 500;
      const durationMs = Math.round((performance.now() - started) * 10) / 10;
      log("request", { method, path, status, durationMs });
    }
  });

  // ---- Health
  app.get("/api/health", (c) => c.json(HEALTH_BODY));

  // ---- Spots CRUD
  app.get("/api/spots", async (c) => {
    const spots = sortAndCapSpots(await repo.listSpots());
    return c.json({ spots });
  });

  app.post("/api/spots", async (c) => {
    const body = await readJsonBody(c);
    if (!body.ok) return errorResponse(c, 400, "VALIDATION_ERROR", body.message);
    const validated = validateBody(body.value, validateSpotInput);
    if (!validated.ok) return validationErrorResponse(c, validated.fields);
    const input = toSpotInput(validated.data);

    const existing = await repo.listSpots();
    if (existing.length >= LIMITS.MAX_SPOTS) {
      return spotLimitReached(c);
    }

    const nowMs = now();
    const timestamp = newTimestamp(nowMs);
    const spot: Spot = {
      spotId: crypto.randomUUID(),
      ...input,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    const saved = await repo.createSpot(spot);
    // Serialize the cap decision after the write too: if concurrent creates
    // pushed the table over 50, keep the first 50 in list order and make the
    // owner of an evicted spot receive the 409 rather than a phantom 201.
    const keptIds = await repo.enforceSpotCap(LIMITS.MAX_SPOTS);
    if (!keptIds.includes(saved.spotId)) {
      return spotLimitReached(c);
    }
    return c.json({ spot: saved }, 201);
  });

  // The /sun route is registered before /:spotId for readability; path shapes differ anyway.
  app.get("/api/spots/:spotId/sun", async (c) => {
    const spotId = c.req.param("spotId");
    if (!isPlausibleSpotId(spotId)) return spotNotFound(c);
    const spot = await repo.getSpot(spotId);
    if (!spot) return spotNotFound(c);

    const dateResult = parseDateQuery(c.req.queries("date"));
    if (!dateResult.ok) {
      return validationErrorResponse(c, { date: dateResult.message });
    }

    const nowMs = now();
    try {
      const date = dateResult.date ?? todayInZone(spot.timezone, nowMs);
      const calculation = computeSunCalculation(spotToSunSpotInput(spot), date, nowMs);
      return c.json(calculation);
    } catch (error) {
      if (isRangeError(error)) {
        return errorResponse(c, 400, "VALIDATION_ERROR", rangeErrorMessage(error));
      }
      throw error;
    }
  });

  app.get("/api/spots/:spotId", async (c) => {
    const spotId = c.req.param("spotId");
    if (!isPlausibleSpotId(spotId)) return spotNotFound(c);
    const spot = await repo.getSpot(spotId);
    if (!spot) return spotNotFound(c);
    return c.json({ spot });
  });

  app.put("/api/spots/:spotId", async (c) => {
    const spotId = c.req.param("spotId");
    if (!isPlausibleSpotId(spotId)) return spotNotFound(c);
    const body = await readJsonBody(c);
    if (!body.ok) return errorResponse(c, 400, "VALIDATION_ERROR", body.message);
    const validated = validateBody(body.value, validateSpotInput);
    if (!validated.ok) return validationErrorResponse(c, validated.fields);

    const existing = await repo.getSpot(spotId);
    if (!existing) return spotNotFound(c);

    // Only validated SpotInput fields are merged; spotId/createdAt come from the stored item.
    const merged = mergeSpot(existing, toSpotInput(validated.data), now());
    const saved = await repo.updateSpot(merged);
    return c.json({ spot: saved });
  });

  app.delete("/api/spots/:spotId", async (c) => {
    const spotId = c.req.param("spotId");
    if (!isPlausibleSpotId(spotId)) return spotNotFound(c);
    const existing = await repo.getSpot(spotId);
    if (!existing) return spotNotFound(c);
    const deleted = await repo.deleteSpot(spotId);
    if (!deleted) return spotNotFound(c);
    return c.json({ deleted: true, spotId });
  });

  // ---- Solar preview (never saves)
  app.post("/api/sun/preview", async (c) => {
    const body = await readJsonBody(c);
    if (!body.ok) return errorResponse(c, 400, "VALIDATION_ERROR", body.message);
    const validated = validateBody(body.value, validatePreviewInput);
    if (!validated.ok) return validationErrorResponse(c, validated.fields);

    const nowMs = now();
    try {
      const date = validated.data.date ?? todayInZone(validated.data.timezone, nowMs);
      const calculation = computeSunCalculation(toSunSpotInput(validated.data), date, nowMs);
      return c.json({ calculation });
    } catch (error) {
      if (isRangeError(error)) {
        return errorResponse(c, 400, "VALIDATION_ERROR", rangeErrorMessage(error));
      }
      throw error;
    }
  });

  // ---- SPA HTML for any non-API GET (and 404 for other unmatched routes)
  const sendHtml = (c: Context) =>
    c.body(getHtml(), 200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
    });

  app.notFound((c) => {
    const path = c.req.path;
    if (isApiPath(path)) {
      return errorResponse(c, 404, "NOT_FOUND", "API route not found.");
    }
    if (c.req.method === "GET") {
      return sendHtml(c);
    }
    return errorResponse(c, 404, "NOT_FOUND", "Route not found.");
  });

  // ---- Last-resort error handler: structured server-side log, generic client response.
  app.onError((error, c) => {
    const method = c.req.method;
    const rawPath = c.req.path;
    const path = loggablePath(rawPath);
    const errorName = error instanceof Error ? error.name : "UnknownError";
    const rawMessage = error instanceof Error ? error.message : String(error);
    log("error", { method, path, errorName, errorMessage: rawMessage.slice(0, 500) });
    if (isApiPath(rawPath)) {
      return errorResponse(
        c,
        500,
        "INTERNAL_ERROR",
        "Something went wrong on the server. Please try again.",
      );
    }
    return c.text("Internal Server Error", 500, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
    });
  });

  return app;
}
