import path from 'node:path';

export async function capturePdf(page, outDir) {
  const file = path.join(outDir, 'page.pdf');
  // Match the on-screen rendering rather than print stylesheets.
  await page.emulateMedia({ media: 'screen' });
  await page.pdf({ path: file, printBackground: true, format: 'A4' });
  return file;
}
