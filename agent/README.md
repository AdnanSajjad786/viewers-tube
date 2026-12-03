# VIEWERS TUBE Creator Agent (MVP)

The agent runs on the creator's own computer. It pairs with the creator's
VIEWERS TUBE account, heartbeats, claims eligible relay jobs, retrieves
credentials over HTTPS, and runs a separate FFmpeg process for each relay.

## Requirements

- Node.js 20 or newer
- FFmpeg installed and available in PATH (or set FFMPEG_PATH)
- A local RTMP ingest server, such as MediaMTX
- OBS configured to publish to that local ingest server
- A publicly reachable HTTPS VIEWERS TUBE application URL

## Configure

Linux/macOS:
    export VIEWERS_TUBE_API_URL="https://YOUR-APP-DOMAIN"
    export VIEWERS_TUBE_LOCAL_RTMP_URL="rtmp://127.0.0.1:1935"
    node agent.mjs pair YOUR_10_CHARACTER_CODE
    ./scripts/start-linux-macos.sh

Windows PowerShell:
    $env:VIEWERS_TUBE_API_URL="https://YOUR-APP-DOMAIN"
    $env:VIEWERS_TUBE_LOCAL_RTMP_URL="rtmp://127.0.0.1:1935"
    node .\agent.mjs pair YOUR_10_CHARACTER_CODE
    .\scripts\start-windows.ps1

The pairing code is generated from Studio > Live > Agents. It expires and is
single-use. The returned token is stored in ~/.viewers-tube/agent.json.
Protect that file. Revoke a device from the creator dashboard if necessary.

## Local OBS ingest

The creator must run a local RTMP ingest service and publish OBS to that
service. The agent expects the stream path returned by the relay API to exist
on the local ingest server. Configure the local RTMP base with
VIEWERS_TUBE_LOCAL_RTMP_URL if it is not 127.0.0.1:1935.

## Important MVP limitations

- This agent is a desktop process; the computer must remain powered on and
  connected for relaying.
- Android/iOS background execution and Smart TV native control are not
  provided by this desktop agent.
- A normal HTTP tunnel does not expose RTMP, UDP, or WebRTC ingest ports.
- The server must already return compatible relay source paths and destination
  credentials from the streaming-agent APIs.
- This MVP does not install Node.js, FFmpeg, or MediaMTX automatically.
- Never share the local agent token or pairing credentials.
