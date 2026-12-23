const { DEFAULT_SETTINGS, AUTO_CLOSE_OPTIONS, CATALOG, formatHotkey } = OCR_CONFIG;

const ERROR_FLASH_MS = 1400;

const autoCheckbox = document.getElementById("auto");
const closeSelect = document.getElementById("close");
const hotkeyButton = document.getElementById("hotkey");

let models = [];
let disabled = [];
let downloads = {};

const MODIFIER_KEYS = ["Control", "Alt", "Shift", "Meta"];

let hotkey = DEFAULT_SETTINGS.hotkey;
let recording = false;

AUTO_CLOSE_OPTIONS.forEach((entry) => {
  const option = document.createElement("option");
  option.value = String(entry.value);
  option.textContent = entry.label;
  closeSelect.appendChild(option);
});

function renderHotkey() {
  recording = false;
  hotkeyButton.classList.remove("recording", "error");
  hotkeyButton.textContent = formatHotkey(hotkey);
}

async function loadSettings() {
  const settings = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  autoCheckbox.checked = settings.autoCopy;
  closeSelect.value = String(settings.autoCloseSeconds);
  hotkey = settings.hotkey;
  if (!recording) hotkeyButton.textContent = formatHotkey(hotkey);
}

async function init() {
  await loadSettings();

  ({ models = [], disabled = [], downloads = {} } = await chrome.storage.local.get(["models", "disabled", "downloads"]));
  renderModels();
  const response = await chrome.runtime.sendMessage({ type: "models:sync" });
  if (response && response.models && !response.models.includes("eng")) {
    chrome.runtime.sendMessage({ type: "models:download", code: "eng" });
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync") {
    loadSettings();
  }
  if (area !== "local") return;
  if (changes.models) models = changes.models.newValue || [];
  if (changes.disabled) disabled = changes.disabled.newValue || [];
  if (changes.downloads) downloads = changes.downloads.newValue || {};
  renderModels();
});

autoCheckbox.addEventListener("change", () => chrome.storage.sync.set({ autoCopy: autoCheckbox.checked }));
closeSelect.addEventListener("change", () => chrome.storage.sync.set({ autoCloseSeconds: Number(closeSelect.value) }));

hotkeyButton.addEventListener("click", () => {
  recording = true;
  hotkeyButton.classList.add("recording");
  hotkeyButton.textContent = "Press keys…";
});

hotkeyButton.addEventListener("blur", () => {
  if (recording) renderHotkey();
});

window.addEventListener("keydown", (event) => {
  if (!recording) return;
  event.preventDefault();
  event.stopPropagation();
  if (MODIFIER_KEYS.includes(event.key)) return;
  if (event.key === "Escape") {
    renderHotkey();
    return;
  }
  if (!event.ctrlKey && !event.altKey && !event.metaKey) {
    hotkeyButton.classList.add("error");
    hotkeyButton.textContent = "Add Ctrl or Alt";
    setTimeout(() => {
      if (recording) {
        hotkeyButton.classList.remove("error");
        hotkeyButton.textContent = "Press keys…";
      }
    }, ERROR_FLASH_MS);
    return;
  }
  hotkey = {
    code: event.code,
    ctrl: event.ctrlKey,
    alt: event.altKey,
    shift: event.shiftKey,
    meta: event.metaKey
  };
  chrome.storage.sync.set({ hotkey });
  renderHotkey();
  hotkeyButton.blur();
}, true);

const CONFIRM_MS = 4000;
const TRASH = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>';

const searchInput = document.getElementById("search");
const installedList = document.getElementById("installed");
const availableList = document.getElementById("available");
const count = document.getElementById("count");
const speedValue = document.getElementById("speed-value");
const speed = document.getElementById("speed");
const offline = document.getElementById("offline");

let confirming = null;
let confirmTimer = null;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function row(code, status, isError) {
  const item = element("li", "row");
  const info = element("div", "info");
  const title = element("div", "title-line");
  title.append(element("span", "name", CATALOG[code] || code));
  if (code === "eng") title.append(element("span", "badge", "Default"));
  info.append(title);
  if (status) info.append(element("small", isError ? "status error" : "status", status));
  item.append(info);
  return item;
}

