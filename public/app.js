const form = document.getElementById('capture-form');
const statusEl = document.getElementById('status');
const results = document.getElementById('results');
const goBtn = document.getElementById('go');

// Build a friendly download filename like "stripe-capture.png".
function downloadName(url, ext) {
  let host = 'capture';
  try {
    host = new URL(url).hostname.replace(/^www\./, '') || 'capture';
  } catch {
    /* keep default */
  }
  return `${host}-capture.${ext}`;
}

// Show or hide a download link, set its href + filename when present.
function setDownload(link, href, filename) {
  if (href) {
    link.href = href;
    link.download = filename;
    link.removeAttribute('aria-disabled');
    link.closest('section').removeAttribute('data-failed');
  } else {
    link.removeAttribute('href');
    link.setAttribute('aria-disabled', 'true');
    link.closest('section').setAttribute('data-failed', 'true');
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const url = document.getElementById('url').value.trim();
  results.hidden = true;
  statusEl.className = '';
  statusEl.textContent = 'Capturing… this can take up to a minute.';
  goBtn.disabled = true;

  try {
    const res = await fetch('/capture', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Capture failed.');

    // Image preview + downloads.
    if (data.image) document.getElementById('img-preview').src = data.image;
    setDownload(document.getElementById('img-link'), data.image, downloadName(url, 'png'));
    setDownload(document.getElementById('img-download'), data.image, downloadName(url, 'png'));

    // Video preview + download.
    if (data.video) document.getElementById('video-preview').src = data.video;
    setDownload(document.getElementById('video-link'), data.video, downloadName(url, 'mp4'));

    // PDF download.
    setDownload(document.getElementById('pdf-link'), data.pdf, downloadName(url, 'pdf'));

    results.hidden = false;
    statusEl.textContent = data.errors && data.errors.length
      ? `Done with some issues: ${data.errors.map((x) => x.stage).join(', ')}`
      : 'Done — your files are ready to download.';
  } catch (err) {
    statusEl.className = 'error';
    statusEl.textContent = err.message;
  } finally {
    goBtn.disabled = false;
  }
});
