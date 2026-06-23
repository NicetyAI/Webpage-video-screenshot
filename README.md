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
