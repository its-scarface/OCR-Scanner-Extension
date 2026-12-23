const { DEFAULT_SETTINGS, formatHotkey } = OCR_CONFIG;

const shortcut = document.getElementById("shortcut");

chrome.storage.sync.get(DEFAULT_SETTINGS).then(({ hotkey }) => {
  shortcut.textContent = formatHotkey(hotkey);
});

document.getElementById("capture").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "start" });
  window.close();
});

document.getElementById("settings").addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
  window.close();
});
