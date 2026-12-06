#!/usr/bin/env bash

umask 077
SECRET_NAME="SCHEDULED_PUBLISH_SECRET"
WORKER_NAME="web"

echo "Checking Cloudflare Worker secret configuration..."

SECRET_LIST="$(npx wrangler secret list --name "$WORKER_NAME")"
if [ $? -ne 0 ]; then
  echo "ERROR: Could not read Cloudflare secret list."
  exit 1
fi

printf '%s' "$SECRET_LIST" | node -e '
let data = "";
process.stdin.on("data", chunk => data += chunk);
process.stdin.on("end", () => {
  try {
    const secrets = JSON.parse(data);
    process.exit(secrets.some(item => item.name === "SCHEDULED_PUBLISH_SECRET") ? 0 : 1);
  } catch {
    process.exit(2);
  }
});
'
CHECK=$?

if [ "$CHECK" -eq 0 ]; then
  echo "Scheduled publishing secret already exists. Keeping it unchanged."
elif [ "$CHECK" -eq 1 ]; then
  echo "Secret missing. Generating a new secure secret..."
  SECRET_FILE="$(mktemp)"
  trap 'rm -f "$SECRET_FILE"' EXIT

  if ! openssl rand -hex 32 > "$SECRET_FILE"; then
    echo "ERROR: Secure secret generation failed."
    exit 1
  fi

  if ! npx wrangler secret put "$SECRET_NAME" --name "$WORKER_NAME" < "$SECRET_FILE"; then
    echo "ERROR: Cloudflare secret provisioning failed."
    exit 1
  fi

  echo "Secret provisioned. Its value was not displayed."
else
  echo "ERROR: Could not interpret Cloudflare secret list."
  exit 1
fi
