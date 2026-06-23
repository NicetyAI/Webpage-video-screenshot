const form = document.getElementById('capture-form');
const statusEl = document.getElementById('status');
const results = document.getElementById('results');
const goBtn = document.getElementById('go');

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

    if (data.image) {
      document.getElementById('img-preview').src = data.image;
      document.getElementById('img-link').href = data.image;
    }
    if (data.video) {
      document.getElementById('video-preview').src = data.video;
      document.getElementById('video-link').href = data.video;
    }
    if (data.pdf) document.getElementById('pdf-link').href = data.pdf;

    results.hidden = false;
    statusEl.textContent = data.errors && data.errors.length
      ? `Done with some issues: ${data.errors.map((x) => x.stage).join(', ')}`
      : 'Done.';
  } catch (err) {
    statusEl.className = 'error';
    statusEl.textContent = err.message;
  } finally {
    goBtn.disabled = false;
  }
});
