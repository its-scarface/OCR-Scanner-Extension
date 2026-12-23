(() => {
  window.__ocrHotkeyCleanup?.();
  const runtime = chrome.runtime;

  const { DEFAULT_SETTINGS } = OCR_CONFIG;
  let hotkey = DEFAULT_SETTINGS.hotkey;

  try {
    chrome.storage.sync.get({ hotkey }).then((stored) => {
      hotkey = stored.hotkey;
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "sync" && changes.hotkey && changes.hotkey.newValue) hotkey = changes.hotkey.newValue;
    });
  } catch (error) {}

  const onKeyDown = (event) => {
    if (!runtime?.id) return;
    if (event.repeat || event.code !== hotkey.code) return;
    if (event.ctrlKey !== hotkey.ctrl || event.altKey !== hotkey.alt) return;
    if (event.shiftKey !== hotkey.shift || event.metaKey !== hotkey.meta) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    try {
      runtime.sendMessage({ type: "start" });
    } catch (error) {}
  };

  window.addEventListener("keydown", onKeyDown, true);
  window.__ocrHotkeyCleanup = () => window.removeEventListener("keydown", onKeyDown, true);
})();
