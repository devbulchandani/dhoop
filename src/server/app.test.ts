/**
 * Backend unit tests: Hono app (validation, CRUD, solar routes, errors, logging),
 * in-memory repository, and DynamoDB repository command usage against a fake client.
 * No network, no AWS credentials; the clock is injected and the real solar module is used.
 */
import { describe, expect, it, vi } from "vitest";
import type { Hono } from "hono";
import {
  DeleteCommand,
  GetCommand,
  PutCommand,
  ScanCommand,
  type DynamoDBDocumentClient,
} from "@aws-sdk/lib-dynamodb";
import { DEMO_SPOTS, LIMITS } from "../shared/constants";
import type { Spot, SunCalculation } from "../shared/types";
import { createApp } from "./app";
import { DynamoDBSpotRepository, InMemorySpotRepository } from "./repository";

/* -------------------------------------------------------------------------- */
/* Fixtures & helpers                                                          */
/* -------------------------------------------------------------------------- */

const HTML =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Dhoop — When winter sun finds your spot</title></head><body><div id="root"></div></body></html>';

/** 2026-12-20 11:30 India Standard Time. */
const T_1130 = Date.parse("2026-12-20T06:00:00.000Z");

type LogEntry = { line: string; meta?: Record<string, unknown> };

function setup(options: { initial?: Spot[]; now?: number; getHtml?: () => string } = {}) {
  let currentNow = options.now ?? T_1130;
  const logs: LogEntry[] = [];
  const repo = new InMemorySpotRepository(options.initial ?? []);
  const app = createApp({
    repo,
    now: () => currentNow,
    getHtml: options.getHtml ?? (() => HTML),
    log: (line, meta) => {
      logs.push({ line, meta });
    },
  });
  return {
    app,
    repo,
    logs,
    setNow: (ms: number) => {
      currentNow = ms;
    },
    getNow: () => currentNow,
  };
}

interface CallOptions {
  body?: unknown;
  rawBody?: string;
  headers?: Record<string, string>;
}

async function call(app: Hono, method: string, path: string, options: CallOptions = {}) {
  const headers: Record<string, string> = { accept: "application/json", ...(options.headers ?? {}) };
  let body: string | undefined;
  if (options.rawBody !== undefined) {
    body = options.rawBody;
    if (!("content-type" in headers)) headers["content-type"] = "application/json";
  } else if (options.body !== undefined) {
    body = JSON.stringify(options.body);
    headers["content-type"] = "application/json";
  }
  const response = await app.request(path, { method, headers, body });
  const text = await response.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return {
    response,
    status: response.status,
    text,
    json,
    contentType: response.headers.get("content-type") ?? "",
    cacheControl: response.headers.get("cache-control") ?? "",
  };
}

/** A valid create body based on the frozen DEMO_SPOTS[0] (East balcony, Jaipur). */
function eastBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...DEMO_SPOTS[0], ...overrides };
}

/** A valid create body for the West balcony demo spot. */
function westBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...DEMO_SPOTS[1], ...overrides };
}

function nyBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: "New York south",
    cityLabel: "New York",
    latitude: 40.7128,
    longitude: -74.006,
    timezone: "America/New_York",
    facingAzimuthDeg: 180,
    obstructionDistanceM: 18,
    obstructionHeightM: 0, // clear horizon: the low December NYC sun would otherwise be blocked by the 33.7° wall
    ...overrides,
  };
}

