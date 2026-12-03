$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js 20+ is required."
}
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
  throw "FFmpeg is required and must be available in PATH."
}
if (-not $env:VIEWERS_TUBE_API_URL) {
  throw "Set VIEWERS_TUBE_API_URL to your HTTPS application URL."
}
node .\agent.mjs start
