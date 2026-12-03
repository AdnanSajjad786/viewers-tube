#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20+ is required."; exit 1
fi
if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "FFmpeg is required and must be available in PATH."; exit 1
fi
if [ -z "${VIEWERS_TUBE_API_URL:-}" ]; then
  echo "Set VIEWERS_TUBE_API_URL to your HTTPS application URL."; exit 1
fi
node agent.mjs start