/** A stored Spot generated for repository/cap tests with strictly increasing timestamps. */
function storedSpot(index: number, overrides: Partial<Spot> = {}): Spot {
  const createdAt = new Date(Date.parse("2026-01-01T00:00:00.000Z") + index * 1000).toISOString();
  return {
    spotId: `seed-${String(index).padStart(3, "0")}`,
    name: `Seed spot ${index}`,
    cityLabel: "Jaipur",
    latitude: 26.9124,
    longitude: 75.7873,
    timezone: "Asia/Kolkata",
    facingAzimuthDeg: 90,
    obstructionDistanceM: 18,
    obstructionHeightM: 12,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

async function createSpot(app: Hono, overrides: Record<string, unknown> = {}): Promise<Spot> {
  const res = await call(app, "POST", "/api/spots", { body: eastBody(overrides) });
  expect(res.status, `create failed: ${res.text}`).toBe(201);
  return res.json.spot as Spot;
}

async function getSun(app: Hono, spotId: string, query = "") {
  return call(app, "GET", `/api/spots/${encodeURIComponent(spotId)}/sun${query}`);
}

function expectFrozenError(
  res: Awaited<ReturnType<typeof call>>,
  status: number,
  code: string,
  fields?: string[],
) {
  expect(res.status).toBe(status);
  expect(res.contentType).toMatch(/^application\/json/);
  expect(res.json).toBeTruthy();
  expect(res.json.error).toBeTypeOf("object");
  expect(res.json.error.code).toBe(code);
  expect(typeof res.json.error.message).toBe("string");
  expect(res.json.error.message.length).toBeGreaterThan(0);
  expect(Object.keys(res.json.error).every((key) => ["code", "message", "fields"].includes(key))).toBe(true);
  if (fields) {
    expect(res.json.error.fields).toBeTypeOf("object");
    for (const field of fields) {
      expect(typeof res.json.error.fields[field], `missing fields.${field}`).toBe("string");
      expect(res.json.error.fields[field].length).toBeGreaterThan(0);
    }
  }
  // Responses must never carry stack traces.
  expect(res.text).not.toMatch(/\n\s+at\s+[\w$.<>[\]]+\s+\(/);
}

function expectValidationError(
  res: Awaited<ReturnType<typeof call>>,
  fields?: string[],
  messagePattern?: RegExp,
) {
  expectFrozenError(res, 400, "VALIDATION_ERROR", fields);
  for (const field of fields ?? []) {
    if (messagePattern) expect(res.json.error.fields[field]).toMatch(messagePattern);
  }
}

/** Minimal fake document client that records commands and replies via a handler. */
function fakeDynamo(reply: (command: unknown) => unknown) {
  const sent: unknown[] = [];
  const send = vi.fn(async (command: unknown) => {
    sent.push(command);
    return reply(command);
  });
  const client = { send } as unknown as DynamoDBDocumentClient;
  return { client, sent, send };
}

/* -------------------------------------------------------------------------- */
/* Health, SPA HTML, not-found                                                 */
/* -------------------------------------------------------------------------- */

describe("GET /api/health", () => {
  it("returns the exact frozen health body as JSON with no-store", async () => {
    const { app } = setup();
    const res = await call(app, "GET", "/api/health");
    expect(res.status).toBe(200);
    expect(res.contentType).toMatch(/^application\/json/);
    expect(res.json).toEqual({ status: "ok", service: "dhoop", version: "1.0.0" });
    expect(Object.keys(res.json).sort()).toEqual(["service", "status", "version"]);
    expect(res.cacheControl).toBe("no-store");
    expect(res.response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("does not need a repository call", async () => {
    const repo = new InMemorySpotRepository();
    const listSpy = vi.spyOn(repo, "listSpots");
    const app = createApp({ repo, now: () => T_1130, getHtml: () => HTML });
    const res = await call(app, "GET", "/api/health");
    expect(res.status).toBe(200);
    expect(listSpy).not.toHaveBeenCalled();
  });
});

describe("SPA HTML and non-API routes", () => {
  it("serves the SPA HTML for GET / with the required content type and security headers", async () => {
    const { app } = setup();
    const res = await call(app, "GET", "/");
    expect(res.status).toBe(200);
    expect(res.contentType).toBe("text/html; charset=utf-8");
    expect(res.text).toBe(HTML);
    expect(res.cacheControl).toBe("no-cache");
    expect(res.response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res.response.headers.get("x-frame-options")).toBe("DENY");
  });

  it("serves the same HTML for unknown non-API GET paths (including dotted paths)", async () => {
    const { app } = setup();
    for (const path of ["/spots/demo", "/anything/at/all?x=1", "/favicon.ico", "/deep/link/with%20space"]) {
      const res = await call(app, "GET", path);
      expect(res.status, `GET ${path}`).toBe(200);
      expect(res.contentType).toBe("text/html; charset=utf-8");
      expect(res.text).toBe(HTML);
    }
  });

  it("returns JSON 404 NOT_FOUND for unknown /api routes (any method)", async () => {
    const { app } = setup();
    for (const [method, path] of [
      ["GET", "/api/nope"],
      ["POST", "/api/nope"],
      ["DELETE", "/api/spots/abc/extra"],
      ["GET", "/api"],
      ["PUT", "/api/spots"],
    ] as const) {
      const res = await call(app, method, path, method === "POST" || method === "PUT" ? { body: {} } : {});
      expectFrozenError(res, 404, "NOT_FOUND");
      // format: a PUT to the collection is an unknown route here, not a validation error.
      expect(res.json.error.fields).toBeUndefined();
      expect(res.cacheControl).toBe("no-store");
    }
  });

  it("returns JSON 404 for unknown non-API methods and never falls back to HTML", async () => {
    const { app } = setup();
    for (const [method, path] of [
      ["POST", "/spots/demo"],
      ["PUT", "/"],
      ["DELETE", "/anything"],
    ] as const) {
      const res = await call(app, method, path, { body: {} });
      expectFrozenError(res, 404, "NOT_FOUND");
      expect(res.text).not.toContain("<html");
    }
  });
});

/* -------------------------------------------------------------------------- */
/* CRUD                                                                        */
/* -------------------------------------------------------------------------- */

describe("Spots CRUD", () => {
  it("GET /api/spots returns an empty list initially", async () => {
    const { app } = setup();
    const res = await call(app, "GET", "/api/spots");
    expect(res.status).toBe(200);
    expect(res.contentType).toMatch(/^application\/json/);
    expect(res.json).toEqual({ spots: [] });
    expect(res.cacheControl).toBe("no-store");
  });

  it("POST creates a spot with trimmed strings, generated id, normalized facing and injected timestamps", async () => {
    const { app, getNow } = setup();
    const res = await call(app, "POST", "/api/spots", {
      body: eastBody({ name: "  East balcony  ", cityLabel: "  Jaipur  ", facingAzimuthDeg: 90 }),
    });
    expect(res.status).toBe(201);
    expect(res.contentType).toMatch(/^application\/json/);
    expect(res.cacheControl).toBe("no-store");
    expect(Object.keys(res.json)).toEqual(["spot"]);
    const spot = res.json.spot as Spot;
    expect(Object.keys(spot).sort()).toEqual(
      [
        "spotId",
        "name",
        "cityLabel",
        "latitude",
        "longitude",
        "timezone",
        "facingAzimuthDeg",
        "obstructionDistanceM",
        "obstructionHeightM",
        "createdAt",
        "updatedAt",
      ].sort(),
    );
    expect(spot.name).toBe("East balcony");
    expect(spot.cityLabel).toBe("Jaipur");
    expect(spot.latitude).toBe(26.9124);
    expect(spot.longitude).toBe(75.7873);
    expect(spot.timezone).toBe("Asia/Kolkata");
    expect(spot.facingAzimuthDeg).toBe(90);
    expect(spot.obstructionDistanceM).toBe(18);
    expect(spot.obstructionHeightM).toBe(12);
    expect(spot.createdAt).toBe(new Date(getNow()).toISOString());
    expect(spot.updatedAt).toBe(spot.createdAt);
    expect(spot.spotId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  });

  it("omits cityLabel when it is absent or blank (empty string normalized to undefined)", async () => {
    const { app } = setup();
    const { cityLabel: _noLabel, ...bodyWithoutCityLabel } = eastBody();
    expect("cityLabel" in bodyWithoutCityLabel).toBe(false);
    const absent = await call(app, "POST", "/api/spots", { body: bodyWithoutCityLabel });
    expect(absent.status).toBe(201);
    expect("cityLabel" in absent.json.spot).toBe(false);

    const blank = await call(app, "POST", "/api/spots", { body: eastBody({ name: "Blank label", cityLabel: "   " }) });
    expect(blank.status).toBe(201);
    expect("cityLabel" in blank.json.spot).toBe(false);

    const empty = await call(app, "POST", "/api/spots", { body: eastBody({ name: "Empty label", cityLabel: "" }) });
    expect(empty.status).toBe(201);
    expect("cityLabel" in empty.json.spot).toBe(false);
  });

  it("accepts inclusive boundary values and normalizes facing 360 (and -0) to 0", async () => {
    const { app } = setup();
    const at360 = await createSpot(app, { name: "Facing 360", facingAzimuthDeg: 360 });
    expect(at360.facingAzimuthDeg).toBe(0);

    const min = await createSpot(app, {
      name: "Bounds min",
      latitude: -90,
      longitude: -180,
      timezone: "UTC",
      facingAzimuthDeg: 0,
      obstructionDistanceM: 1,
      obstructionHeightM: 0,
    });
    expect(min).toMatchObject({ latitude: -90, longitude: -180, obstructionDistanceM: 1, obstructionHeightM: 0, facingAzimuthDeg: 0 });

    const max = await createSpot(app, {
      name: "Bounds max",
      latitude: 90,
      longitude: 180,
      timezone: "Pacific/Kiritimati",
      facingAzimuthDeg: 360,
      obstructionDistanceM: 200,
      obstructionHeightM: 200,
    });
    expect(max).toMatchObject({ latitude: 90, longitude: 180, obstructionDistanceM: 200, obstructionHeightM: 200, facingAzimuthDeg: 0 });

    const fractional = await createSpot(app, { name: "Fractional facing", facingAzimuthDeg: 359.5 });
    expect(fractional.facingAzimuthDeg).toBe(359.5);

    // "-0" can only be sent as raw JSON text (JSON.stringify turns -0 into 0).
    const raw = JSON.stringify(eastBody({ name: "Negative zero facing" })).replace(
      '"facingAzimuthDeg":90',
      '"facingAzimuthDeg":-0',
    );
    expect(raw).toContain('"facingAzimuthDeg":-0');
    const negZero = await call(app, "POST", "/api/spots", { rawBody: raw });
    expect(negZero.status).toBe(201);
    expect(Object.is(negZero.json.spot.facingAzimuthDeg, 0)).toBe(true);
  });

  it("GET /api/spots lists spots sorted by createdAt ascending, then GET by id returns each spot", async () => {
    const { app, setNow } = setup();
    const first = await createSpot(app, { name: "First" });
    setNow(T_1130 + 1000);
    const second = await createSpot(app, { name: "Second" });
    setNow(T_1130 + 2000);
    const third = await createSpot(app, { name: "Third" });

    const list = await call(app, "GET", "/api/spots");
    expect(list.status).toBe(200);
    expect(Object.keys(list.json)).toEqual(["spots"]);
    expect(list.json.spots.map((spot: Spot) => spot.name)).toEqual(["First", "Second", "Third"]);
    expect(list.json.spots.map((spot: Spot) => spot.spotId)).toEqual([first.spotId, second.spotId, third.spotId]);
    const createdTimes = list.json.spots.map((spot: Spot) => Date.parse(spot.createdAt));
    expect([...createdTimes].sort((a, b) => a - b)).toEqual(createdTimes);

    const fetched = await call(app, "GET", `/api/spots/${first.spotId}`);
    expect(fetched.status).toBe(200);
    expect(Object.keys(fetched.json)).toEqual(["spot"]);
    expect(fetched.json.spot).toEqual(first);
  });

  it("PUT replaces allowed fields, preserves spotId/createdAt, and bumps updatedAt from the injected clock", async () => {
    const { app, setNow } = setup();
    const created = await createSpot(app);
    const updatedAt = new Date(T_1130 + 60_000).toISOString();
    setNow(T_1130 + 60_000);

    const updateBody: Record<string, unknown> = {
      name: "  Renamed terrace  ",
      cityLabel: "Delhi",
      latitude: 28.6139,
      longitude: 77.209,
      timezone: "Asia/Kolkata",
      facingAzimuthDeg: 270,
      obstructionDistanceM: 25,
      obstructionHeightM: 20,
    };
    const res = await call(app, "PUT", `/api/spots/${created.spotId}`, { body: updateBody });
    expect(res.status).toBe(200);
    expect(res.contentType).toMatch(/^application\/json/);
    expect(Object.keys(res.json)).toEqual(["spot"]);
    const updated = res.json.spot as Spot;
    expect(updated.spotId).toBe(created.spotId);
    expect(updated.createdAt).toBe(created.createdAt);
    expect(updated.updatedAt).toBe(updatedAt);
    expect(updated).toMatchObject({
      name: "Renamed terrace",
      cityLabel: "Delhi",
      latitude: 28.6139,
      longitude: 77.209,
      facingAzimuthDeg: 270,
      obstructionDistanceM: 25,
      obstructionHeightM: 20,
      timezone: "Asia/Kolkata",
    });
    expect(updated.updatedAt > updated.createdAt).toBe(true);

    const fetched = await call(app, "GET", `/api/spots/${created.spotId}`);
    expect(fetched.json.spot).toEqual(updated);

    // Omitting cityLabel on a later PUT removes the optional label, and facing 360 is normalized.
    setNow(T_1130 + 120_000);
    const { cityLabel: _dropLabel, ...noLabelUpdate } = eastBody({ name: "No label now", facingAzimuthDeg: 360 });
    expect("cityLabel" in noLabelUpdate).toBe(false);
    const secondUpdate = await call(app, "PUT", `/api/spots/${created.spotId}`, {
      body: noLabelUpdate,
    });
    expect(secondUpdate.status).toBe(200);
    expect("cityLabel" in secondUpdate.json.spot).toBe(false);
    expect(secondUpdate.json.spot.facingAzimuthDeg).toBe(0);
    expect(secondUpdate.json.spot.spotId).toBe(created.spotId);
    expect(secondUpdate.json.spot.createdAt).toBe(created.createdAt);
    expect(secondUpdate.json.spot.updatedAt).toBe(new Date(T_1130 + 120_000).toISOString());
  });

  it("PUT rejects spotId/createdAt/updatedAt in the body and leaves the stored spot untouched", async () => {
    const { app, setNow } = setup();
    const created = await createSpot(app);
    setNow(T_1130 + 30_000);
    const res = await call(app, "PUT", `/api/spots/${created.spotId}`, {
      body: eastBody({
        name: "Hijack attempt",
        spotId: "hijacked-id",
        createdAt: "1999-01-01T00:00:00.000Z",
        updatedAt: "1999-01-01T00:00:00.000Z",
      }),
    });
    expectValidationError(res, ["spotId", "createdAt", "updatedAt"]);
    expect(res.json.error.fields.spotId).toMatch(/Unknown field/);
    expect(res.cacheControl).toBe("no-store");

    const fetched = await call(app, "GET", `/api/spots/${created.spotId}`);
    expect(fetched.json.spot).toEqual(created);
    expect(fetched.json.spot.name).toBe("East balcony");
  });

  it("PUT validates the full body: invalid fields -> 400 and no change; missing spot -> 404", async () => {
    const { app } = setup();
    const created = await createSpot(app);
    const invalid = await call(app, "PUT", `/api/spots/${created.spotId}`, {
      body: eastBody({ name: "   ", latitude: "26.9" }),
    });
    expectValidationError(invalid, ["name", "latitude"]);
    expect((await call(app, "GET", `/api/spots/${created.spotId}`)).json.spot).toEqual(created);

    for (const [method, path, options] of [
      ["GET", "/api/spots/does-not-exist", {}],
      ["PUT", "/api/spots/does-not-exist", { body: eastBody() }],
      ["DELETE", "/api/spots/does-not-exist", {}],
      ["GET", "/api/spots/does-not-exist/sun", {}],
      ["GET", "/api/spots/does-not-exist/sun?date=2026-12-20", {}],
    ] as Array<[string, string, CallOptions]>) {
      const res = await call(app, method, path, options);
      expectFrozenError(res, 404, "NOT_FOUND");
      expect(res.json.error.fields).toBeUndefined();
      expect(res.cacheControl).toBe("no-store");
    }
  });

  it("DELETE returns {deleted:true,spotId} then GET and DELETE are consistently 404", async () => {
    const { app } = setup();
    const created = await createSpot(app);
    const deleted = await call(app, "DELETE", `/api/spots/${created.spotId}`);
    expect(deleted.status).toBe(200);
    expect(deleted.contentType).toMatch(/^application\/json/);
    expect(deleted.json).toEqual({ deleted: true, spotId: created.spotId });
    expect(Object.keys(deleted.json).sort()).toEqual(["deleted", "spotId"]);

    const getAfter = await call(app, "GET", `/api/spots/${created.spotId}`);
    expectFrozenError(getAfter, 404, "NOT_FOUND");
    const deleteAgain = await call(app, "DELETE", `/api/spots/${created.spotId}`);
    expectFrozenError(deleteAgain, 404, "NOT_FOUND");

    const list = await call(app, "GET", "/api/spots");
    expect(list.json.spots).toEqual([]);
  });

  it("DELETE missing spot -> 404 and leaves other spots intact", async () => {
    const { app } = setup();
    const created = await createSpot(app);
    const res = await call(app, "DELETE", "/api/spots/no-such-id");
    expectFrozenError(res, 404, "NOT_FOUND");
    expect((await call(app, "GET", `/api/spots/${created.spotId}`)).json.spot).toEqual(created);
  });
});

/* -------------------------------------------------------------------------- */
/* Validation                                                                  */
/* -------------------------------------------------------------------------- */

describe("SpotInput validation (POST /api/spots)", () => {
  it("rejects invalid fields with 400 VALIDATION_ERROR, readable field messages, and no stack traces", async () => {
    const { app, repo } = setup();
    const invalidCases: Array<{ label: string; overrides: Record<string, unknown>; field: string; pattern?: RegExp }> = [
      { label: "missing name", overrides: { name: undefined }, field: "name", pattern: /required/ },
      { label: "empty name", overrides: { name: "" }, field: "name", pattern: /empty/ },
      { label: "whitespace-only name", overrides: { name: "   \t  " }, field: "name", pattern: /empty/ },
      { label: "51-character name", overrides: { name: "a".repeat(51) }, field: "name", pattern: /at most 50/ },
      { label: "giant name", overrides: { name: "b".repeat(2000) }, field: "name" },
      { label: "non-string name", overrides: { name: 42 }, field: "name", pattern: /string/ },
      { label: "null name", overrides: { name: null }, field: "name" },
      { label: "41-character cityLabel", overrides: { cityLabel: "c".repeat(41) }, field: "cityLabel", pattern: /at most 40/ },
      { label: "non-string cityLabel", overrides: { cityLabel: 7 }, field: "cityLabel", pattern: /string/ },
      { label: "null cityLabel", overrides: { cityLabel: null }, field: "cityLabel" },
      { label: "latitude below -90", overrides: { latitude: -90.0001 }, field: "latitude", pattern: /at least -90/ },
      { label: "latitude above 90", overrides: { latitude: 90.0001 }, field: "latitude", pattern: /at most 90/ },
      { label: "latitude as string", overrides: { latitude: "26.9" }, field: "latitude", pattern: /finite number/ },
      { label: "latitude null", overrides: { latitude: null }, field: "latitude" },
      { label: "missing latitude", overrides: { latitude: undefined }, field: "latitude", pattern: /required/ },
      { label: "longitude below -180", overrides: { longitude: -180.0001 }, field: "longitude", pattern: /at least -180/ },
      { label: "longitude above 180", overrides: { longitude: 180.0001 }, field: "longitude", pattern: /at most 180/ },
      { label: "longitude as string", overrides: { longitude: "75.8" }, field: "longitude" },
      { label: "facing as string east", overrides: { facingAzimuthDeg: "east" }, field: "facingAzimuthDeg", pattern: /finite number/ },
      { label: "facing null", overrides: { facingAzimuthDeg: null }, field: "facingAzimuthDeg" },
      { label: "facing above 360", overrides: { facingAzimuthDeg: 360.5 }, field: "facingAzimuthDeg", pattern: /at most 360/ },
      { label: "facing negative", overrides: { facingAzimuthDeg: -0.1 }, field: "facingAzimuthDeg", pattern: /at least 0/ },
      { label: "facing 450", overrides: { facingAzimuthDeg: 450 }, field: "facingAzimuthDeg" },
      { label: "distance 0", overrides: { obstructionDistanceM: 0 }, field: "obstructionDistanceM", pattern: /at least 1/ },
      { label: "distance below 1", overrides: { obstructionDistanceM: 0.999 }, field: "obstructionDistanceM" },
      { label: "distance above 200", overrides: { obstructionDistanceM: 200.5 }, field: "obstructionDistanceM", pattern: /at most 200/ },
      { label: "distance as string", overrides: { obstructionDistanceM: "18" }, field: "obstructionDistanceM" },
      { label: "distance null", overrides: { obstructionDistanceM: null }, field: "obstructionDistanceM" },
      { label: "height below 0", overrides: { obstructionHeightM: -0.1 }, field: "obstructionHeightM", pattern: /at least 0/ },
      { label: "height above 200", overrides: { obstructionHeightM: 200.5 }, field: "obstructionHeightM", pattern: /at most 200/ },
      { label: "height as string", overrides: { obstructionHeightM: "12" }, field: "obstructionHeightM" },
      { label: "height null", overrides: { obstructionHeightM: null }, field: "obstructionHeightM" },
      { label: "invalid IANA timezone", overrides: { timezone: "Asia/Atlantis" }, field: "timezone", pattern: /IANA/ },
      { label: "padded timezone", overrides: { timezone: " Asia/Kolkata " }, field: "timezone", pattern: /IANA/ },
      { label: "empty timezone", overrides: { timezone: "" }, field: "timezone" },
      { label: "overlong timezone", overrides: { timezone: "A".repeat(101) }, field: "timezone", pattern: /at most 100/ },
      { label: "numeric timezone", overrides: { timezone: 330 }, field: "timezone", pattern: /string/ },
      { label: "unknown key spotId", overrides: { spotId: "fake-id" }, field: "spotId", pattern: /Unknown field/ },
      { label: "unknown key createdAt", overrides: { createdAt: "2020-01-01T00:00:00.000Z" }, field: "createdAt", pattern: /Unknown field/ },
      { label: "unknown key updatedAt", overrides: { updatedAt: "2020-01-01T00:00:00.000Z" }, field: "updatedAt", pattern: /Unknown field/ },
      { label: "unknown arbitrary key", overrides: { extra: true }, field: "extra", pattern: /Unknown field/ },
    ];

    for (const testCase of invalidCases) {
      const res = await call(app, "POST", "/api/spots", { body: eastBody(testCase.overrides) });
      expectFrozenError(res, 400, "VALIDATION_ERROR", [testCase.field]);
      const message = res.json.error.fields[testCase.field];
      expect(message, `${testCase.label}: ${JSON.stringify(res.json.error)}`).toBeTypeOf("string");
      if (testCase.pattern) {
        expect(message, `${testCase.label}: message was "${message}"`).toMatch(testCase.pattern);
      }
      expect(res.cacheControl).toBe("no-store");
      expect(Object.keys(res.json.error.fields).every((key) => typeof res.json.error.fields[key] === "string")).toBe(true);
    }

    // None of the rejected bodies may have been persisted.
    expect(await repo.listSpots()).toHaveLength(0);
    const list = await call(app, "GET", "/api/spots");
    expect(list.json.spots).toEqual([]);
  });

  it("reports every invalid field at once (missing required fields)", async () => {
    const { app } = setup();
    const res = await call(app, "POST", "/api/spots", { body: {} });
    expectFrozenError(res, 400, "VALIDATION_ERROR");
    for (const field of [
      "name",
      "latitude",
      "longitude",
      "timezone",
      "facingAzimuthDeg",
      "obstructionDistanceM",
      "obstructionHeightM",
    ]) {
      expect(typeof res.json.error.fields[field], `missing fields.${field}`).toBe("string");
    }
    expect(res.json.error.fields.cityLabel).toBeUndefined();
  });

  it("rejects non-object JSON bodies (null, array, string, number, boolean) as 400", async () => {
    const { app } = setup();
    for (const raw of ["null", "[]", '"just a string"', "42", "true", "[1,2,3]"]) {
      const res = await call(app, "POST", "/api/spots", { rawBody: raw });
      expectFrozenError(res, 400, "VALIDATION_ERROR", ["body"]);
      expect(res.json.error.fields.body).toBeTypeOf("string");
    }
  });

  it("returns 400 VALIDATION_ERROR for malformed JSON bodies, empty bodies and wrong JSON shapes", async () => {
    const { app } = setup();
    for (const rawBody of ['{"name":', '{"name":"x",}', "not json at all", "{", ""]) {
      const res = await call(app, "POST", "/api/spots", { rawBody });
      expectFrozenError(res, 400, "VALIDATION_ERROR");
      expect(res.json.error.fields).toBeUndefined();
      expect(res.json.error.message).toMatch(/valid JSON/i);
      expect(res.cacheControl).toBe("no-store");
    }

    // No body at all.
    const noBody = await call(app, "POST", "/api/spots", {});
    expectFrozenError(noBody, 400, "VALIDATION_ERROR");
    expect(noBody.json.error.message).toMatch(/valid JSON/i);
  });

  it("rejects oversized bodies (over 32 KB) with 400 VALIDATION_ERROR", async () => {
    const { app, repo } = setup();
    const raw = JSON.stringify(eastBody({ name: "a".repeat(40 * 1024) }));
    expect(raw.length).toBeGreaterThan(32 * 1024);
    const res = await call(app, "POST", "/api/spots", { rawBody: raw });
    expectFrozenError(res, 400, "VALIDATION_ERROR");
    expect(res.json.error.message).toMatch(/too large/i);
    expect(res.json.error.fields).toBeUndefined();
    expect(await repo.listSpots()).toHaveLength(0);
  });

  it("PUT malformed JSON returns 400 and leaves the existing spot untouched", async () => {
    const { app } = setup();
    const created = await createSpot(app);
    const res = await call(app, "PUT", `/api/spots/${created.spotId}`, { rawBody: '{"name": "Unfinished' });
    expectFrozenError(res, 400, "VALIDATION_ERROR");
    expect(res.json.error.message).toMatch(/valid JSON/i);
    expect((await call(app, "GET", `/api/spots/${created.spotId}`)).json.spot).toEqual(created);
  });
});

/* -------------------------------------------------------------------------- */
/* 50-spot cap                                                                 */
/* -------------------------------------------------------------------------- */

describe("50-spot cap", () => {
  it("allows the 50th spot, then rejects the 51st with 409 SPOT_LIMIT_REACHED and saves nothing", async () => {
    const { app, repo } = setup({ initial: Array.from({ length: LIMITS.MAX_SPOTS - 1 }, (_, i) => storedSpot(i)) });
    expect(LIMITS.MAX_SPOTS).toBe(50);
    expect((await call(app, "GET", "/api/spots")).json.spots).toHaveLength(49);

    const fiftieth = await call(app, "POST", "/api/spots", { body: eastBody({ name: "Fiftieth" }) });
    expect(fiftieth.status).toBe(201);
    expect(fiftieth.json.spot.name).toBe("Fiftieth");
    expect((await call(app, "GET", "/api/spots")).json.spots).toHaveLength(50);

    const overflow = await call(app, "POST", "/api/spots", { body: eastBody({ name: "Overflow" }) });
    expectFrozenError(overflow, 409, "SPOT_LIMIT_REACHED");
    expect(overflow.contentType).toMatch(/^application\/json/);
    expect(overflow.json.error.message).toContain("50");
    expect(overflow.json.error.fields).toBeUndefined();
    expect(overflow.cacheControl).toBe("no-store");

    const list = await call(app, "GET", "/api/spots");
    expect(list.json.spots).toHaveLength(50);
    expect(list.json.spots.some((spot: Spot) => spot.name === "Overflow")).toBe(false);
    expect(list.json.spots.some((spot: Spot) => spot.spotId === fiftieth.json.spot.spotId)).toBe(true);
    expect(await repo.listSpots()).toHaveLength(50);

    // At the cap: updating and deleting existing spots still works, and deleting one frees a slot.
    const updated = await call(app, "PUT", `/api/spots/${fiftieth.json.spot.spotId}`, {
      body: eastBody({ name: "Fiftieth renamed" }),
    });
    expect(updated.status).toBe(200);
    expect(updated.json.spot.name).toBe("Fiftieth renamed");

    const deleted = await call(app, "DELETE", `/api/spots/${fiftieth.json.spot.spotId}`);
    expect(deleted.status).toBe(200);
    const replacement = await call(app, "POST", "/api/spots", { body: eastBody({ name: "Replacement" }) });
    expect(replacement.status).toBe(201);
    expect((await call(app, "GET", "/api/spots")).json.spots).toHaveLength(50);
  });

  it("returns 409 on the very first create when 50 spots already exist", async () => {
    const { app } = setup({ initial: Array.from({ length: LIMITS.MAX_SPOTS }, (_, i) => storedSpot(i)) });
    const res = await call(app, "POST", "/api/spots", { body: eastBody({ name: "One too many" }) });
    expectFrozenError(res, 409, "SPOT_LIMIT_REACHED");
    const list = await call(app, "GET", "/api/spots");
    expect(list.json.spots).toHaveLength(50);
    expect(list.json.spots.some((spot: Spot) => spot.name === "One too many")).toBe(false);
    // Existing spots still retrievable.
    expect((await call(app, "GET", "/api/spots/seed-000")).status).toBe(200);
  });

  it("caps the GET /api/spots list at 50 even if the repository yields more", async () => {
    const { app } = setup({ initial: Array.from({ length: 55 }, (_, i) => storedSpot(i)) });
    const list = await call(app, "GET", "/api/spots");
    expect(list.status).toBe(200);
    expect(list.json.spots).toHaveLength(50);
    expect(list.json.spots[0].spotId).toBe("seed-000");
    expect(list.json.spots[49].spotId).toBe("seed-049");
  });

  it("keeps at most 50 spots and returns 409 for evicted requests when many creates race at the cap", async () => {
    const { app, repo } = setup({ initial: Array.from({ length: 45 }, (_, i) => storedSpot(i)) });
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        call(app, "POST", "/api/spots", { body: eastBody({ name: `Racer ${i}` }) }),
      ),
    );
    const created = results.filter((res) => res.status === 201);
    const rejected = results.filter((res) => res.status === 409);
    expect(created).toHaveLength(5);
    expect(rejected).toHaveLength(5);
    for (const res of rejected) {
      expectFrozenError(res, 409, "SPOT_LIMIT_REACHED");
    }
    const saved = await repo.listSpots();
    expect(saved).toHaveLength(50);
    const createdIds = new Set(created.map((res) => res.json.spot.spotId as string));
    // Every 201 corresponds to a spot that actually survived the reconciliation.
    for (const id of createdIds) expect(saved.some((spot) => spot.spotId === id)).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Date query + solar route                                                    */
/* -------------------------------------------------------------------------- */

describe("Date query validation for GET /api/spots/:spotId/sun", () => {
  it("rejects impossible, malformed, out-of-range and repeated dates with 400 VALIDATION_ERROR fields.date", async () => {
    const { app } = setup();
    const spot = await createSpot(app);
    const badQueries: Array<{ query: string; pattern: RegExp; label: string }> = [
      { label: "impossible date", query: "?date=2026-02-30", pattern: /real calendar date/ },
      { label: "month 13", query: "?date=2026-13-01", pattern: /real calendar date/ },
      { label: "month 00", query: "?date=2026-00-10", pattern: /real calendar date/ },
      { label: "non-leap 29 Feb", query: "?date=2025-02-29", pattern: /real calendar date/ },
      { label: "day 00", query: "?date=2026-12-00", pattern: /real calendar date/ },
      { label: "unpadded", query: "?date=2026-2-3", pattern: /YYYY-MM-DD/ },
      { label: "reversed", query: "?date=20-12-2026", pattern: /YYYY-MM-DD/ },
      { label: "datetime", query: "?date=2026-12-20T00:00:00Z", pattern: /YYYY-MM-DD/ },
      { label: "leading space", query: "?date=%202026-12-20", pattern: /YYYY-MM-DD/ },
      { label: "before range", query: "?date=2024-12-31", pattern: /between 2025-01-01 and 2028-12-31/ },
      { label: "after range", query: "?date=2029-01-01", pattern: /between 2025-01-01 and 2028-12-31/ },
      { label: "empty value", query: "?date=", pattern: /YYYY-MM-DD/ },
      { label: "bare key", query: "?date", pattern: /YYYY-MM-DD/ },
      { label: "repeated parameter", query: "?date=2026-12-20&date=2026-12-21", pattern: /exactly once/ },
      { label: "repeated with empty", query: "?date=2026-12-20&date=", pattern: /exactly once/ },
    ];
    for (const bad of badQueries) {
      const res = await getSun(app, spot.spotId, bad.query);
      expectValidationError(res, ["date"], bad.pattern);
      expect(res.cacheControl).toBe("no-store");
      // Error body should carry the date message verbatim from fields.date.
      expect(res.json.error.fields.date).toMatch(bad.pattern);
      expect(res.json.error.message).toMatch(/validation failed/i);
    }
  });

  it("accepts the inclusive range boundaries 2025-01-01 and 2028-12-31", async () => {
    const { app } = setup();
    const spot = await createSpot(app);
    for (const date of [LIMITS.MIN_DATE, LIMITS.MAX_DATE]) {
      const res = await getSun(app, spot.spotId, `?date=${date}`);
      expect(res.status, `date ${date}: ${res.text.slice(0, 160)}`).toBe(200);
      expect(res.json.date).toBe(date);
      expect(res.json.current).toBeNull(); // not today in the injected clock
    }
  });
});

const CALCULATION_KEYS = [
  "date",
  "timezone",
  "computedAt",
  "sunrise",
  "sunset",
  "solarNoon",
  "daylightMinutes",
  "obstructionElevationDeg",
  "intervals",
  "totalSunMinutes",
  "longestWindow",
  "advice",
  "skyPath",
  "current",
];

function asCalculation(res: Awaited<ReturnType<typeof call>>): SunCalculation {
  expect(res.status, `expected 200 but got ${res.status}: ${res.text.slice(0, 300)}`).toBe(200);
  expect(res.contentType).toMatch(/^application\/json/);
  expect(res.cacheControl).toBe("no-store");
  return res.json as SunCalculation;
}

describe("GET /api/spots/:spotId/sun", () => {
  it("returns the SunCalculation object directly (not wrapped) with every frozen key", async () => {
    const { app } = setup();
    const spot = await createSpot(app);
    const res = await getSun(app, spot.spotId);
    expect(res.status).toBe(200);
    const calc = asCalculation(res);
    expect(Object.keys(calc).sort()).toEqual([...CALCULATION_KEYS].sort());
    expect(res.json.calculation).toBeUndefined();
    expect(calc.date).toBe("2026-12-20");
    expect(calc.timezone).toBe("Asia/Kolkata");
    expect(calc.computedAt).toBe(new Date(T_1130).toISOString());
    expect(calc.current).not.toBeNull();
    expect(calc.current?.at).toBe(new Date(T_1130).toISOString());
  });

  it("demo readiness: East has a morning window ending by solar noon, West has an afternoon window starting at/after solar noon", async () => {
    const { app } = setup();
    const east = await createSpot(app);
    const west = await createSpot(app, { ...westBody({ name: "West balcony" }) });

    const eastCalc = asCalculation(await getSun(app, east.spotId, "?date=2026-12-20"));
    expect(eastCalc.date).toBe("2026-12-20");
    expect(eastCalc.timezone).toBe("Asia/Kolkata");
    expect(eastCalc.intervals.length).toBeGreaterThan(0);
    expect(eastCalc.totalSunMinutes).toBeGreaterThan(0);
    expect(eastCalc.sunrise).not.toBeNull();
    expect(eastCalc.sunset).not.toBeNull();
    expect(eastCalc.solarNoon).not.toBeNull();
    expect(Number.isNaN(Date.parse(eastCalc.sunrise as string))).toBe(false);
    expect(Number.isNaN(Date.parse(eastCalc.sunset as string))).toBe(false);
    expect(eastCalc.skyPath.length).toBeGreaterThan(0);
    expect(eastCalc.advice.length).toBeGreaterThan(0);
    expect(eastCalc.obstructionElevationDeg).toBeCloseTo(33.69, 1);
    expect(eastCalc.longestWindow).not.toBeNull();

    const eastNoon = Date.parse(eastCalc.solarNoon as string);
    for (const interval of eastCalc.intervals) {
      expect(Date.parse(interval.start)).toBeLessThan(Date.parse(interval.end));
      expect(interval.durationMinutes).toBeGreaterThan(0);
      // The solar module refines interval boundaries and solar noon independently; declination
      // drift puts the morning window's end ~0.46 s after refined solar noon (user tolerance <2 s).
      expect(Date.parse(interval.end)).toBeLessThanOrEqual(eastNoon + 2_000);
    }
    const sumEast = eastCalc.intervals.reduce((sum, iv) => sum + iv.durationMinutes, 0);
    expect(Math.abs(sumEast - eastCalc.totalSunMinutes)).toBeLessThan(0.05);
    const bestEast = eastCalc.intervals.reduce((best, iv) => (iv.durationMinutes > best.durationMinutes ? iv : best));
    expect(eastCalc.longestWindow).toEqual(bestEast);

    const westCalc = asCalculation(await getSun(app, west.spotId, "?date=2026-12-20"));
    expect(westCalc.intervals.length).toBeGreaterThan(0);
    expect(westCalc.totalSunMinutes).toBeGreaterThan(0);
    expect(westCalc.sunrise).not.toBeNull();
    expect(westCalc.sunset).not.toBeNull();
    expect(westCalc.solarNoon).not.toBeNull();
    const westNoon = Date.parse(westCalc.solarNoon as string);
    for (const interval of westCalc.intervals) {
      expect(Date.parse(interval.start)).toBeGreaterThanOrEqual(westNoon);
      expect(Date.parse(interval.start)).toBeLessThan(Date.parse(interval.end));
    }
    // East and West are both deterministic demo-ready windows on the demo date.
    expect(eastCalc.intervals.length).toBe(1);
    expect(westCalc.intervals.length).toBe(1);
    expect(eastCalc.totalSunMinutes).toBeCloseTo(104.5, 1);
    expect(westCalc.totalSunMinutes).toBeCloseTo(104.49, 1);
  });

  it("North-facing spot in Jaipur in December gets zero sun minutes and the no-direct-sun advice", async () => {
    const { app, setNow } = setup();
    const north = await createSpot(app, { name: "North test", facingAzimuthDeg: 0 });
    setNow(Date.parse("2026-12-20T04:30:00.000Z")); // 10:00 IST
    const calc = asCalculation(await getSun(app, north.spotId, "?date=2026-12-20"));
    expect(calc.intervals).toEqual([]);
    expect(calc.totalSunMinutes).toBe(0);
    expect(calc.longestWindow).toBeNull();
    expect(calc.advice.startsWith("No direct sun reaches this spot on")).toBe(true);
    expect(calc.sunrise).not.toBeNull();
    expect(calc.current).not.toBeNull();
    expect(calc.current?.state).toBe("shade");
    expect(calc.current?.message).toBe(calc.advice);
  });

  it("defaults the date per spot timezone: Jaipur is 20 Dec while New York is still 19 Dec at 02:00Z", async () => {
    const { app } = setup({ now: Date.parse("2026-12-20T02:00:00.000Z") });
    const jaipur = await createSpot(app, { name: "Jaipur east" });
    const newYork = await createSpot(app, nyBody());

    const jaipurCalc = asCalculation(await getSun(app, jaipur.spotId));
    expect(jaipurCalc.date).toBe("2026-12-20");
    expect(jaipurCalc.timezone).toBe("Asia/Kolkata");
    expect(jaipurCalc.current).not.toBeNull();

    const nyDefault = asCalculation(await getSun(app, newYork.spotId));
    expect(nyDefault.date).toBe("2026-12-19");
    expect(nyDefault.timezone).toBe("America/New_York");
    expect(nyDefault.current).not.toBeNull(); // 19 Dec is "today" in New York at this instant

    // On the same instant, 20 Dec is already "tomorrow" in New York -> current is null there.
    const nyTomorrow = asCalculation(await getSun(app, newYork.spotId, "?date=2026-12-20"));
    expect(nyTomorrow.date).toBe("2026-12-20");
    expect(nyTomorrow.current).toBeNull();
    expect(nyTomorrow.advice.startsWith("Best window on ")).toBe(true);
  });

  it("maps solar RangeErrors to 400 VALIDATION_ERROR (defensive: corrupt stored timezone)", async () => {
    const { app, repo } = setup();
    await repo.createSpot(storedSpot(1, { spotId: "corrupt-zone", timezone: "Not/A_Real_Zone" }));
    for (const query of ["", "?date=2026-12-20"]) {
      const res = await getSun(app, "corrupt-zone", query);
      expectFrozenError(res, 400, "VALIDATION_ERROR");
      expect(res.json.error.message).toMatch(/timezone|IANA/i);
      expect(res.cacheControl).toBe("no-store");
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Current state & advice branches (injected clock, real solar module)         */
/* -------------------------------------------------------------------------- */

describe("Today status and advice branches via injected clock", () => {
  const IST = (hhmm: string) => Date.parse(`2026-12-20T${hhmm}:00+05:30`);

  it("11:30 IST: sun is on the East balcony; advice says until 12:24 PM; next transition is shade", async () => {
    const { app } = setup();
    const spot = await createSpot(app);
    const calc = asCalculation(await getSun(app, spot.spotId, "?date=2026-12-20"));
    expect(calc.current).not.toBeNull();
    const current = calc.current!;
    expect(current.state).toBe("sun");
    expect(current.at).toBe(new Date(T_1130).toISOString());
    expect(current.altitudeDeg).toBeGreaterThan(0);
    expect(Number.isFinite(current.azimuthDeg)).toBe(true);
    expect(current.nextTransitionAt).not.toBeNull();
    expect(Date.parse(current.nextTransitionAt as string)).toBeGreaterThan(T_1130);
    expect(current.nextTransitionTo).toBe("shade");
    expect(current.message).toBe(calc.advice);
    expect(calc.advice).toMatch(/^Sun is on this spot until 12:24 PM\. Good time to put clothes out\.$/);
    expect(calc.advice).not.toMatch(/Only \d+ min left/);
  });

  it("12:20 IST: sunny advice warns how many minutes are left (Only 5 min left)", async () => {
    const { app, setNow } = setup();
    const spot = await createSpot(app);
    const now = Date.parse("2026-12-20T12:20:00+05:30");
    setNow(now);
    const calc = asCalculation(await getSun(app, spot.spotId, "?date=2026-12-20"));
    expect(calc.current?.state).toBe("sun");
    expect(calc.advice).toBe("Sun is on this spot until 12:24 PM. Good time to put clothes out. Only 5 min left.");
    expect(calc.current?.message).toBe(calc.advice);
    expect(calc.current?.at).toBe(new Date(now).toISOString());
  });

  it("09:00 IST: shade now, with a later window (Sun returns at 10:39 AM); next transition is sun", async () => {
    const { app, setNow } = setup({ now: IST("09:00") });
    const spot = await createSpot(app);
    const calc = asCalculation(await getSun(app, spot.spotId, "?date=2026-12-20"));
    const current = calc.current!;
    expect(current.state).toBe("shade");
    expect(current.nextTransitionTo).toBe("sun");
    expect(current.nextTransitionAt).not.toBeNull();
    expect(Date.parse(current.nextTransitionAt as string)).toBeGreaterThan(IST("09:00"));
    expect(calc.advice.startsWith("Shade now. Sun returns at ")).toBe(true);
    expect(calc.advice).toContain("and stays for 1 h 45 min.");
    expect(current.message).toBe(calc.advice);
  });

  it("13:00 IST: shade now with no later window; next transition is down", async () => {
    const { app, setNow } = setup({ now: IST("13:00") });
    const spot = await createSpot(app);
    const calc = asCalculation(await getSun(app, spot.spotId, "?date=2026-12-20"));
    const current = calc.current!;
    expect(current.state).toBe("shade");
    expect(current.nextTransitionTo).toBe("down");
    expect(calc.advice.startsWith("The sun is blocked for the rest of today. Best window was ")).toBe(true);
    expect(calc.advice).toContain("10:39 AM");
    expect(current.message).toBe(calc.advice);
  });

  it("18:30 IST: sun is down after sunset; no further transition today", async () => {
    const { app, setNow } = setup({ now: IST("18:30") });
    const spot = await createSpot(app);
    const calc = asCalculation(await getSun(app, spot.spotId, "?date=2026-12-20"));
    const current = calc.current!;
    expect(current.state).toBe("down");
    expect(current.nextTransitionAt).toBeNull();
    expect(current.nextTransitionTo).toBeNull();
    expect(calc.advice.startsWith("Sun is down. Today")).toBe(true);
    expect(calc.advice).toContain("best window was");
    expect(current.message).toBe(calc.advice);
  });

  it("05:00 IST: sun is down before sunrise, with a first window still to come today", async () => {
    const { app, setNow } = setup({ now: IST("05:00") });
    const spot = await createSpot(app);
    setNow(IST("05:00"));
    const calc = asCalculation(await getSun(app, spot.spotId, "?date=2026-12-20"));
    expect(calc.date).toBe("2026-12-20");
    const current = calc.current!;
    expect(current.state).toBe("down");
    // The next state change is night -> shade at sunrise; direct sun only arrives at 10:39 AM.
    expect(current.nextTransitionTo).toBe("shade");
    expect(current.nextTransitionAt).not.toBeNull();
    expect(Date.parse(current.nextTransitionAt as string)).toBeGreaterThan(IST("05:00"));
    expect(calc.advice).toMatch(/^Sun is down\. First sun window: 10:39 AM/);
    expect(current.message).toBe(calc.advice);
  });

  it("future date: current is null and the advice names the best window without today wording", async () => {
    const { app } = setup();
    const spot = await createSpot(app);
    const calc = asCalculation(await getSun(app, spot.spotId, "?date=2026-12-21"));
    expect(calc.date).toBe("2026-12-21");
    expect(calc.current).toBeNull();
    expect(calc.advice).toMatch(/^Best window on /);
    expect(calc.advice).toMatch(/\d{1,2}:\d{2} [AP]M/);
    expect(calc.advice).not.toMatch(/today/i);
  });

  it("past date: current is null and the advice names the best window", async () => {
    const { app } = setup();
    const spot = await createSpot(app);
    const calc = asCalculation(await getSun(app, spot.spotId, "?date=2026-12-19"));
    expect(calc.date).toBe("2026-12-19");
    expect(calc.current).toBeNull();
    expect(calc.advice).toMatch(/^Best window on /);
  });
});

/* -------------------------------------------------------------------------- */
/* Preview                                                                     */
/* -------------------------------------------------------------------------- */

function previewBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const { name: _baseName, ...base } = eastBody({ date: "2026-12-20" });
  return { ...base, ...overrides };
}

describe("POST /api/sun/preview", () => {
  it("returns {calculation} identical to the saved spot's GET calculation and saves nothing", async () => {
    const { app, repo } = setup();
    const spot = await createSpot(app);
    const savedCalc = asCalculation(await getSun(app, spot.spotId, "?date=2026-12-20"));

    const body = previewBody();
    expect("name" in body).toBe(false);
    const res = await call(app, "POST", "/api/sun/preview", { body });
    expect(res.status).toBe(200);
    expect(res.contentType).toMatch(/^application\/json/);
    expect(res.cacheControl).toBe("no-store");
    expect(Object.keys(res.json)).toEqual(["calculation"]);
    expect(res.json.calculation).toEqual(savedCalc);
    expect(res.json.calculation.date).toBe("2026-12-20");
    expect(res.json.calculation.intervals.length).toBeGreaterThan(0);
    expect(res.json.calculation.totalSunMinutes).toBeGreaterThan(0);
    expect(res.json.calculation.current).not.toBeNull();

    expect(await repo.listSpots()).toHaveLength(1);
    expect((await call(app, "GET", "/api/spots")).json.spots).toHaveLength(1);
  });

  it("accepts optional cityLabel (trimmed, blank -> undefined) and ignores it for the calculation", async () => {
    const { app } = setup();
    const plain = await call(app, "POST", "/api/sun/preview", { body: previewBody() });
    expect(plain.status).toBe(200);

    for (const cityLabel of ["Jaipur", "  Jaipur  ", "Somewhere else entirely", "", "   "]) {
      const res = await call(app, "POST", "/api/sun/preview", { body: previewBody({ cityLabel }) });
      expect(res.status, `cityLabel ${JSON.stringify(cityLabel)}: ${res.text.slice(0, 200)}`).toBe(200);
      expect(res.json.calculation).toEqual(plain.json.calculation);
    }
  });

  it("normalizes facing 360 to 0 and returns the same calculation as an explicit 0 (north)", async () => {
    const { app } = setup();
    const at360 = await call(app, "POST", "/api/sun/preview", {
      body: previewBody({ facingAzimuthDeg: 360 }),
    });
    expect(at360.status).toBe(200);
    // facing 360 normalizes to 0 (north). Compare with an explicit north-facing preview.
    const north = await call(app, "POST", "/api/sun/preview", {
      body: previewBody({ facingAzimuthDeg: 0 }),
    });
    expect(north.status).toBe(200);
    expect(at360.json.calculation).toEqual(north.json.calculation);
    // Sanity: north in December gets no sun, which proves 360 really became 0 and not 360-equivalent-south.
    expect(at360.json.calculation.totalSunMinutes).toBe(0);
    expect(at360.json.calculation.intervals).toEqual([]);
  });

  it("defaults date to today in the supplied timezone (Jaipur 20 Dec, New York 19 Dec at 02:00Z) and includes current", async () => {
    const now = Date.parse("2026-12-20T02:00:59.000Z"); // 21:00 on 19 Dec in New York
    const { app, repo } = setup({ now });

    const jaipur = await call(app, "POST", "/api/sun/preview", {
      body: previewBody({ date: undefined }),
    });
    expect(jaipur.status, jaipur.text.slice(0, 300)).toBe(200);
    expect(jaipur.status).toBe(200);
    expect(jaipur.json.calculation.date).toBe("2026-12-20");
    expect(jaipur.json.calculation.timezone).toBe("Asia/Kolkata");
    expect(jaipur.json.calculation.current).not.toBeNull();
    expect(jaipur.json.calculation.computedAt).toBe(new Date(now).toISOString());

    const { name: _nyName, ...nyPreview } = nyBody();
    const ny = await call(app, "POST", "/api/sun/preview", { body: nyPreview });
    expect(ny.status).toBe(200);
    expect(ny.json.calculation.date).toBe("2026-12-19");
    expect(ny.json.calculation.timezone).toBe("America/New_York");
    expect(ny.json.calculation.current).not.toBeNull();

    // The same instant on 20 Dec New York is "tomorrow" there: previewing that date has current === null.
    const { name: _nyExplicitName, ...nyExplicitBody } = nyBody({ date: "2026-12-20" });
    const nyExplicit = await call(app, "POST", "/api/sun/preview", { body: nyExplicitBody });
    expect(nyExplicit.status).toBe(200);
    expect(nyExplicit.json.calculation.current).toBeNull();

    expect(await repo.listSpots()).toHaveLength(0);
  });

  it("rejects invalid preview fields with 400 VALIDATION_ERROR field maps", async () => {
    const { app } = setup();
    const cases: Array<{ label: string; overrides: Record<string, unknown>; field: string }> = [
      { label: "facing as string", overrides: { facingAzimuthDeg: "east" }, field: "facingAzimuthDeg" },
      { label: "facing above 360", overrides: { facingAzimuthDeg: 361 }, field: "facingAzimuthDeg" },
      { label: "latitude as string", overrides: { latitude: "26.9" }, field: "latitude" },
      { label: "latitude out of range", overrides: { latitude: -90.5 }, field: "latitude" },
      { label: "missing latitude", overrides: { latitude: undefined }, field: "latitude" },
      { label: "missing longitude", overrides: { longitude: undefined }, field: "longitude" },
      { label: "missing timezone", overrides: { timezone: undefined }, field: "timezone" },
      { label: "missing facing", overrides: { facingAzimuthDeg: undefined }, field: "facingAzimuthDeg" },
      { label: "missing distance", overrides: { obstructionDistanceM: undefined }, field: "obstructionDistanceM" },
      { label: "missing height", overrides: { obstructionHeightM: undefined }, field: "obstructionHeightM" },
      { label: "timezone invalid", overrides: { timezone: "Not/AZone" }, field: "timezone" },
      { label: "timezone padded", overrides: { timezone: " Asia/Kolkata" }, field: "timezone" },
      { label: "distance 0", overrides: { obstructionDistanceM: 0 }, field: "obstructionDistanceM" },
      { label: "distance string", overrides: { obstructionDistanceM: "18" }, field: "obstructionDistanceM" },
      { label: "height negative", overrides: { obstructionHeightM: -1 }, field: "obstructionHeightM" },
      { label: "height null", overrides: { obstructionHeightM: null }, field: "obstructionHeightM" },
      { label: "impossible date", overrides: { date: "2026-02-30" }, field: "date" },
      { label: "out-of-range date (early)", overrides: { date: "2024-12-31" }, field: "date" },
      { label: "out-of-range date (late)", overrides: { date: "2029-01-01" }, field: "date" },
      { label: "malformed date", overrides: { date: "2026-2-3" }, field: "date" },
      { label: "non-string date", overrides: { date: 20261220 }, field: "date" },
      { label: "null date", overrides: { date: null }, field: "date" },
      { label: "unknown key name", overrides: { name: "Not allowed" }, field: "name" },
      { label: "unknown key spotId", overrides: { spotId: "nope" }, field: "spotId" },
      { label: "unknown key createdAt", overrides: { createdAt: "2026-01-01T00:00:00.000Z" }, field: "createdAt" },
      { label: "unknown key extra", overrides: { extra: 1 }, field: "extra" },
      { label: "overlong cityLabel", overrides: { cityLabel: "c".repeat(41) }, field: "cityLabel" },
      { label: "non-string cityLabel", overrides: { cityLabel: 5 }, field: "cityLabel" },
      { label: "null cityLabel", overrides: { cityLabel: null }, field: "cityLabel" },
    ];
    for (const testCase of cases) {
      const res = await call(app, "POST", "/api/sun/preview", {
        body: previewBody(testCase.overrides),
      });
      expectFrozenError(res, 400, "VALIDATION_ERROR", [testCase.field]);
      expect(res.json.error.fields[testCase.field], `${testCase.label}: ${JSON.stringify(res.json)}`).toBeTypeOf("string");
    }
  });

  it("returns 400 VALIDATION_ERROR for malformed JSON, non-object bodies and oversized preview bodies", async () => {
    const { app } = setup();
    for (const rawBody of ['{"latitude":', "", "[]", "null"]) {
      const res = await call(app, "POST", "/api/sun/preview", { rawBody });
      expectFrozenError(res, 400, "VALIDATION_ERROR");
      expect(res.json.error.message.length).toBeGreaterThan(0);
    }
    const oversized = JSON.stringify(previewBody({ cityLabel: "x".repeat(40 * 1024) }));
    const res = await call(app, "POST", "/api/sun/preview", { rawBody: oversized });
    expectFrozenError(res, 400, "VALIDATION_ERROR");
    expect(res.json.error.message).toMatch(/too large/i);
  });
});

/* -------------------------------------------------------------------------- */
/* Logging and error handling                                                  */
/* -------------------------------------------------------------------------- */

describe("Request logging and error handling", () => {
  it("returns 404 for implausibly long spotIds on every id route and caps the logged path", async () => {
    const { app, logs } = setup();
    const longId = "x".repeat(3000);
    const sun = await call(app, "GET", `/api/spots/${longId}/sun?date=2026-12-20`);
    const get = await call(app, "GET", `/api/spots/${longId}`);
    const put = await call(app, "PUT", `/api/spots/${longId}`, { body: eastBody() });
    const del = await call(app, "DELETE", `/api/spots/${longId}`);
    for (const res of [sun, get, put, del]) {
      expectFrozenError(res, 404, "NOT_FOUND");
    }
    const requestLogs = logs.filter((entry) => entry.line === "request");
    expect(requestLogs.length).toBeGreaterThanOrEqual(4);
    for (const entry of requestLogs) {
      const loggedPath = String(entry.meta?.path ?? "");
      expect(loggedPath.length).toBeLessThanOrEqual(201);
      expect(loggedPath.endsWith("\u2026")).toBe(true);
    }
    expect(logs.some((entry) => entry.line === "error")).toBe(false);
  });

  it("logs only method/path/status/duration for each request and never bodies or names", async () => {
    const { app, logs } = setup();
    const secretName = "Hidden Secret Balcony Name";
    expect((await call(app, "GET", "/api/health")).status).toBe(200);
    expect((await call(app, "POST", "/api/spots", { body: eastBody({ name: secretName }) })).status).toBe(201);
    expect((await call(app, "POST", "/api/spots", { rawBody: '{"secret":"do not log me"' })).status).toBe(400);
    expect((await call(app, "GET", "/api/nope")).status).toBe(404);
    expect((await call(app, "GET", "/not-api")).status).toBe(200);

    const requestLogs = logs.filter((entry) => entry.line === "request");
    expect(requestLogs).toHaveLength(5);
    for (const entry of requestLogs) {
      expect(Object.keys(entry.meta ?? {}).sort()).toEqual(["durationMs", "method", "path", "status"]);
      expect(typeof entry.meta?.durationMs).toBe("number");
      expect(Number.isFinite(entry.meta?.durationMs as number)).toBe(true);
      expect(entry.meta?.durationMs as number).toBeGreaterThanOrEqual(0);
    }
    expect(requestLogs.map((entry) => [entry.meta?.method, entry.meta?.path, entry.meta?.status])).toEqual([
      ["GET", "/api/health", 200],
      ["POST", "/api/spots", 201],
      ["POST", "/api/spots", 400],
      ["GET", "/api/nope", 404],
      ["GET", "/not-api", 200],
    ]);
    const flattened = JSON.stringify(logs);
    expect(flattened).not.toContain(secretName);
    expect(flattened).not.toContain("do not log me");
    expect(logs.some((entry) => entry.line === "error")).toBe(false);
  });

  it("returns 500 INTERNAL_ERROR JSON for unexpected repository failures, logs details server-side, and leaks nothing", async () => {
    const repo = new InMemorySpotRepository();
    vi.spyOn(repo, "listSpots").mockRejectedValue(new Error("kaboom-secret database details"));
    const logs: LogEntry[] = [];
    const app = createApp({
      repo,
      now: () => T_1130,
      getHtml: () => HTML,
      log: (line, meta) => {
        logs.push({ line, meta });
      },
    });
    const res = await call(app, "GET", "/api/spots");
    expect(res.status).toBe(500);
    expect(res.contentType).toMatch(/^application\/json/);
    expect(res.json).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Something went wrong on the server. Please try again." },
    });
    expect(res.cacheControl).toBe("no-store");
    expect(res.text).not.toContain("kaboom-secret");
    expect(res.text).not.toMatch(/database details/);
    expect(res.text).not.toMatch(/\bat\s+\w+\s+\(/);

    const errorLog = logs.find((entry) => entry.line === "error");
    expect(errorLog).toBeDefined();
    expect(errorLog?.meta).toMatchObject({
      method: "GET",
      path: "/api/spots",
      errorName: "Error",
      errorMessage: "kaboom-secret database details",
    });
    const requestLog = logs.find((entry) => entry.line === "request");
    expect(requestLog?.meta).toMatchObject({ method: "GET", path: "/api/spots", status: 500 });
    expect(Object.keys(requestLog?.meta ?? {}).sort()).toEqual(["durationMs", "method", "path", "status"]);
  });

  it("returns a plain 500 without stack details when SPA HTML rendering throws", async () => {
    const logs: LogEntry[] = [];
    const app = createApp({
      repo: new InMemorySpotRepository(),
      now: () => T_1130,
      getHtml: () => {
        throw new Error("html-secret-detail");
      },
      log: (line, meta) => {
        logs.push({ line, meta });
      },
    });
    const res = await call(app, "GET", "/some/spa/path");
    expect(res.status).toBe(500);
    expect(res.contentType).toMatch(/^text\/plain/);
    expect(res.text).toBe("Internal Server Error");
    expect(res.text).not.toContain("html-secret-detail");
    expect(res.cacheControl).toBe("no-store");
    expect(res.response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(logs.find((entry) => entry.line === "error")?.meta).toMatchObject({
      method: "GET",
      path: "/some/spa/path",
      errorName: "Error",
      errorMessage: "html-secret-detail",
    });
  });

  it("maps unexpected failures from the solar route to 500 INTERNAL_ERROR JSON without leaking details", async () => {
    const repo = new InMemorySpotRepository();
    vi.spyOn(repo, "getSpot").mockRejectedValue(new Error("dynamo-secret-credentials"));
    const app = createApp({ repo, now: () => T_1130, getHtml: () => HTML });
    const res = await call(app, "GET", "/api/spots/whatever/sun");
    expect(res.status).toBe(500);
    expect(res.json.error.code).toBe("INTERNAL_ERROR");
    expect(res.text).not.toContain("dynamo-secret-credentials");
    expect(res.cacheControl).toBe("no-store");
  });
});

/* -------------------------------------------------------------------------- */
/* InMemorySpotRepository                                                      */
/* -------------------------------------------------------------------------- */

describe("InMemorySpotRepository", () => {
  it("sorts by createdAt ascending with spotId tie-break and caps lists at LIMITS.MAX_SPOTS", async () => {
    const unsorted = Array.from({ length: 55 }, (_, i) => storedSpot(54 - i));
    const repo = new InMemorySpotRepository(unsorted);
    const listed = await repo.listSpots();
    expect(listed).toHaveLength(LIMITS.MAX_SPOTS);
    expect(listed.map((spot) => spot.createdAt)).toEqual([...listed.map((spot) => spot.createdAt)].sort());
    expect(listed[0].spotId).toBe("seed-000");
    expect(listed[49].spotId).toBe("seed-049");

    const ties = new InMemorySpotRepository([
      storedSpot(1, { spotId: "tie-b", createdAt: "2026-05-05T00:00:00.000Z", updatedAt: "2026-05-05T00:00:00.000Z" }),
      storedSpot(1, { spotId: "tie-c", createdAt: "2026-05-05T00:00:00.000Z", updatedAt: "2026-05-05T00:00:00.000Z" }),
      storedSpot(1, { spotId: "tie-a", createdAt: "2026-05-05T00:00:00.000Z", updatedAt: "2026-05-05T00:00:00.000Z" }),
    ]);
    expect((await ties.listSpots()).map((spot) => spot.spotId)).toEqual(["tie-a", "tie-b", "tie-c"]);
  });

  it("supports get/create/update/delete and returns defensive copies", async () => {
    const repo = new InMemorySpotRepository();
    expect(await repo.listSpots()).toEqual([]);
    expect(await repo.getSpot("missing")).toBeNull();
    expect(await repo.deleteSpot("missing")).toBe(false);

    const spot = storedSpot(1);
    const created = await repo.createSpot(spot);
    expect(created).toEqual(spot);
    expect(created).not.toBe(spot);

    created.name = "mutated return value";
    expect((await repo.getSpot(spot.spotId))?.name).toBe("Seed spot 1");

    const fetched = await repo.getSpot(spot.spotId);
    expect(fetched).not.toBeNull();
    fetched!.name = "mutated fetched value";
    expect((await repo.getSpot(spot.spotId))?.name).toBe("Seed spot 1");

    const updated = await repo.updateSpot({ ...spot, name: "Updated name", updatedAt: new Date().toISOString() });
    expect(updated.name).toBe("Updated name");
    expect((await repo.getSpot(spot.spotId))?.name).toBe("Updated name");
    expect((await repo.listSpots())[0].name).toBe("Updated name");

    expect(await repo.deleteSpot(spot.spotId)).toBe(true);
    expect(await repo.getSpot(spot.spotId)).toBeNull();
    expect(await repo.deleteSpot(spot.spotId)).toBe(false);
    expect(await repo.listSpots()).toEqual([]);
  });

  it("omits cityLabel when undefined instead of storing an explicit undefined key", async () => {
    const repo = new InMemorySpotRepository();
    const { cityLabel: _omit, ...withoutLabel } = storedSpot(1);
    const created = await repo.createSpot(withoutLabel as Spot);
    expect("cityLabel" in created).toBe(false);
    const fetched = await repo.getSpot(created.spotId);
    expect(fetched).not.toBeNull();
    expect("cityLabel" in (fetched as Spot)).toBe(false);
    expect(JSON.stringify(fetched)).not.toContain("cityLabel");
  });

  it("enforceSpotCap keeps the first n spots in list order and removes the excess", async () => {
    const repo = new InMemorySpotRepository(Array.from({ length: 8 }, (_, i) => storedSpot(7 - i)));
    const kept = await repo.enforceSpotCap(5);
    expect(kept).toEqual(["seed-000", "seed-001", "seed-002", "seed-003", "seed-004"]);
    expect((await repo.listSpots()).map((spot) => spot.spotId)).toEqual(kept);
    expect(await repo.getSpot("seed-007")).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* DynamoDBSpotRepository (fake DocumentClient, no network)                    */
/* -------------------------------------------------------------------------- */

describe("DynamoDBSpotRepository", () => {
  it("requires a table name (explicit or TABLE_NAME env)", () => {
    expect(() => new DynamoDBSpotRepository({ tableName: "" })).toThrow(/TABLE_NAME/);
  });

  it("listSpots scans every page with ConsistentRead, then sorts ascending and caps at 50", async () => {
    const all = Array.from({ length: 55 }, (_, i) => storedSpot(54 - i));
    const pageOne = all.slice(25); // 30 items
    const pageTwo = all.slice(0, 25); // 25 items
    const scans: Array<Record<string, unknown>> = [];
    const fake = fakeDynamo((command) => {
      if (command instanceof ScanCommand) {
        scans.push(command.input as Record<string, unknown>);
        return scans.length === 1
          ? { Items: pageOne, LastEvaluatedKey: { spotId: "seed-025" }, Count: pageOne.length }
          : { Items: pageTwo, Count: pageTwo.length };
      }
      throw new Error(`Unexpected command in listSpots test: ${String(command)}`);
    });
    const repo = new DynamoDBSpotRepository({ tableName: "DhoopSpots", client: fake.client });
    const listed = await repo.listSpots();

    expect(scans).toHaveLength(2);
    expect(scans[0]).toMatchObject({ TableName: "DhoopSpots", ConsistentRead: true });
    expect("ExclusiveStartKey" in scans[0]).toBe(false);
    expect(scans[1]).toMatchObject({
      TableName: "DhoopSpots",
      ConsistentRead: true,
      ExclusiveStartKey: { spotId: "seed-025" },
    });
    expect(listed).toHaveLength(50);
    expect(listed[0]).toEqual(storedSpot(0));
    expect(listed[49]).toEqual(storedSpot(49));
    expect(listed.map((spot) => spot.createdAt)).toEqual([...listed.map((spot) => spot.createdAt)].sort());
    expect(typeof listed[0].latitude).toBe("number");
    expect(typeof listed[0].facingAzimuthDeg).toBe("number");
  });

  it("enforceSpotCap keeps the first 50 in list order and deletes only the excess items", async () => {
    const all = Array.from({ length: 55 }, (_, i) => storedSpot(54 - i));
    const fake = fakeDynamo((command) => {
      if (command instanceof ScanCommand) return { Items: all, Count: all.length };
      if (command instanceof DeleteCommand) return {};
      throw new Error(`Unexpected command in enforceSpotCap test: ${String(command)}`);
    });
    const repo = new DynamoDBSpotRepository({ tableName: "DhoopSpots", client: fake.client });
    const kept = await repo.enforceSpotCap(50);
    expect(kept).toHaveLength(50);
    expect(kept[0]).toBe("seed-000");
    expect(kept[49]).toBe("seed-049");
    const deletes = fake.sent.filter((command): command is DeleteCommand => command instanceof DeleteCommand);
    expect(deletes).toHaveLength(5);
    expect(deletes.map((command) => command.input.Key?.spotId).sort()).toEqual([
      "seed-050",
      "seed-051",
      "seed-052",
      "seed-053",
      "seed-054",
    ]);
    expect(deletes.every((command) => command.input.TableName === "DhoopSpots")).toBe(true);
  });

  it("getSpot uses a strongly consistent GetItem and returns null when the item is absent", async () => {
    let reply: unknown = { Item: storedSpot(3) };
    const fake = fakeDynamo(() => reply);
    const repo = new DynamoDBSpotRepository({ tableName: "DhoopSpots", client: fake.client });

    const found = await repo.getSpot("seed-003");
    expect(found).toEqual(storedSpot(3));
    const getCommand = fake.sent[0];
    expect(getCommand).toBeInstanceOf(GetCommand);
    expect((getCommand as GetCommand).input).toEqual({
      TableName: "DhoopSpots",
      Key: { spotId: "seed-003" },
      ConsistentRead: true,
    });

    reply = {};
    expect(await repo.getSpot("missing")).toBeNull();
  });

  it("createSpot and updateSpot PutItem the exact Spot (numbers stay JS numbers for DocumentClient marshalling; no undefined cityLabel)", async () => {
    const fake = fakeDynamo(() => ({}));
    const repo = new DynamoDBSpotRepository({ tableName: "DhoopSpots", client: fake.client });

    const spot = storedSpot(4);
    const created = await repo.createSpot(spot);
    expect(created).toEqual(spot);
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0]).toBeInstanceOf(PutCommand);
    const createInput = (fake.sent[0] as PutCommand).input;
    expect(createInput.TableName).toBe("DhoopSpots");
    expect(createInput.Item).toEqual(spot);
    expect(typeof createInput.Item?.latitude).toBe("number");
    expect(typeof createInput.Item?.facingAzimuthDeg).toBe("number");
    expect(createInput.Item?.spotId).toBe("seed-004");
    expect(Object.keys(createInput.Item ?? {}).sort()).toEqual(
      [
        "spotId",
        "name",
        "cityLabel",
        "latitude",
        "longitude",
        "timezone",
        "facingAzimuthDeg",
        "obstructionDistanceM",
        "obstructionHeightM",
        "createdAt",
        "updatedAt",
      ].sort(),
    );

    const { cityLabel: _omit, ...withoutLabel } = storedSpot(5);
    await repo.createSpot(withoutLabel as Spot);
    const noLabelInput = (fake.sent[1] as PutCommand).input;
    expect("cityLabel" in (noLabelInput.Item ?? {})).toBe(false);
    expect(JSON.stringify(noLabelInput.Item)).not.toContain("undefined");

    const updated = { ...spot, name: "Updated via PutItem", facingAzimuthDeg: 270, updatedAt: new Date(Date.parse(spot.updatedAt) + 60_000).toISOString() };
    const returned = await repo.updateSpot(updated);
    expect(returned).toEqual(updated);
    expect(fake.sent).toHaveLength(3);
    expect(fake.sent[2]).toBeInstanceOf(PutCommand);
    const updateInput = (fake.sent[2] as PutCommand).input;
    expect(updateInput.TableName).toBe("DhoopSpots");
    expect(updateInput.Item).toEqual(updated);
    expect(updateInput.Item?.createdAt).toBe(spot.createdAt);
    expect(updateInput.Item?.spotId).toBe(spot.spotId);
  });

  it("deleteSpot sends DeleteItem with ALL_OLD and reports whether something was removed", async () => {
    const replies: unknown[] = [{ Attributes: storedSpot(6) }, {}];
    const fake = fakeDynamo(() => replies.shift() ?? {});
    const repo = new DynamoDBSpotRepository({ tableName: "DhoopSpots", client: fake.client });

    expect(await repo.deleteSpot("seed-006")).toBe(true);
    expect(await repo.deleteSpot("already-gone")).toBe(false);
    expect(fake.sent).toHaveLength(2);
    for (const command of fake.sent) {
      expect(command).toBeInstanceOf(DeleteCommand);
      expect((command as DeleteCommand).input).toEqual({
        TableName: "DhoopSpots",
        Key: { spotId: (command as DeleteCommand).input.Key?.spotId },
        ReturnValues: "ALL_OLD",
      });
    }
    expect((fake.sent[0] as DeleteCommand).input.Key).toEqual({ spotId: "seed-006" });
    expect((fake.sent[1] as DeleteCommand).input.Key).toEqual({ spotId: "already-gone" });
  });

  it("falls back to process.env.TABLE_NAME when no tableName option is passed", async () => {
    const previous = process.env.TABLE_NAME;
    process.env.TABLE_NAME = "EnvDhoopSpots";
    try {
      const fake = fakeDynamo(() => ({ Item: storedSpot(7) }));
      const repo = new DynamoDBSpotRepository({ client: fake.client });
      expect(await repo.getSpot("seed-007")).toEqual(storedSpot(7));
      expect((fake.sent[0] as GetCommand).input.TableName).toBe("EnvDhoopSpots");
    } finally {
      if (previous === undefined) delete process.env.TABLE_NAME;
      else process.env.TABLE_NAME = previous;
    }
  });
});
