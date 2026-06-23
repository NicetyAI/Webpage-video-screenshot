import { spawn } from 'node:child_process';

export function ffmpegAvailable() {
  return new Promise((resolve) => {
    const proc = spawn('ffmpeg', ['-version']);
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => resolve(code === 0));
  });
}

export function convertWebmToMp4(webmPath, mp4Path) {
  // CRF controls how much quality the transcode discards (lower = better,
  // 18 ~ visually lossless); "slow" spends more CPU for better compression.
  const crf = String(Number(process.env.VIDEO_CRF) || 18);
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', [
      '-y', '-i', webmPath,
      '-c:v', 'libx264', '-preset', 'slow', '-crf', crf,
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      mp4Path,
    ]);
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve(mp4Path);
      else reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(-500)}`));
    });
  });
}
