# Webpage Capture Studio — Design

**Date:** 2026-06-22
**Status:** Approved (design phase)

## Summary

A local web app that takes a website URL and produces three artifacts of that
page's homepage: a full-page **image** (PNG), a **PDF**, and a smooth
auto-scroll **video** (MP4). All three come from a single headless-browser
session driven by Playwright (Chromium).

## Goals

- Enter a URL in a browser UI, click Capture, get back image + PDF + video.
- Outputs reflect the *full* page (not just the visible viewport).
- Handle real-world homepages: dismiss cookie/consent banners, trigger
  lazy-loaded images, wait for the page to settle before capturing.
- Show previews and one-click downloads in the UI.

## Non-Goals (YAGNI)

- Multi-page crawling (only the single URL given).
- Authentication / logged-in pages.
- Cloud hosting, accounts, or persistence beyond local output files.
- Batch/queue processing of many URLs at once.

## Stack

- **Node.js + Express** server.
- **Playwright** (Chromium, headless) — one engine that does full-page
  screenshots, print-to-PDF, and built-in viewport video recording.
- **ffmpeg** — converts Playwright's `.webm` recording to `.mp4`.
- Vanilla HTML/CSS/JS frontend (no framework needed).

## Architecture

```
Browser UI  ──POST /capture {url}──▶  Express server
   ▲                                      │
   │                                      ▼
   │                            Playwright (Chromium headless)
   │                                      │
   │                         ┌────────────┼────────────┐
   │                         ▼            ▼            ▼
   │                    screenshot     print-PDF    video record
   │                      (.png)        (.pdf)       (.webm→.mp4)
   │                         └────────────┬────────────┘
   └────────── job result (3 file links) ◀┘
                                    files saved to /output/<job-id>/
```

One capture = one Playwright browser session that runs the page-prep steps,
then produces all three artifacts, saves them under a unique job folder, and
returns links the UI renders as previews + download buttons.

## Components

Each component has one clear purpose and a well-defined interface.

| File | Purpose | Interface |
|------|---------|-----------|
| `server.js` | Express app: serves UI, `POST /capture`, `GET /output/...`. Thin wiring only. | HTTP |
| `capture/pagePrep.js` | Make the page camera-ready: dismiss cookie/consent banners (common selectors + text matches), scroll to bottom to trigger lazy images, scroll back to top, wait for network idle. | `(page) => void` |
| `capture/screenshot.js` | Full-page PNG. | `(page, outDir) => filePath` |
| `capture/pdf.js` | Print-to-PDF of full page. | `(page, outDir) => filePath` |
| `capture/video.js` | Record viewport while smooth auto-scrolling top→bottom; convert `.webm`→`.mp4` via ffmpeg. | `(page, context, outDir) => filePath` |
| `capture/index.js` | Orchestrator: launch browser → pagePrep → run captures → return file paths. | `(url, outDir) => { image, pdf, video }` |
| `public/` | Frontend: URL box, Capture button, progress, previews, downloads. | static |

The three capture modules share a consistent interface, so each is testable in
isolation and a 4th output could be added later without touching the others.

## Data Flow

1. UI sends `{ url }`. Server validates it is a real `http(s)` URL, creates a
   `job-id` (timestamp + short hash), and makes `/output/<job-id>/`.
2. Launch Chromium with `recordVideo` enabled at **context creation** (video
   must be configured up front, not after the fact).
3. Run **pagePrep**.
4. Capture **screenshot** + **PDF** (full-page, near-instant).
5. **Video**: scroll top→bottom in small increments on a timer (~800px/sec) so
   it reads smoothly; close the page to flush the `.webm`; ffmpeg → `.mp4`.
6. Return `{ image, pdf, video }` URLs. UI shows the PNG preview, an embedded
   video player, and three download buttons.

### Video specifics

- Video records the **viewport**, so viewport size sets video resolution
  (default 1280×720; the page is taller and scrolls through frame).
- Full-page screenshot and PDF capture the entire scroll height regardless of
  viewport — which is why they are separate steps from the video.

## Error Handling

- Bad/unreachable URL, page timeout, or missing ffmpeg → return a clear JSON
  error; UI shows a friendly message instead of hanging.
- Each capture is wrapped independently: if video fails, image + PDF still
  return (**partial success** rather than total failure).
- Hard per-job timeout (~60s) so a stuck page cannot freeze the server.
- If ffmpeg is not installed, still produce image + PDF, and surface install
  instructions in the result.

## Testing

- **Unit:** `pagePrep` against a local fixture HTML page (fake cookie banner +
  lazy image) — no network needed.
- **Smoke:** full capture against a bundled local test page; assert all three
  files exist and are non-empty.

## Dependencies / Prerequisites

- Node.js (LTS).
- `npm i express playwright` + `npx playwright install chromium`.
- ffmpeg available on PATH (detected at runtime; degrades gracefully if absent).

## Scope Change (2026-06-23): Public Hosting

The tool will be **publicly hosted for untrusted users**, not run only locally.
This changes the threat model and adds requirements:

- **SSRF protection (implemented):** capture is blocked for URLs whose host
  resolves to loopback, private (RFC1918), link-local (incl. the
  `169.254.169.254` metadata IP), or other reserved ranges — checked against
  the resolved IP(s), not just the URL string.
- **In-app hardening (implemented 2026-06-23):**
  - Concurrency cap on simultaneous captures (`src/concurrency.js`; default 2,
    queue 8, else `503`) — each capture launches a browser + ffmpeg.
  - Per-IP rate limiting on `POST /capture` (`express-rate-limit`; default 20 /
    15 min, else `429`).
  - Output storage cleanup (`src/cleanup.js`; TTL-based sweep, default 1 h).
  - Generic non-leaking `500` (real error logged server-side only).
- **Infra-level, must be handled at deploy time (NOT in app):**
  - DNS-rebinding / TOCTOU: the browser re-resolves DNS at fetch time, so the
    app-level SSRF check needs network-layer egress filtering to be complete.
  - Multi-process rate limiting: in-memory store is per-process; use a shared
    store (e.g. Redis) when running multiple workers.
  - Redirect-based SSRF (Playwright follows redirects) — egress filtering also
    covers this; not separately mitigated in app.

## Open Questions

- Which of the remaining public-hosting hardening items to implement, and the
  deployment target (affects rate-limit/storage choices).
