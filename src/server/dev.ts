/**
 * Local API server for Dhoop (`pnpm dev` / `pnpm dev:api`).
 *
 * Listens on 127.0.0.1:8787 (override with PORT or DHOOP_API_PORT; Vite on
 * :5173 proxies /api here) and serves the API only — Vite serves the UI.
 *
 * Storage:
 *  - default: in-memory repository, so local dev works with no AWS setup;
 *  - USE_DYNAMODB=1 (or true): real DynamoDB table TABLE_NAME (default DhoopSpots).
 *
 * Optional: DEV_SEED=1 creates the two demo spots (by name) when missing.
 */
import { serve } from "@hono/node-server";
import { DEMO_SPOTS, LIMITS } from "../shared/constants";
import type { Spot } from "../shared/types";
import { createApp } from "./app";
import { DynamoDBSpotRepository, InMemorySpotRepository, type SpotRepository } from "./repository";

const HOST = "127.0.0.1";
const DEFAULT_PORT = 8787;
const DEFAULT_TABLE = "DhoopSpots";

const rawPort = process.env.PORT ?? process.env.DHOOP_API_PORT ?? String(DEFAULT_PORT);
const port = Number(rawPort);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(JSON.stringify({ event: "invalid_port", value: rawPort }));
  process.exit(1);
}

function devLog(line: string, meta?: Record<string, unknown>): void {
  const entry = { time: new Date().toISOString(), level: line === "error" ? "error" : "info", event: line, ...meta };
  if (line === "error") {
    console.error(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}

const useDynamoDb = process.env.USE_DYNAMODB === "1" || process.env.USE_DYNAMODB === "true";
const tableName = process.env.TABLE_NAME ?? DEFAULT_TABLE;

let repo: SpotRepository;
let repositoryKind: "memory" | "dynamodb";
if (useDynamoDb) {
  repo = new DynamoDBSpotRepository({ tableName });
  repositoryKind = "dynamodb";
} else {
  repo = new InMemorySpotRepository();
  repositoryKind = "memory";
}

/** Create demo spots (matching DEMO_SPOTS names) that do not already exist. Idempotent by name. */
async function seedDemoSpots(): Promise<{ created: string[]; skipped: string[] }> {
  const existingNames = new Set((await repo.listSpots()).map((spot) => spot.name));
  const created: string[] = [];
  const skipped: string[] = [];
  const base = Date.now();
  let offset = 0;
  for (const demo of DEMO_SPOTS) {
    if (existingNames.has(demo.name)) {
      skipped.push(demo.name);
      continue;
    }
    const timestamp = new Date(base + offset).toISOString();
    offset += 1;
    const spot: Spot = {
      spotId: crypto.randomUUID(),
      name: demo.name,
      ...(demo.cityLabel !== undefined ? { cityLabel: demo.cityLabel } : {}),
      latitude: demo.latitude,
      longitude: demo.longitude,
      timezone: demo.timezone,
      facingAzimuthDeg: demo.facingAzimuthDeg,
      obstructionDistanceM: demo.obstructionDistanceM,
      obstructionHeightM: demo.obstructionHeightM,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await repo.createSpot(spot);
    created.push(demo.name);
  }
  return { created, skipped };
}

const DEV_HTML = [
  "<!doctype html>",
  '<html lang="en">',
  "<head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Dhoop API (local dev)</title></head>",
  "<body>",
  '<div id="root">',
  "<h1>Dhoop API (local dev)</h1>",
  "<p>This server only serves the API. Run <code>pnpm dev</code> and open the Vite app at ",
  '<a href="http://127.0.0.1:5173">http://127.0.0.1:5173</a>.</p>',
  '<p>Health check: <a href="/api/health">/api/health</a></p>',
  "</div>",
  "</body>",
  "</html>",
].join("\n");

const app = createApp({
  repo,
  now: () => Date.now(),
  getHtml: () => DEV_HTML,
  log: devLog,
});

async function main(): Promise<void> {
  if (process.env.DEV_SEED === "1" || process.env.DEV_SEED === "true") {
    try {
      const result = await seedDemoSpots();
      devLog("seed", result);
    } catch (error) {
      devLog("seed_error", { errorName: error instanceof Error ? error.name : "UnknownError", errorMessage: error instanceof Error ? error.message.slice(0, 300) : String(error) });
    }
  }

  const server = serve({ fetch: app.fetch, hostname: HOST, port }, (info) => {
    devLog("listening", {
      url: `http://${HOST}:${info.port}`,
      repository: repositoryKind,
      ...(repositoryKind === "dynamodb" ? { table: tableName } : {}),
      maxSpots: LIMITS.MAX_SPOTS,
    });
  });

  server.on("error", (error: NodeJS.ErrnoException) => {
    devLog("server_error", { code: error.code ?? "UNKNOWN", errorMessage: error.message.slice(0, 300) });
    process.exitCode = 1;
  });

  let closing = false;
  const shutdown = (signal: string) => {
    if (closing) return;
    closing = true;
    devLog("shutdown", { signal });
    server.close(() => process.exit(0));
    // Do not hang forever on keep-alive connections.
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((error: unknown) => {
  devLog("fatal", { errorName: error instanceof Error ? error.name : "UnknownError", errorMessage: error instanceof Error ? error.message.slice(0, 300) : String(error) });
  process.exit(1);
});
