#!/usr/bin/env bash
# Captain-owned build: Vite single-file SPA -> esbuild self-contained Lambda bundle.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ -f infra/template.yaml ]; then
  cp infra/template.yaml template.yaml
fi

pnpm build:frontend
node scripts/build-lambda.mjs

if command -v sam >/dev/null 2>&1 && [ -f template.yaml ]; then
  sam validate --region ap-south-1 --template-file template.yaml >/dev/null
  echo "SAM template is valid (ap-south-1)."
fi

echo "Build complete:"
echo "  SPA:          dist/index.html ($(wc -c < dist/index.html | tr -d ' ') bytes)"
echo "  Lambda zip:   build/lambda/index.cjs ($(wc -c < build/lambda/index.cjs | tr -d ' ') bytes)"
