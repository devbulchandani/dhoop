/**
 * AWS Lambda entry point for Dhoop (bundled by scripts/build.sh / esbuild into
 * build/lambda/index.cjs with `--loader:.html=text`).
 *
 * The same Hono app serves the API and the single-file SPA HTML imported from
 * dist/index.html. Storage is the DhoopSpots DynamoDB table (TABLE_NAME env,
 * injected by infra/template.yaml). Hono's aws-lambda adapter speaks Lambda
 * Function URL (payload v2) events, so no API Gateway or AWS_Lambda_events
 * dependency is needed.
 */
import { handle } from "hono/aws-lambda";
import html from "../../dist/index.html";
import { createApp } from "./app";
import { DynamoDBSpotRepository } from "./repository";

function lambdaLog(line: string, meta?: Record<string, unknown>): void {
  // One JSON object per line; request logs contain method/path/status/duration only.
  const entry = {
    level: line === "error" ? "error" : "info",
    time: new Date().toISOString(),
    event: line,
    ...meta,
  };
  if (line === "error") {
    console.error(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}

// Module-scope instances are reused across warm Lambda invocations. Env vars
// (TABLE_NAME) are set by the SAM template before this module is imported.
const repo = new DynamoDBSpotRepository();
const app = createApp({
  repo,
  now: () => Date.now(),
  getHtml: () => html,
  log: lambdaLog,
});

export const handler = handle(app);
