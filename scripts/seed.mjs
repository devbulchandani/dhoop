#!/usr/bin/env node
/**
 * Seed the two illustrative demo spots into a deployed Dhoop stack (idempotent).
 *
 * Usage:
 *   DHOOP_URL=https://xxxx.lambda-url.ap-south-1.on.aws node scripts/seed.mjs
 *   node scripts/seed.mjs          # reads LiveUrl output from CloudFormation stack `dhoop`
 *
 * Env:
 *   DHOOP_URL            live base URL (optional; trailing slashes are trimmed)
 *   DHOOP_STACK_NAME     CloudFormation stack for LiveUrl lookup (default: dhoop)
 *   AWS_REGION           region for the CloudFormation lookup (default: ap-south-1)
 *
 * Matching is by exact spot `name`: existing demo spots (even if edited) are
 * left untouched, and only missing ones are created, sequentially, so the seed
 * is safe to re-run and can never produce duplicate East/West balcony entries.
 */
import { execFileSync } from "node:child_process";

const STACK_NAME = process.env.DHOOP_STACK_NAME || "dhoop";
const REGION = process.env.AWS_REGION || "ap-south-1";
const TIMEOUT_MS = 20_000;

// Literal copy of DEMO_SPOTS from src/shared/constants.ts (this script is plain
// Node ESM and cannot import the TypeScript shared module). Keep in sync.
const DEMO_SPOTS = [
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
];

const MAX_SPOTS = 50;

function normalizeBaseUrl(raw) {
  const trimmed = String(raw || "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[^\s]+$/i.test(trimmed)) {
    throw new Error(`Invalid base URL: ${JSON.stringify(raw)}. Set DHOOP_URL to the live https:// Function URL.`);
  }
  return trimmed;
}

function resolveBaseUrl() {
  if (process.env.DHOOP_URL && process.env.DHOOP_URL.trim()) {
    return normalizeBaseUrl(process.env.DHOOP_URL);
  }
  let output;
  try {
    output = execFileSync(
      "aws",
      [
        "cloudformation",
        "describe-stacks",
        "--stack-name",
        STACK_NAME,
        "--region",
        REGION,
        "--query",
        "Stacks[0].Outputs[?OutputKey=='LiveUrl'].OutputValue | [0]",
        "--output",
        "text",
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60_000 },
    ).trim();
  } catch (error) {
    const stderr = error && error.stderr ? String(error.stderr).trim().split("\n").slice(-3).join(" ") : "";
    throw new Error(
      `Could not read LiveUrl from CloudFormation stack "${STACK_NAME}" in ${REGION}. ` +
        `Set DHOOP_URL explicitly or make sure the AWS CLI is authenticated.${stderr ? ` (${stderr})` : ""}`,
    );
  }
  if (!output || output === "None") {
    throw new Error(
      `Stack "${STACK_NAME}" in ${REGION} has no LiveUrl output. Set DHOOP_URL explicitly or deploy the stack first.`,
    );
  }
  return normalizeBaseUrl(output);
}

let baseUrl = "";

async function request(method, path, body) {
  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        accept: "application/json",
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new Error(`${method} ${path} failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON response; caller reports status/text */
  }
  return { status: response.status, json, text };
}

function describeFailure(what, result) {
  const snippet = (result && result.text ? result.text : "").replace(/\s+/g, " ").slice(0, 300);
  return `${what}: HTTP ${result ? result.status : "?"}${snippet ? ` — ${snippet}` : ""}`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  baseUrl = resolveBaseUrl();
  console.log(`Seeding Dhoop demo spots at ${baseUrl}`);

  const list = await request("GET", "/api/spots");
  if (list.status !== 200 || !list.json || !Array.isArray(list.json.spots)) {
    throw new Error(describeFailure("GET /api/spots failed", list));
  }
  const existing = list.json.spots;
  const existingNames = new Set(existing.map((spot) => spot && spot.name));
  let count = existing.length;

  for (const demo of DEMO_SPOTS) {
    if (existingNames.has(demo.name)) {
      console.log(`= "${demo.name}" already exists — leaving it untouched.`);
      continue;
    }
    if (count >= MAX_SPOTS) {
      throw new Error(
        `Cannot create "${demo.name}": the stack already holds ${count} spots (limit ${MAX_SPOTS}). Delete a spot and re-run.`,
      );
    }
    const result = await request("POST", "/api/spots", demo);
    if (result.status !== 201 || !result.json || !result.json.spot || typeof result.json.spot.spotId !== "string") {
      throw new Error(describeFailure(`POST /api/spots for "${demo.name}" failed`, result));
    }
    count += 1;
    existingNames.add(demo.name);
    console.log(`+ Created "${demo.name}" (spotId ${result.json.spot.spotId}).`);
    // Small gap so createdAt ordering is deterministic (East before West) even if
    // both requests land in the same millisecond.
    await sleep(20);
  }

  const verify = await request("GET", "/api/spots");
  if (verify.status !== 200 || !verify.json || !Array.isArray(verify.json.spots)) {
    throw new Error(describeFailure("GET /api/spots verification failed", verify));
  }
  const names = new Set(verify.json.spots.map((spot) => spot && spot.name));
  const missing = DEMO_SPOTS.filter((demo) => !names.has(demo.name)).map((demo) => demo.name);
  if (missing.length > 0) {
    throw new Error(`Seed verification failed: missing ${missing.join(", ")} after seeding.`);
  }
  console.log(`Seed complete: both demo spots are present (${verify.json.spots.length} spot(s) saved in total).`);
}

main().catch((error) => {
  console.error(`Seed failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
