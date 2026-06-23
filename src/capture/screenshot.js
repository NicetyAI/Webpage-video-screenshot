import path from 'node:path';

export async function captureImage(page, outDir) {
  const file = path.join(outDir, 'image.png');
  await page.screenshot({ path: file, fullPage: true });
  return file;
}
