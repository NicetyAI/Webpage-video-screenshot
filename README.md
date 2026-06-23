# Webpage Capture Studio

Local web app that turns any URL into three artifacts: a full-page **PNG**, a
**PDF**, and a smooth auto-scroll **MP4** video.

## Requirements
- Node.js (LTS or newer)
- ffmpeg on your PATH (for MP4). Without it you still get PNG + PDF and a raw
  `.webm` video.

## Setup
```bash
npm install
npx playwright install chromium
```

## Run
```bash
npm start
```
Open http://localhost:3000, paste a URL, click Capture. Files are written under
`output/<job-id>/`.

## Test
```bash
npm test
```

## Configuration (env vars)

All optional — sensible defaults shown.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP listen port |
| `CAPTURE_MAX_CONCURRENT` | `2` | Max simultaneous captures (each = a browser + ffmpeg). Tune to host RAM. |
| `CAPTURE_MAX_QUEUE` | `8` | Max requests waiting for a slot before returning `503`. |
| `CAPTURE_RATE_MAX` | `20` | Per-IP requests to `/capture` allowed per window (`429` beyond). |
| `CAPTURE_RATE_WINDOW_MS` | `900000` | Rate-limit window (15 min). |
| `OUTPUT_TTL_MS` | `3600000` | Delete `output/<job-id>/` folders older than this (1 h). |
| `OUTPUT_SWEEP_MS` | `900000` | How often the cleanup sweep runs (15 min). |
| `VIDEO_WIDTH` | `1920` | Video recording width in px. |
| `VIDEO_HEIGHT` | `1080` | Video recording height in px. |
| `VIDEO_SCALE` | `2` | Device scale factor — renders at this multiple of DPI and supersamples for crisper text. Higher = sharper but more RAM/CPU per capture. |
| `VIDEO_CRF` | `18` | x264 quality (lower = better, ~18 visually lossless, range 0–51). |

> Higher `VIDEO_*` settings produce sharper video at the cost of slower captures
> and more memory. On a constrained host, set `VIDEO_SCALE=1` or reduce the
> resolution.

## Public-hosting notes

This app is hardened for untrusted use (SSRF host-blocking, per-IP rate limiting,
a concurrency cap, output cleanup, and non-leaking error messages). Two items
live **outside** the app and must be handled at deploy time:

- **DNS rebinding / egress filtering.** The SSRF guard resolves and checks the
  URL's host, but the browser re-resolves DNS when it fetches (a time-of-check/
  time-of-use gap). For a hardened public deployment, restrict the container's
  egress at the network layer (block RFC1918 / link-local / metadata IPs) rather
  than relying on the app check alone.
- **Multi-process rate limiting.** The rate limiter uses an in-memory store, so
  counters are per-process. Running multiple workers (cluster / PM2 / multiple
  replicas) multiplies the effective limit — use a shared store
  (`rate-limit-redis`) if you scale out.