function installedRow(code, enabledCount) {
  const enabled = !disabled.includes(code);
  const locked = enabled && enabledCount === 1;
  const item = row(code, locked ? "Turn on another language to switch this off" : "");

  const slot = element("div", "action");
  if (code !== "eng") {
    const button = element("button", confirming === code ? "chip error" : "icon");
    button.dataset.act = "delete";
    button.dataset.code = code;
    button.title = "Delete";
    button.setAttribute("aria-label", `Delete ${CATALOG[code]}`);
    if (confirming === code) button.textContent = "Delete?";
    else button.innerHTML = TRASH;
    slot.append(button);
  }

  const toggle = element("span", "switch");
  const input = element("input");
  input.type = "checkbox";
  input.checked = enabled;
  input.disabled = locked;
  input.dataset.code = code;
  input.setAttribute("aria-label", `Use ${CATALOG[code]}`);
  toggle.append(input);

  item.append(slot, element("span", "state", enabled ? "On" : "Off"), toggle);
  return item;
}

function availableRow(code) {
  const state = downloads[code];
  const active = state && !state.error;
  const status = active ? `Downloading ${state.percent}%` : state ? "Download failed. Check your connection." : "";
  const item = row(code, status, state && state.error);
  if (active) {
    const bar = element("progress");
    bar.max = 100;
    bar.value = state.percent;
    item.append(bar);
  } else {
    const button = element("button", "chip", state ? "Retry" : "Download");
    button.dataset.act = "download";
    button.dataset.code = code;
    button.setAttribute("aria-label", `${button.textContent} ${CATALOG[code]}`);
    item.append(button);
  }
  return item;
}

function renderModels() {
  const focused = document.activeElement?.dataset?.code;
  const enabledCount = models.filter((code) => !disabled.includes(code)).length;
  installedList.replaceChildren(...models.map((code) => installedRow(code, enabledCount)));
  if (!models.length) installedList.append(element("li", "empty", "No languages downloaded yet"));
  count.textContent = models.length || "";

  const active = Math.max(1, enabledCount);
  let level = "fast";
  if (active >= OCR_CONFIG.SLOW_LANGUAGE_COUNT) level = "slow";
  else if (active >= OCR_CONFIG.MEDIUM_LANGUAGE_COUNT) level = "medium";
  const label = { fast: "Fastest", medium: "Medium", slow: "Slower" }[level];
  speedValue.textContent = label;
  speed.dataset.level = level;

  const query = searchInput.value.trim().toLowerCase();
  const codes = Object.keys(CATALOG)
    .filter((code) => !models.includes(code))
    .filter((code) => CATALOG[code].toLowerCase().includes(query) || code.includes(query))
    .sort((a, b) => (b in downloads) - (a in downloads) || CATALOG[a].localeCompare(CATALOG[b]));
  const scroll = availableList.scrollTop;
  availableList.replaceChildren(...codes.map(availableRow));
  if (!codes.length) availableList.append(element("li", "empty", "No matching language"));
  availableList.scrollTop = scroll;

  if (focused) document.querySelector(`[data-code="${focused}"]`)?.focus({ preventScroll: true });
}

searchInput.addEventListener("input", () => {
  availableList.scrollTop = 0;
  renderModels();
});

installedList.addEventListener("change", (event) => {
  const { code } = event.target.dataset;
  const next = event.target.checked ? disabled.filter((item) => item !== code) : [...disabled, code];
  chrome.storage.local.set({ disabled: next });
});

document.querySelector("main").addEventListener("click", (event) => {
  const button = event.target.closest("[data-act]");
  if (!button) return;
  const { act, code } = button.dataset;
  if (act === "delete" && confirming !== code) {
    confirming = code;
    clearTimeout(confirmTimer);
    confirmTimer = setTimeout(() => {
      confirming = null;
      renderModels();
    }, CONFIRM_MS);
    renderModels();
    return;
  }
  confirming = null;
  chrome.runtime.sendMessage({ type: `models:${act}`, code });
});

function renderConnection() {
  offline.hidden = navigator.onLine;
}

window.addEventListener("online", renderConnection);
window.addEventListener("offline", renderConnection);
renderConnection();

init();
