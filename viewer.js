const { VIEWER_STORAGE_KEY } = OCR_CONFIG;

async function init() {
  const stored = await chrome.storage.session.get(VIEWER_STORAGE_KEY);
  const image = stored[VIEWER_STORAGE_KEY];
  if (!image) return;
  const element = document.getElementById("shot");
  element.src = image;
  await element.decode();
  window.__OCR_SOURCE = image;
  window.__ocrStart(image);
}

init();
