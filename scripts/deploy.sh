#!/usr/bin/env bash
# Captain-owned deploy: build -> SAM build -> SAM deploy stack `dhoop` in ap-south-1 -> output live URL.
# Never stores or prints credentials. Uses the current aws CLI session (`aws sts get-caller-identity`).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

REGION="${AWS_REGION:-ap-south-1}"
STACK="${DHOOP_STACK_NAME:-dhoop}"
ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
echo "Deploying Dhoop stack '$STACK' to $REGION (account $ACCOUNT)…"

bash scripts/build.sh

echo "Running sam build…"
sam build --template-file template.yaml --region "$REGION"

echo "Running sam deploy (first deploy can create an S3 asset bucket)…"
sam deploy \
  --template-file .aws-sam/build/template.yaml \
  --stack-name "$STACK" \
  --region "$REGION" \
  --capabilities CAPABILITY_IAM \
  --resolve-s3 \
  --no-confirm-changeset \
  --no-fail-on-empty-changeset

LIVE_URL="$(aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
  --query "Stacks[0].Outputs[?OutputKey=='LiveUrl'].OutputValue | [0]" --output text)"
LIVE_URL="${LIVE_URL%/}"
if [ -z "$LIVE_URL" ] || [ "$LIVE_URL" = "None" ]; then
  echo "Could not read LiveUrl from stack outputs." >&2
  exit 1
fi
echo
echo "Live URL: $LIVE_URL"
echo "$LIVE_URL" > .dhoop-live-url
printf "Health check: "
curl -fsS "$LIVE_URL/api/health"
echo
